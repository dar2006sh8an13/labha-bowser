import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app, shell, type DownloadItem, type Session } from "electron";
import type { DownloadRecord, DownloadStatus, HistoryClearPeriod } from "../shared";
import type { DownloadStore } from "../storage/BrowserDatabase";

const PROGRESS_THROTTLE_MS = 250;

interface ActiveDownload {
  item: DownloadItem;
  record: DownloadRecord;
  lastProgressEmitAt: number;
  pendingFlush: NodeJS.Timeout | null;
}

function createUniqueSavePath(directory: string, filename: string): string {
  const safeName = path.basename(filename || "download");
  const parsed = path.parse(safeName);
  let candidate = path.join(directory, safeName);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${parsed.name} (${counter})${parsed.ext}`);
    counter += 1;
  }
  return candidate;
}

function resolveDownloadDirectory(preferred: string): string {
  if (preferred) {
    try {
      if (fs.statSync(preferred).isDirectory()) return preferred;
    } catch {
      // Fall back to the system folder when the chosen folder is missing.
    }
  }
  return app.getPath("downloads");
}

/**
 * Handles downloads for one browser session. The normal profile stores its
 * records in the database; private windows use an in-memory store so private
 * downloads never appear in the normal download history.
 */
export class DownloadManager {
  private readonly active = new Map<string, ActiveDownload>();
  private readonly willDownloadHandler: (
    event: Electron.Event,
    item: DownloadItem,
  ) => void;

  private destroyed = false;

  constructor(
    private readonly session: Session,
    private readonly database: DownloadStore,
    private readonly getPreferredDirectory: () => string,
    private readonly onChange: (downloads: DownloadRecord[]) => void,
  ) {
    this.willDownloadHandler = (_event, item) => {
      this.handleWillDownload(item);
    };
    this.session.on("will-download", this.willDownloadHandler);
  }

  static resolveDirectory(preferred: string): string {
    return resolveDownloadDirectory(preferred);
  }

  getDownloads(): DownloadRecord[] {
    return this.database.getDownloads().map((record) => {
      const activeEntry = this.active.get(record.id);
      return activeEntry ? { ...activeEntry.record } : record;
    });
  }

  pause(id: string): void {
    const entry = this.active.get(id);
    if (!entry || entry.item.isPaused()) return;
    entry.item.pause();
    this.syncActiveRecord(entry, "paused");
    this.emitChange();
  }

  resume(id: string): void {
    const entry = this.active.get(id);
    if (!entry || !entry.item.canResume()) return;
    entry.item.resume();
    this.syncActiveRecord(entry, "in_progress");
    this.emitChange();
  }

  cancel(id: string): void {
    const entry = this.active.get(id);
    if (!entry) return;
    entry.item.cancel();
  }

  async openFile(id: string): Promise<string> {
    const record = this.getDownloads().find((item) => item.id === id);
    if (!record || record.status !== "completed") {
      return "Download is not completed.";
    }
    return shell.openPath(record.savePath);
  }

  openFolder(id: string): void {
    const record = this.getDownloads().find((item) => item.id === id);
    if (!record) return;
    if (fs.existsSync(record.savePath)) {
      shell.showItemInFolder(record.savePath);
    } else {
      void shell.openPath(path.dirname(record.savePath));
    }
  }

  remove(id: string): void {
    const entry = this.active.get(id);
    if (entry) {
      if (entry.pendingFlush) {
        clearTimeout(entry.pendingFlush);
        entry.pendingFlush = null;
      }
      this.active.delete(id);
      entry.item.cancel();
    }
    this.database.deleteDownload(id);
    this.emitChange();
  }

  /** Removes finished download records from the list; downloaded files stay on disk. */
  clearFinished(period: HistoryClearPeriod, now = Date.now()): void {
    const cutoff =
      period === "all"
        ? 0
        : now - { hour: 3_600_000, day: 86_400_000, week: 604_800_000 }[period];
    for (const record of this.database.getDownloads()) {
      if (!this.active.has(record.id) && record.createdAt >= cutoff) {
        this.database.deleteDownload(record.id);
      }
    }
    this.emitChange();
  }

  destroy(): void {
    this.destroyed = true;
    this.session.removeListener(
      "will-download",
      this.willDownloadHandler,
    );
    for (const entry of this.active.values()) {
      if (entry.pendingFlush) clearTimeout(entry.pendingFlush);
      entry.item.cancel();
    }
    this.active.clear();
  }

  private handleWillDownload(item: DownloadItem): void {
    const id = randomUUID();
    const downloadsDir = resolveDownloadDirectory(this.getPreferredDirectory());
    const savePath = createUniqueSavePath(downloadsDir, item.getFilename());
    item.setSavePath(savePath);

    const record: DownloadRecord = {
      id,
      filename: path.basename(savePath),
      url: item.getURL(),
      savePath,
      totalBytes: item.getTotalBytes(),
      receivedBytes: item.getReceivedBytes(),
      status: "in_progress",
      canPause: true,
      canResume: false,
      createdAt: Date.now(),
    };

    const entry: ActiveDownload = {
      item,
      record,
      lastProgressEmitAt: Date.now(),
      pendingFlush: null,
    };
    this.active.set(id, entry);
    this.database.saveDownload(record);
    this.emitChange();

    item.on("updated", (_event, state) => {
      if (!this.active.has(id)) return;
      if (state === "interrupted") {
        if (entry.pendingFlush) {
          clearTimeout(entry.pendingFlush);
          entry.pendingFlush = null;
        }
        const status: DownloadStatus = item.canResume() ? "paused" : "failed";
        this.syncActiveRecord(
          entry,
          status,
          status === "failed" ? "Download interrupted." : undefined,
        );
        this.emitChange();
        return;
      }
      if (state === "progressing") {
        const nextStatus: DownloadStatus = item.isPaused() ? "paused" : "in_progress";
        if (nextStatus === "paused") {
          if (entry.pendingFlush) {
            clearTimeout(entry.pendingFlush);
            entry.pendingFlush = null;
          }
          this.syncActiveRecord(entry, "paused");
          this.emitChange();
          return;
        }
        const now = Date.now();
        if (now - entry.lastProgressEmitAt >= PROGRESS_THROTTLE_MS) {
          if (entry.pendingFlush) {
            clearTimeout(entry.pendingFlush);
            entry.pendingFlush = null;
          }
          entry.lastProgressEmitAt = now;
          this.syncActiveRecord(entry, "in_progress");
          this.emitChange();
        } else if (!entry.pendingFlush) {
          const delay = PROGRESS_THROTTLE_MS - (now - entry.lastProgressEmitAt);
          entry.pendingFlush = setTimeout(() => {
            entry.pendingFlush = null;
            if (!this.active.has(id)) return;
            entry.lastProgressEmitAt = Date.now();
            this.syncActiveRecord(entry, entry.item.isPaused() ? "paused" : "in_progress");
            this.emitChange();
          }, delay);
        }
      }
    });

    item.once("done", (_event, state) => {
      if (!this.active.has(id)) return;
      if (entry.pendingFlush) {
        clearTimeout(entry.pendingFlush);
        entry.pendingFlush = null;
      }
      this.active.delete(id);
      if (state === "completed") {
        entry.record.status = "completed";
        entry.record.receivedBytes =
          item.getTotalBytes() || item.getReceivedBytes();
        entry.record.totalBytes = item.getTotalBytes() || entry.record.receivedBytes;
        entry.record.errorMessage = undefined;
      } else if (state === "cancelled") {
        entry.record.status = "cancelled";
      } else {
        entry.record.status = "failed";
        entry.record.errorMessage = "Download failed.";
      }
      entry.record.canPause = false;
      entry.record.canResume = false;
      this.database.saveDownload(entry.record);
      this.emitChange();
    });
  }

  private syncActiveRecord(
    entry: ActiveDownload,
    status: DownloadStatus,
    errorMessage?: string,
  ): void {
    entry.record.status = status;
    entry.record.receivedBytes = entry.item.getReceivedBytes();
    entry.record.totalBytes = entry.item.getTotalBytes();
    entry.record.canPause = status === "in_progress" && !entry.item.isPaused();
    entry.record.canResume = status === "paused" && entry.item.canResume();
    entry.record.errorMessage = errorMessage;
    this.database.saveDownload(entry.record);
  }

  private emitChange(): void {
    if (!this.destroyed) this.onChange(this.getDownloads());
  }
}
