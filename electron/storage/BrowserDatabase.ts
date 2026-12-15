import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { isWebUrl, resolveNavigationInput } from "../navigation";
import type {
  BookmarkFolder,
  BookmarkItem,
  BookmarksData,
  DownloadRecord,
  HistoryClearPeriod,
  HistoryEntry,
  ManagedPermission,
  SitePermission,
} from "../shared";

const CLEAR_PERIODS: Record<Exclude<HistoryClearPeriod, "all">, number> = {
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
};

/** Storage for download records; private windows use an in-memory store instead of the database. */
export interface DownloadStore {
  saveDownload(record: DownloadRecord): void;
  getDownloads(): DownloadRecord[];
  deleteDownload(id: string): void;
}

/** Keeps private-window download records in memory only. */
export class MemoryDownloadStore implements DownloadStore {
  private readonly records = new Map<string, DownloadRecord>();

  saveDownload(record: DownloadRecord): void {
    this.records.set(record.id, { ...record });
  }

  getDownloads(): DownloadRecord[] {
    return [...this.records.values()]
      .map((record) => ({ ...record }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  deleteDownload(id: string): void {
    this.records.delete(id);
  }

  clear(): void {
    this.records.clear();
  }
}

export class BrowserDatabase implements DownloadStore {
  private readonly db: DatabaseSync;

  constructor(filename: string) {
    this.db = new DatabaseSync(filename);
    this.db.exec("PRAGMA foreign_keys = ON;");
    if (filename !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA temp_store = MEMORY;");
    this.db.exec("PRAGMA cache_size = -8000;");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bookmark_folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        folder_id TEXT REFERENCES bookmark_folders(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS history (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        visited_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_history_visited_at ON history(visited_at DESC);
      CREATE INDEX IF NOT EXISTS idx_bookmarks_folder_id ON bookmarks(folder_id);

      CREATE TABLE IF NOT EXISTS downloads (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        url TEXT NOT NULL,
        save_path TEXT NOT NULL,
        total_bytes INTEGER NOT NULL,
        received_bytes INTEGER NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_downloads_created_at ON downloads(created_at DESC);

      CREATE TABLE IF NOT EXISTS site_permissions (
        origin TEXT NOT NULL,
        permission TEXT NOT NULL,
        decision TEXT NOT NULL CHECK (decision IN ('allow', 'block')),
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (origin, permission)
      );

      CREATE TABLE IF NOT EXISTS stats (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL
      );
    `);

    this.db
      .prepare(
        "UPDATE downloads SET status = 'failed', error_message = COALESCE(error_message, 'Download did not finish before browser closed.') WHERE status IN ('in_progress', 'paused')",
      )
      .run();
  }

  getBookmarks(query = ""): BookmarksData {
    const trimmed = query.trim().toLowerCase();
    const folders = this.db
      .prepare(
        "SELECT id, name, created_at AS createdAt FROM bookmark_folders ORDER BY created_at ASC, name ASC",
      )
      .all() as unknown as BookmarkFolder[];

    const bookmarks = trimmed
      ? (this.db
          .prepare(
            `SELECT id, title, url, folder_id AS folderId, created_at AS createdAt
             FROM bookmarks
             WHERE LOWER(title) LIKE ? OR LOWER(url) LIKE ?
             ORDER BY created_at DESC`,
          )
          .all(`%${trimmed}%`, `%${trimmed}%`) as unknown as BookmarkItem[])
      : (this.db
          .prepare(
            `SELECT id, title, url, folder_id AS folderId, created_at AS createdAt
             FROM bookmarks
             ORDER BY created_at DESC`,
          )
          .all() as unknown as BookmarkItem[]);

    return { folders, bookmarks };
  }

  addBookmark(input: {
    title: string;
    url: string;
    folderId?: string | null;
  }): BookmarkItem {
    const url = resolveNavigationInput(input.url);
    const title = input.title.trim() || url;
    const folderId = input.folderId?.trim() ? input.folderId.trim() : null;
    if (folderId && !this.folderExists(folderId)) {
      throw new Error("Selected bookmark folder does not exist.");
    }

    const item: BookmarkItem = {
      id: randomUUID(),
      title,
      url,
      folderId,
      createdAt: Date.now(),
    };

    this.db
      .prepare(
        "INSERT INTO bookmarks (id, title, url, folder_id, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(item.id, item.title, item.url, item.folderId, item.createdAt);

    return item;
  }

  updateBookmark(
    id: string,
    input: { title: string; url: string; folderId?: string | null },
  ): BookmarkItem {
    const url = resolveNavigationInput(input.url);
    const title = input.title.trim() || url;
    const folderId = input.folderId?.trim() ? input.folderId.trim() : null;
    if (folderId && !this.folderExists(folderId)) {
      throw new Error("Selected bookmark folder does not exist.");
    }

    const result = this.db
      .prepare("UPDATE bookmarks SET title = ?, url = ?, folder_id = ? WHERE id = ?")
      .run(title, url, folderId, id);

    if (result.changes === 0) {
      throw new Error("Bookmark not found.");
    }

    return this.db
      .prepare(
        "SELECT id, title, url, folder_id AS folderId, created_at AS createdAt FROM bookmarks WHERE id = ?",
      )
      .get(id) as unknown as BookmarkItem;
  }

  deleteBookmark(id: string): void {
    this.db.prepare("DELETE FROM bookmarks WHERE id = ?").run(id);
  }

  createBookmarkFolder(name: string): BookmarkFolder {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error("Enter a folder name.");
    }
    const folder: BookmarkFolder = {
      id: randomUUID(),
      name: trimmed,
      createdAt: Date.now(),
    };
    this.db
      .prepare("INSERT INTO bookmark_folders (id, name, created_at) VALUES (?, ?, ?)")
      .run(folder.id, folder.name, folder.createdAt);
    return folder;
  }

  renameBookmarkFolder(id: string, name: string): BookmarkFolder {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error("Enter a folder name.");
    }
    const result = this.db
      .prepare("UPDATE bookmark_folders SET name = ? WHERE id = ?")
      .run(trimmed, id);
    if (result.changes === 0) {
      throw new Error("Bookmark folder not found.");
    }
    return this.db
      .prepare(
        "SELECT id, name, created_at AS createdAt FROM bookmark_folders WHERE id = ?",
      )
      .get(id) as unknown as BookmarkFolder;
  }

  deleteBookmarkFolder(id: string): void {
    this.db.prepare("DELETE FROM bookmark_folders WHERE id = ?").run(id);
  }

  recordVisit(url: string, title = "", visitedAt = Date.now()): HistoryEntry | null {
    if (!isWebUrl(url)) return null;
    const normalizedTitle = title.trim() || url;
    const latest = this.db
      .prepare(
        "SELECT id, url, title, visited_at AS visitedAt FROM history ORDER BY visited_at DESC LIMIT 1",
      )
      .get() as unknown as HistoryEntry | undefined;

    if (latest && latest.url === url && visitedAt - latest.visitedAt < 5000) {
      if (normalizedTitle !== url && latest.title !== normalizedTitle) {
        this.db
          .prepare("UPDATE history SET title = ? WHERE id = ?")
          .run(normalizedTitle, latest.id);
        return { ...latest, title: normalizedTitle };
      }
      return latest;
    }

    const entry: HistoryEntry = {
      id: randomUUID(),
      url,
      title: normalizedTitle,
      visitedAt,
    };
    this.db
      .prepare("INSERT INTO history (id, url, title, visited_at) VALUES (?, ?, ?, ?)")
      .run(entry.id, entry.url, entry.title, entry.visitedAt);
    return entry;
  }

  updateRecentVisitTitle(url: string, title: string): void {
    if (!isWebUrl(url)) return;
    const trimmed = title.trim();
    if (!trimmed) return;
    const latest = this.db
      .prepare("SELECT id, url FROM history ORDER BY visited_at DESC LIMIT 1")
      .get() as unknown as { id: string; url: string } | undefined;
    if (latest && latest.url === url) {
      this.db.prepare("UPDATE history SET title = ? WHERE id = ?").run(trimmed, latest.id);
    }
  }

  getHistory(query = "", limit = 250): HistoryEntry[] {
    const trimmed = query.trim().toLowerCase();
    if (trimmed) {
      return this.db
        .prepare(
          `SELECT id, url, title, visited_at AS visitedAt
           FROM history
           WHERE LOWER(title) LIKE ? OR LOWER(url) LIKE ?
           ORDER BY visited_at DESC
           LIMIT ?`,
        )
        .all(`%${trimmed}%`, `%${trimmed}%`, limit) as unknown as HistoryEntry[];
    }
    return this.db
      .prepare(
        `SELECT id, url, title, visited_at AS visitedAt
         FROM history
         ORDER BY visited_at DESC
         LIMIT ?`,
      )
      .all(limit) as unknown as HistoryEntry[];
  }

  deleteHistoryEntry(id: string): void {
    this.db.prepare("DELETE FROM history WHERE id = ?").run(id);
  }

  clearHistory(period: HistoryClearPeriod, now = Date.now()): void {
    if (period === "all") {
      this.db.exec("DELETE FROM history");
      return;
    }
    const cutoff = now - CLEAR_PERIODS[period];
    this.db.prepare("DELETE FROM history WHERE visited_at >= ?").run(cutoff);
  }

  saveDownload(record: DownloadRecord): void {
    this.db
      .prepare(
        `INSERT INTO downloads (
          id, filename, url, save_path, total_bytes, received_bytes, status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          filename = excluded.filename,
          save_path = excluded.save_path,
          total_bytes = excluded.total_bytes,
          received_bytes = excluded.received_bytes,
          status = excluded.status,
          error_message = excluded.error_message`,
      )
      .run(
        record.id,
        record.filename,
        record.url,
        record.savePath,
        record.totalBytes,
        record.receivedBytes,
        record.status,
        record.errorMessage ?? null,
        record.createdAt,
      );
  }

  getDownloads(): DownloadRecord[] {
    const rows = this.db
      .prepare(
        `SELECT
          id,
          filename,
          url,
          save_path AS savePath,
          total_bytes AS totalBytes,
          received_bytes AS receivedBytes,
          status,
          error_message AS errorMessage,
          created_at AS createdAt
         FROM downloads
         ORDER BY created_at DESC`,
      )
      .all() as unknown as Array<
      Omit<DownloadRecord, "canPause" | "canResume" | "errorMessage"> & {
        errorMessage: string | null;
      }
    >;

    return rows.map((row) => ({
      ...row,
      errorMessage: row.errorMessage ?? undefined,
      canPause: false,
      canResume: false,
    }));
  }

  deleteDownload(id: string): void {
    this.db.prepare("DELETE FROM downloads WHERE id = ?").run(id);
  }

  /** Removes finished download records created in the given period; files on disk are kept. */
  clearDownloads(period: HistoryClearPeriod, now = Date.now()): void {
    const finished = "status NOT IN ('in_progress', 'paused')";
    if (period === "all") {
      this.db.exec(`DELETE FROM downloads WHERE ${finished}`);
      return;
    }
    this.db
      .prepare(`DELETE FROM downloads WHERE ${finished} AND created_at >= ?`)
      .run(now - CLEAR_PERIODS[period]);
  }

  getSitePermissions(): SitePermission[] {
    return this.db
      .prepare(
        `SELECT origin, permission, decision, updated_at AS updatedAt
         FROM site_permissions
         ORDER BY origin ASC, permission ASC`,
      )
      .all() as unknown as SitePermission[];
  }

  getSitePermission(origin: string, permission: ManagedPermission): "allow" | "block" | null {
    const row = this.db
      .prepare("SELECT decision FROM site_permissions WHERE origin = ? AND permission = ?")
      .get(origin, permission) as { decision: "allow" | "block" } | undefined;
    return row?.decision ?? null;
  }

  setSitePermission(
    origin: string,
    permission: ManagedPermission,
    decision: "allow" | "block" | "default",
    now = Date.now(),
  ): void {
    if (decision === "default") {
      this.db
        .prepare("DELETE FROM site_permissions WHERE origin = ? AND permission = ?")
        .run(origin, permission);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO site_permissions (origin, permission, decision, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(origin, permission) DO UPDATE SET
           decision = excluded.decision,
           updated_at = excluded.updated_at`,
      )
      .run(origin, permission, decision, now);
  }

  clearSitePermissions(): void {
    this.db.exec("DELETE FROM site_permissions");
  }

  getStat(key: string): number {
    const row = this.db.prepare("SELECT value FROM stats WHERE key = ?").get(key) as
      | { value: number }
      | undefined;
    return row?.value ?? 0;
  }

  incrementStat(key: string, amount: number): void {
    if (amount <= 0) return;
    this.db
      .prepare(
        `INSERT INTO stats (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = value + excluded.value`,
      )
      .run(key, amount);
  }

  close(): void {
    this.db.close();
  }

  private folderExists(id: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM bookmark_folders WHERE id = ?")
      .get(id);
    return Boolean(row);
  }
}
