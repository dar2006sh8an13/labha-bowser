import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MemoryDownloadStore } from "../electron/storage/BrowserDatabase";

const { ipcHandlers, ipcListeners, mockShell } = vi.hoisted(() => ({
  ipcHandlers: new Map<string, (...args: unknown[]) => unknown>(),
  ipcListeners: new Map<string, (...args: unknown[]) => void>(),
  mockShell: {
    openPath: vi.fn().mockResolvedValue(""),
    showItemInFolder: vi.fn(),
  },
}));

vi.mock("electron", () => ({
  app: {
    getPath: vi.fn(() => os.tmpdir()),
  },
  shell: mockShell,
  ipcMain: {
    handle: vi.fn((channel: string, fn: (...args: unknown[]) => unknown) => {
      ipcHandlers.set(channel, fn);
    }),
    on: vi.fn((channel: string, fn: (...args: unknown[]) => void) => {
      ipcListeners.set(channel, fn);
    }),
    removeHandler: vi.fn((channel: string) => {
      ipcHandlers.delete(channel);
    }),
    removeAllListeners: vi.fn((channel: string) => {
      ipcListeners.delete(channel);
    }),
  },
}));

import { DownloadManager } from "../electron/downloads/DownloadManager";
import { registerBrowserIpc, unregisterBrowserIpc } from "../electron/security/ipc";

describe("DownloadManager integration", () => {
  it("handles multiple concurrent downloads, pause/resume/cancel, and collision-safe paths", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "labha-dl-"));
    fs.writeFileSync(path.join(tmpDir, "report.pdf"), "existing");

    const session = new EventEmitter();
    const store = new MemoryDownloadStore();
    const updates: unknown[] = [];
    const manager = new DownloadManager(
      session as never,
      store,
      () => tmpDir,
      (records) => updates.push(records),
    );

    const makeItem = (filename: string, totalBytes: number) => {
      let paused = false;
      let received = 0;
      return Object.assign(new EventEmitter(), {
        getFilename: () => filename,
        getURL: () => `https://example.com/${filename}`,
        setSavePath: vi.fn(),
        getTotalBytes: () => totalBytes,
        getReceivedBytes: () => received,
        isPaused: () => paused,
        canResume: () => paused,
        pause: vi.fn(() => { paused = true; }),
        resume: vi.fn(() => { paused = false; }),
        cancel: vi.fn(),
        setReceived: (n: number) => { received = n; },
      });
    };

    const item1 = makeItem("report.pdf", 1000);
    const item2 = makeItem("archive.zip", 2000);

    session.emit("will-download", {}, item1);
    session.emit("will-download", {}, item2);

    const list = manager.getDownloads();
    expect(list).toHaveLength(2);
    // Existing report.pdf must not be overwritten.
    expect(item1.setSavePath).toHaveBeenCalledWith(path.join(tmpDir, "report (1).pdf"));

    const dl1 = list.find((d) => d.filename === "report (1).pdf")!;
    const dl2 = list.find((d) => d.filename === "archive.zip")!;

    manager.pause(dl1.id);
    expect(manager.getDownloads().find((d) => d.id === dl1.id)?.status).toBe("paused");

    manager.resume(dl1.id);
    expect(manager.getDownloads().find((d) => d.id === dl1.id)?.status).toBe("in_progress");

    item1.setReceived(1000);
    item1.emit("done", {}, "completed");
    item2.emit("done", {}, "interrupted");

    const final = manager.getDownloads();
    expect(final.find((d) => d.id === dl1.id)?.status).toBe("completed");
    expect(final.find((d) => d.id === dl2.id)?.status).toBe("failed");

    manager.clearFinished("all");
    expect(manager.getDownloads()).toHaveLength(0);

    manager.destroy();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});

describe("IPC registration & security boundaries", () => {
  it("routes IPC calls through resolveSender, validates inputs, and cleans up on unregister", () => {
    ipcHandlers.clear();
    ipcListeners.clear();

    const normalContext = {
      profile: { isPrivate: false, downloads: { getDownloads: vi.fn(() => []) } },
      tabs: { getState: vi.fn(() => ({ tabs: [], activeTabId: "" })), navigate: vi.fn() },
    };
    const privateContext = {
      profile: { isPrivate: true, downloads: { getDownloads: vi.fn(() => []) } },
      tabs: { getState: vi.fn(() => ({ tabs: [], activeTabId: "" })) },
    };

    const mockBrowser = {
      resolveSender: vi.fn((event: { isPrivate?: boolean }) =>
        event.isPrivate ? privateContext : normalContext,
      ),
      database: {
        getHistory: vi.fn(() => [{ id: "1", url: "https://example.com", title: "Ex", visitedAt: 1 }]),
        deleteHistoryEntry: vi.fn(),
        clearHistory: vi.fn(),
      },
    };

    registerBrowserIpc(mockBrowser as never);
    expect(ipcHandlers.has("browser:get-state")).toBe(true);
    expect(ipcHandlers.has("downloads:list")).toBe(true);
    expect(ipcListeners.has("browser:set-content-bounds")).toBe(true);

    // Normal window can read history.
    const historyHandler = ipcHandlers.get("history:list")!;
    expect(historyHandler({ isPrivate: false }, "")).toHaveLength(1);

    // Private window receives empty history and cannot delete/clear normal history.
    expect(historyHandler({ isPrivate: true }, "")).toEqual([]);
    const deleteHistory = ipcHandlers.get("history:delete")!;
    expect(() => deleteHistory({ isPrivate: true }, "valid-id")).toThrow("private window");

    // Invalid IDs are rejected by argument validation.
    const navHandler = ipcHandlers.get("browser:navigate")!;
    expect(() => navHandler({ isPrivate: false }, "", "https://example.com")).toThrow();

    unregisterBrowserIpc();
    expect(ipcHandlers.size).toBe(0);
    expect(ipcListeners.size).toBe(0);
  });
});
