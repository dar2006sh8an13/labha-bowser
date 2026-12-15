import { useState, type FormEvent } from "react";
import {
  Bookmark,
  Clock,
  Download,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  BookmarkFolder,
  BookmarkItem,
  DownloadRecord,
  DownloadStatus,
  HistoryClearPeriod,
  HistoryEntry,
} from "../../electron/shared";
import { errorMessage } from "../lib/errors";

export type PanelTab = "bookmarks" | "history" | "downloads";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 || unitIndex === 0 ? Math.round(value) : value.toFixed(1)} ${units[unitIndex]}`;
}

function formatDownloadStatus(status: DownloadStatus): string {
  switch (status) {
    case "in_progress": return "In progress";
    case "completed": return "Completed";
    case "paused": return "Paused";
    case "cancelled": return "Cancelled";
    case "failed": return "Failed";
  }
}

interface LibraryPanelProps {
  activePanel: PanelTab;
  onSwitchPanel: (panel: PanelTab) => void;
  onClose: () => void;
  folders: BookmarkFolder[];
  bookmarks: BookmarkItem[];
  selectedFolderId: string | "all" | "root";
  onSelectFolder: (folderId: string | "all" | "root") => void;
  bookmarkQuery: string;
  onBookmarkQueryChange: (query: string) => void;
  onAddBookmark: (input: {
    title: string;
    url: string;
    folderId: string | null;
  }) => Promise<void>;
  onUpdateBookmark: (
    id: string,
    input: { title: string; url: string; folderId: string | null },
  ) => Promise<void>;
  onDeleteBookmark: (id: string) => Promise<void>;
  onCreateFolder: (name: string) => Promise<void>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  history: HistoryEntry[];
  historyQuery: string;
  onHistoryQueryChange: (query: string) => void;
  onDeleteHistoryEntry: (id: string) => Promise<void>;
  onClearHistory: (period: HistoryClearPeriod) => Promise<void>;
  downloads: DownloadRecord[];
  onPauseDownload: (id: string) => Promise<void>;
  onResumeDownload: (id: string) => Promise<void>;
  onCancelDownload: (id: string) => Promise<void>;
  onOpenDownloadedFile: (id: string) => Promise<string>;
  onOpenDownloadFolder: (id: string) => Promise<void>;
  onRemoveDownload: (id: string) => Promise<void>;
  onOpenUrl: (url: string) => void;
  currentPageTitle: string;
  currentPageUrl: string;
  isPrivate?: boolean;
}

export function LibraryPanel({
  activePanel,
  onSwitchPanel,
  onClose,
  folders,
  bookmarks,
  selectedFolderId,
  onSelectFolder,
  bookmarkQuery,
  onBookmarkQueryChange,
  onAddBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  history,
  historyQuery,
  onHistoryQueryChange,
  onDeleteHistoryEntry,
  onClearHistory,
  downloads,
  onPauseDownload,
  onResumeDownload,
  onCancelDownload,
  onOpenDownloadedFile,
  onOpenDownloadFolder,
  onRemoveDownload,
  onOpenUrl,
  currentPageTitle,
  currentPageUrl,
  isPrivate = false,
}: LibraryPanelProps) {
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newFolderId, setNewFolderId] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editFolderId, setEditFolderId] = useState<string>("");
  const [panelError, setPanelError] = useState("");
  const [clearPeriod, setClearPeriod] = useState<HistoryClearPeriod>("hour");

  const visibleBookmarks = bookmarks.filter((item) => {
    if (selectedFolderId === "all") return true;
    if (selectedFolderId === "root") return item.folderId === null;
    return item.folderId === selectedFolderId;
  });

  async function handleCreateFolder(event: FormEvent) {
    event.preventDefault();
    if (!newFolderName.trim()) return;
    setPanelError("");
    try {
      await onCreateFolder(newFolderName);
      setNewFolderName("");
    } catch (reason) {
      setPanelError(errorMessage(reason, "Could not create folder."));
    }
  }

  async function handleRenameFolder(id: string) {
    if (!renameFolderValue.trim()) return;
    setPanelError("");
    try {
      await onRenameFolder(id, renameFolderValue);
      setRenamingFolderId(null);
    } catch (reason) {
      setPanelError(errorMessage(reason, "Could not rename folder."));
    }
  }

  async function handleAddBookmark(event: FormEvent) {
    event.preventDefault();
    setPanelError("");
    try {
      await onAddBookmark({
        title: newTitle || currentPageTitle,
        url: newUrl || currentPageUrl,
        folderId: newFolderId || null,
      });
      setNewTitle("");
      setNewUrl("");
    } catch (reason) {
      setPanelError(errorMessage(reason, "Could not add bookmark."));
    }
  }

  async function handleSaveEdit(id: string) {
    setPanelError("");
    try {
      await onUpdateBookmark(id, {
        title: editTitle,
        url: editUrl,
        folderId: editFolderId || null,
      });
      setEditingId(null);
    } catch (reason) {
      setPanelError(errorMessage(reason, "Could not update bookmark."));
    }
  }

  const panelLabel =
    activePanel === "bookmarks"
      ? "Bookmarks manager"
      : activePanel === "history"
        ? "Browsing history"
        : "Download manager";

  return (
    <aside className="side-panel" aria-label={panelLabel}>
      <div className="panel-header">
        <div className="panel-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === "bookmarks"}
            className={`panel-tab${activePanel === "bookmarks" ? " active" : ""}`}
            onClick={() => {
              setPanelError("");
              onSwitchPanel("bookmarks");
            }}
          >
            <Bookmark size={14} />
            Bookmarks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === "history"}
            className={`panel-tab${activePanel === "history" ? " active" : ""}`}
            onClick={() => {
              setPanelError("");
              onSwitchPanel("history");
            }}
          >
            <Clock size={14} />
            History
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === "downloads"}
            className={`panel-tab${activePanel === "downloads" ? " active" : ""}`}
            onClick={() => {
              setPanelError("");
              onSwitchPanel("downloads");
            }}
          >
            <Download size={14} />
            Downloads
          </button>
        </div>
        <button
          type="button"
          className="icon-button panel-close"
          onClick={onClose}
          aria-label="Close panel"
          title="Close panel"
        >
          <X size={16} />
        </button>
      </div>

      {panelError && <div className="panel-error" role="alert">{panelError}</div>}

      {activePanel === "bookmarks" ? (
        <div className="panel-body">
          <div className="panel-search">
            <Search size={14} />
            <input
              value={bookmarkQuery}
              onChange={(event) => onBookmarkQueryChange(event.target.value)}
              placeholder="Search saved bookmarks"
              aria-label="Search saved bookmarks"
            />
          </div>

          <form className="panel-inline-form" onSubmit={(event) => void handleCreateFolder(event)}>
            <input
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              placeholder="New folder name"
              aria-label="New folder name"
            />
            <button type="submit" className="panel-button" title="Create bookmark folder">
              <FolderPlus size={14} />
              Folder
            </button>
          </form>

          <div className="folder-list" aria-label="Bookmark folders">
            <button
              type="button"
              className={`folder-chip${selectedFolderId === "all" ? " active" : ""}`}
              onClick={() => onSelectFolder("all")}
            >
              All ({bookmarks.length})
            </button>
            <button
              type="button"
              className={`folder-chip${selectedFolderId === "root" ? " active" : ""}`}
              onClick={() => onSelectFolder("root")}
            >
              Bookmarks bar
            </button>
            {folders.map((folder) => (
              <div key={folder.id} className="folder-chip-wrap">
                {renamingFolderId === folder.id ? (
                  <div className="folder-rename-row">
                    <input
                      value={renameFolderValue}
                      onChange={(event) => setRenameFolderValue(event.target.value)}
                      aria-label="Rename folder"
                    />
                    <button type="button" className="panel-button" onClick={() => void handleRenameFolder(folder.id)}>Save</button>
                    <button type="button" className="panel-button ghost" onClick={() => setRenamingFolderId(null)}>Cancel</button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className={`folder-chip${selectedFolderId === folder.id ? " active" : ""}`}
                      onClick={() => onSelectFolder(folder.id)}
                    >
                      <Folder size={12} />
                      {folder.name}
                    </button>
                    <button
                      type="button"
                      className="chip-action"
                      aria-label={`Rename ${folder.name}`}
                      onClick={() => {
                        setRenamingFolderId(folder.id);
                        setRenameFolderValue(folder.name);
                      }}
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      className="chip-action"
                      aria-label={`Delete ${folder.name}`}
                      onClick={() => {
                        if (selectedFolderId === folder.id) onSelectFolder("all");
                        void onDeleteFolder(folder.id);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>

          <form className="panel-card" onSubmit={(event) => void handleAddBookmark(event)}>
            <div className="panel-card-title">Add bookmark</div>
            <input
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder={currentPageTitle ? `Name (${currentPageTitle})` : "Bookmark name"}
              aria-label="Bookmark name"
            />
            <input
              value={newUrl}
              onChange={(event) => setNewUrl(event.target.value)}
              placeholder={currentPageUrl ? `URL (${currentPageUrl})` : "https://example.com"}
              aria-label="Bookmark URL"
            />
            <div className="panel-card-row">
              <select
                value={newFolderId}
                onChange={(event) => setNewFolderId(event.target.value)}
                aria-label="Bookmark folder"
              >
                <option value="">Bookmarks bar (no folder)</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>{folder.name}</option>
                ))}
              </select>
              <button type="submit" className="panel-button primary">
                <Plus size={14} />
                Add
              </button>
            </div>
          </form>

          <div className="panel-list">
            {visibleBookmarks.length === 0 ? (
              <div className="panel-empty">No bookmarks match this view.</div>
            ) : (
              visibleBookmarks.map((item) => {
                const folderName = folders.find((f) => f.id === item.folderId)?.name;
                return (
                  <div key={item.id} className="panel-item">
                    {editingId === item.id ? (
                      <div className="panel-edit-form">
                        <input
                          value={editTitle}
                          onChange={(event) => setEditTitle(event.target.value)}
                          aria-label="Edit bookmark name"
                        />
                        <input
                          value={editUrl}
                          onChange={(event) => setEditUrl(event.target.value)}
                          aria-label="Edit bookmark URL"
                        />
                        <select
                          value={editFolderId}
                          onChange={(event) => setEditFolderId(event.target.value)}
                          aria-label="Edit bookmark folder"
                        >
                          <option value="">Bookmarks bar</option>
                          {folders.map((folder) => (
                            <option key={folder.id} value={folder.id}>{folder.name}</option>
                          ))}
                        </select>
                        <div className="panel-edit-actions">
                          <button type="button" className="panel-button primary" onClick={() => void handleSaveEdit(item.id)}>Save</button>
                          <button type="button" className="panel-button ghost" onClick={() => setEditingId(null)}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="panel-item-link"
                          onClick={() => onOpenUrl(item.url)}
                          title={item.url}
                        >
                          <span className="panel-item-title">{item.title}</span>
                          <span className="panel-item-meta">
                            {folderName ? `${folderName} · ` : ""}
                            {item.url}
                          </span>
                        </button>
                        <div className="panel-item-actions">
                          <button
                            type="button"
                            className="icon-button small"
                            aria-label={`Edit ${item.title}`}
                            title="Edit bookmark"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditTitle(item.title);
                              setEditUrl(item.url);
                              setEditFolderId(item.folderId ?? "");
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="icon-button small"
                            aria-label={`Delete ${item.title}`}
                            title="Delete bookmark"
                            onClick={() => void onDeleteBookmark(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : activePanel === "history" && isPrivate ? (
        <div className="panel-body">
          <div className="panel-empty">
            Pages you visit in private windows aren’t saved to your history.
          </div>
        </div>
      ) : activePanel === "history" ? (
        <div className="panel-body">
          <div className="panel-search">
            <Search size={14} />
            <input
              value={historyQuery}
              onChange={(event) => onHistoryQueryChange(event.target.value)}
              placeholder="Search browsing history"
              aria-label="Search browsing history"
            />
          </div>

          <div className="panel-inline-form">
            <select
              value={clearPeriod}
              onChange={(event) => setClearPeriod(event.target.value as HistoryClearPeriod)}
              aria-label="Clear history time period"
            >
              <option value="hour">Last hour</option>
              <option value="day">Last 24 hours</option>
              <option value="week">Last 7 days</option>
              <option value="all">All time</option>
            </select>
            <button
              type="button"
              className="panel-button danger"
              onClick={() => void onClearHistory(clearPeriod)}
            >
              Clear history
            </button>
          </div>

          <div className="panel-list">
            {history.length === 0 ? (
              <div className="panel-empty">No browsing history recorded.</div>
            ) : (
              history.map((entry) => (
                <div key={entry.id} className="panel-item">
                  <button
                    type="button"
                    className="panel-item-link"
                    onClick={() => onOpenUrl(entry.url)}
                    title={entry.url}
                  >
                    <span className="panel-item-title">{entry.title}</span>
                    <span className="panel-item-meta">
                      {new Date(entry.visitedAt).toLocaleString()} · {entry.url}
                    </span>
                  </button>
                  <div className="panel-item-actions">
                    <button
                      type="button"
                      className="icon-button small"
                      aria-label={`Delete ${entry.title} from history`}
                      title="Delete entry"
                      onClick={() => void onDeleteHistoryEntry(entry.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="panel-body">
          <div className="panel-list">
            {downloads.length === 0 ? (
              <div className="panel-empty">No downloads yet.</div>
            ) : (
              downloads.map((item) => {
                const percent =
                  item.totalBytes > 0
                    ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                    : 0;
                const sizeText =
                  item.status === "in_progress" || item.status === "paused"
                    ? item.totalBytes > 0
                      ? `${formatBytes(item.receivedBytes)} / ${formatBytes(item.totalBytes)} (${percent}%)`
                      : formatBytes(item.receivedBytes)
                    : item.totalBytes > 0
                      ? formatBytes(item.totalBytes)
                      : formatBytes(item.receivedBytes);

                return (
                  <div key={item.id} className="download-item">
                    <div className="download-top">
                      <span className="panel-item-title" title={item.filename}>
                        {item.filename}
                      </span>
                      <span className={`download-status status-${item.status}`}>
                        {formatDownloadStatus(item.status)}
                      </span>
                    </div>
                    <div className="panel-item-meta">
                      {sizeText}
                      {item.errorMessage ? ` · ${item.errorMessage}` : ""}
                    </div>
                    {(item.status === "in_progress" || item.status === "paused") && (
                      <div className="download-progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                        <div
                          className={`download-progress-fill${item.totalBytes <= 0 ? " indeterminate" : ""}`}
                          style={item.totalBytes > 0 ? { width: `${percent}%` } : undefined}
                        />
                      </div>
                    )}
                    <div className="download-actions">
                      {item.status === "in_progress" && item.canPause && (
                        <button
                          type="button"
                          className="panel-button"
                          onClick={() => void onPauseDownload(item.id)}
                        >
                          <Pause size={12} />
                          Pause
                        </button>
                      )}
                      {item.status === "paused" && item.canResume && (
                        <button
                          type="button"
                          className="panel-button primary"
                          onClick={() => void onResumeDownload(item.id)}
                        >
                          <Play size={12} />
                          Resume
                        </button>
                      )}
                      {(item.status === "in_progress" || item.status === "paused") && (
                        <button
                          type="button"
                          className="panel-button danger"
                          onClick={() => void onCancelDownload(item.id)}
                        >
                          <X size={12} />
                          Cancel
                        </button>
                      )}
                      {item.status === "completed" && (
                        <>
                          <button
                            type="button"
                            className="panel-button primary"
                            onClick={() => {
                              setPanelError("");
                              void onOpenDownloadedFile(item.id).then((err) => {
                                if (err) setPanelError(err);
                              });
                            }}
                          >
                            <ExternalLink size={12} />
                            Open file
                          </button>
                          <button
                            type="button"
                            className="panel-button"
                            onClick={() => void onOpenDownloadFolder(item.id)}
                          >
                            <FolderOpen size={12} />
                            Open folder
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="panel-button ghost"
                        onClick={() => void onRemoveDownload(item.id)}
                        title="Remove download record"
                      >
                        <Trash2 size={12} />
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
