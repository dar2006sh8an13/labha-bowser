import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Clock,
  Download,
  Folder,
  Globe2,
  LoaderCircle,
  LockKeyhole,
  Plus,
  LockOpen,
  RotateCw,
  Search,
  Settings,
  Shield,
  ShieldOff,
  Star,
  VenetianMask,
  X,
} from "lucide-react";
import type {
  AddressSuggestion,
  BookmarkFolder,
  BookmarkItem,
  DownloadRecord,
  HistoryClearPeriod,
  HistoryEntry,
  SettingsSnapshot,
  WindowInfo,
} from "../electron/shared";
import { LibraryPanel, type PanelTab } from "./components/LibraryPanel";
import { ProtectionPanel } from "./components/ProtectionPanel";
import { SettingsPage } from "./components/SettingsPage";
import { errorMessage } from "./lib/errors";
import { useBrowserStore } from "./store/browserStore";

type SidePanel = PanelTab | "protection";

function displayAddress(url: string): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return parsed.hostname + parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return url;
  }
}

export default function App() {
  const { tabs, activeTabId, setState } = useBrowserStore();
  const desktopAvailable = typeof window !== "undefined" && typeof window.labha !== "undefined";
  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeTabId),
    [activeTabId, tabs],
  );
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [activePanel, setActivePanel] = useState<SidePanel | null>(null);
  const [windowInfo, setWindowInfo] = useState<WindowInfo | null>(null);
  const [settingsSnapshot, setSettingsSnapshot] = useState<SettingsSnapshot | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const [addressEdited, setAddressEdited] = useState(false);
  const isPrivate = windowInfo?.isPrivate ?? false;
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [barBookmarks, setBarBookmarks] = useState<BookmarkItem[]>([]);
  const [barFolders, setBarFolders] = useState<BookmarkFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | "all" | "root">("all");
  const [bookmarkQuery, setBookmarkQuery] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const contentRef = useRef<HTMLElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);

  const refreshBookmarks = useCallback(async (query = bookmarkQuery) => {
    if (!desktopAvailable) return;
    const [filtered, all] = await Promise.all([
      window.labha.getBookmarks(query),
      query ? window.labha.getBookmarks("") : Promise.resolve(null),
    ]);
    setFolders(filtered.folders);
    setBookmarks(filtered.bookmarks);
    setBarFolders((all ?? filtered).folders);
    setBarBookmarks((all ?? filtered).bookmarks);
  }, [bookmarkQuery, desktopAvailable]);

  const refreshHistory = useCallback(async (query = historyQuery) => {
    if (!desktopAvailable) return;
    const entries = await window.labha.getHistory(query);
    setHistory(entries);
  }, [desktopAvailable, historyQuery]);

  useEffect(() => {
    if (!desktopAvailable) return;
    let mounted = true;
    const unsubscribeState = window.labha.onStateChange((state) => {
      if (mounted) setState(state);
    });
    const unsubscribeFocus = window.labha.onFocusAddress(() => {
      if (mounted) focusAddress();
    });
    const unsubscribeSettings = window.labha.onSettingsChange((snapshot) => {
      if (mounted) setSettingsSnapshot(snapshot);
    });
    const unsubscribeOpenSettings = window.labha.onOpenSettings(() => {
      if (mounted) setShowSettings(true);
    });
    void window.labha.getWindowInfo().then((info) => {
      if (mounted) setWindowInfo(info);
    });
    void window.labha.getSettings().then((snapshot) => {
      if (mounted) setSettingsSnapshot(snapshot);
    });
    const unsubscribeDownloads = window.labha.onDownloadsChange((records) => {
      if (!mounted) return;
      setDownloads((prev) => {
        const hadNew = records.length > prev.length && records.some((r) => r.status === "in_progress");
        if (hadNew) setActivePanel("downloads");
        return records;
      });
    });
    void window.labha.getState().then((state) => {
      if (mounted) setState(state);
    });
    void window.labha.getDownloads().then((records) => {
      if (mounted) setDownloads(records);
    });
    return () => {
      mounted = false;
      unsubscribeState();
      unsubscribeFocus();
      unsubscribeDownloads();
      unsubscribeSettings();
      unsubscribeOpenSettings();
    };
  }, [desktopAvailable, refreshBookmarks, setState]);

  useEffect(() => {
    if (!desktopAvailable) return;
    void refreshBookmarks(bookmarkQuery);
  }, [bookmarkQuery, desktopAvailable, refreshBookmarks]);

  useEffect(() => {
    if (!desktopAvailable || activePanel !== "history") return;
    void refreshHistory(historyQuery);
  }, [activePanel, activeTab?.url, activeTab?.title, desktopAvailable, historyQuery, refreshHistory]);

  useEffect(() => {
    setAddress(activeTab ? displayAddress(activeTab.url) : "");
    setError("");
    setAddressEdited(false);
    setSuggestions([]);
  }, [activeTab?.id, activeTab?.url]);

  // Websites are native views drawn above the page, so they are hidden while Settings is open.
  useEffect(() => {
    if (!desktopAvailable) return;
    window.labha.setContentVisible(!showSettings);
  }, [desktopAvailable, showSettings]);

  useEffect(() => {
    if (!desktopAvailable || !addressEdited || !address.trim()) {
      setSuggestions([]);
      setSelectedSuggestion(-1);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void window.labha.getAddressSuggestions(address).then((items) => {
        if (!cancelled) {
          setSuggestions(items);
          setSelectedSuggestion(-1);
        }
      }).catch(() => undefined);
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [address, addressEdited, desktopAvailable]);

  useEffect(() => {
    if (!desktopAvailable) return;
    const element = contentRef.current;
    if (!element) return;

    const updateBounds = () => {
      const rect = element.getBoundingClientRect();
      window.labha.setContentBounds({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      });
    };
    const observer = new ResizeObserver(updateBounds);
    observer.observe(element);
    window.addEventListener("resize", updateBounds);
    updateBounds();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateBounds);
    };
  }, [desktopAvailable]);

  async function openAddress(input: string) {
    if (!desktopAvailable || !activeTab || !input.trim()) return;
    setError("");
    setSuggestions([]);
    setAddressEdited(false);
    setShowSettings(false);
    try {
      await window.labha.navigate(activeTab.id, input);
      addressRef.current?.blur();
    } catch (reason) {
      setError(errorMessage(reason, "Could not open this address."));
      addressRef.current?.select();
    }
  }

  async function submitAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = suggestions[selectedSuggestion];
    await openAddress(chosen ? chosen.url ?? chosen.text : address);
  }

  function focusAddress() {
    addressRef.current?.focus();
    addressRef.current?.select();
  }

  const activeBookmark = useMemo(
    () =>
      activeTab?.url
        ? barBookmarks.find((item) => item.url === activeTab.url)
        : undefined,
    [activeTab?.url, barBookmarks],
  );
  const hasActiveDownloads = useMemo(
    () => downloads.some((item) => item.status === "in_progress"),
    [downloads],
  );
  const rootBarBookmarks = useMemo(
    () => barBookmarks.filter((item) => item.folderId === null),
    [barBookmarks],
  );

  async function toggleCurrentBookmark() {
    if (!desktopAvailable || !activeTab?.url) return;
    if (activeBookmark) {
      setSelectedFolderId("all");
      setActivePanel("bookmarks");
      return;
    }
    await window.labha.addBookmark({
      title: activeTab.title || activeTab.url,
      url: activeTab.url,
      folderId: null,
    });
    await refreshBookmarks();
  }

  function openUrlFromLibrary(url: string) {
    if (!desktopAvailable) return;
    if (activeTab) {
      void window.labha.navigate(activeTab.id, url);
    } else {
      void window.labha.createTab(url);
    }
  }

  function togglePanel(panel: SidePanel) {
    setActivePanel((current) => {
      const next = current === panel ? null : panel;
      if (next === "history") void refreshHistory();
      if (next === "bookmarks") void refreshBookmarks();
      return next;
    });
  }

  const engineName = settingsSnapshot?.searchEngines.find(
    (engine) => engine.id === settingsSnapshot.settings.searchEngineId,
  )?.name ?? "Google";
  const isHttps = activeTab?.url.startsWith("https:") && !activeTab.errorMessage;
  const isHttp = activeTab?.url.startsWith("http:");
  const blockerEnabled = settingsSnapshot?.settings.adBlockEnabled ?? true;

  return (
    <main className={`browser${isPrivate ? " private" : ""}`}>
      <header className="chrome">
        <div className="tab-strip" aria-label="Browser tabs">
          <div className="brand" title="Labha Browser">
            <span className="brand-mark"><Globe2 size={16} strokeWidth={2.2} /></span>
          </div>
          <div className="tabs">
            {tabs.map((tab) => (
              <button
                className={`tab${tab.id === activeTabId ? " active" : ""}${tab.isSuspended ? " suspended" : ""}`}
                key={tab.id}
                onClick={() => void window.labha.activateTab(tab.id)}
                title={tab.isSuspended ? `${tab.title} (Suspended to save memory)` : tab.title}
                aria-label={`Switch to ${tab.title}`}
              >
                {tab.isLoading
                  ? <LoaderCircle className="tab-spinner" size={14} />
                  : <Globe2 className="tab-favicon" size={14} />}
                <span className="tab-title">{tab.title || "New tab"}</span>
                <span
                  className="tab-close"
                  role="button"
                  tabIndex={0}
                  aria-label={`Close ${tab.title || "tab"}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    void window.labha.closeTab(tab.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      event.stopPropagation();
                      void window.labha.closeTab(tab.id);
                    }
                  }}
                >
                  <X size={13} />
                </span>
              </button>
            ))}
          </div>
          <button className="icon-button new-tab" disabled={!desktopAvailable} onClick={() => void window.labha.createTab()} aria-label="New tab" title="New tab (Ctrl+T)">
            <Plus size={17} />
          </button>
          {isPrivate ? (
            <div className="window-caption private-caption"><VenetianMask size={13} /> PRIVATE <span> WINDOW</span></div>
          ) : (
            <div className="window-caption">LABHA <span> BROWSER</span></div>
          )}
        </div>

        <div className="toolbar">
          <div className="navigation-buttons">
            <button className="icon-button" disabled={!activeTab?.canGoBack} onClick={() => activeTab && void window.labha.goBack(activeTab.id)} aria-label="Go back" title="Go back (Alt+Left)">
              <ArrowLeft size={17} />
            </button>
            <button className="icon-button" disabled={!activeTab?.canGoForward} onClick={() => activeTab && void window.labha.goForward(activeTab.id)} aria-label="Go forward" title="Go forward (Alt+Right)">
              <ArrowRight size={17} />
            </button>
            <button
              className="icon-button"
              disabled={!activeTab}
              onClick={() => {
                if (!activeTab) return;
                if (activeTab.isLoading) {
                  void window.labha.stop(activeTab.id);
                } else {
                  void window.labha.reload(activeTab.id);
                }
              }}
              aria-label={activeTab?.isLoading ? "Stop loading" : "Reload"}
              title={activeTab?.isLoading ? "Stop loading (Esc)" : "Reload (Ctrl+R)"}
            >
              {activeTab?.isLoading ? <X size={16} /> : <RotateCw size={16} />}
            </button>
          </div>
          <form className={`address-form${error ? " has-error" : ""}`} onSubmit={(event) => void submitAddress(event)}>
            <button
              type="button"
              className={`address-icon site-info-button${isHttp ? " insecure" : ""}`}
              disabled={!activeTab?.url}
              onClick={() => togglePanel("protection")}
              aria-label={isHttps ? "Secure connection — view site information" : isHttp ? "Not secure — view site information" : "Site information"}
              title={isHttps ? "Connection is secure" : isHttp ? "Connection is not secure" : "Site information"}
            >
              {isHttps ? <LockKeyhole size={14} /> : isHttp ? <LockOpen size={14} /> : <Search size={15} />}
            </button>
            {isHttp && !addressEdited && <span className="not-secure-label">Not secure</span>}
            <input
              ref={addressRef}
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                setAddressEdited(true);
                if (error) setError("");
              }}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={() => window.setTimeout(() => setSuggestions([]), 150)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && suggestions.length) {
                  event.preventDefault();
                  setSelectedSuggestion((index) => (index + 1) % suggestions.length);
                } else if (event.key === "ArrowUp" && suggestions.length) {
                  event.preventDefault();
                  setSelectedSuggestion((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
                } else if (event.key === "Escape") {
                  setSuggestions([]);
                  setAddressEdited(false);
                  setAddress(activeTab ? displayAddress(activeTab.url) : "");
                }
              }}
              placeholder={`Search with ${engineName} or enter an address`}
              aria-label="Search or enter an address"
              aria-autocomplete="list"
              aria-expanded={suggestions.length > 0}
              aria-controls="address-suggestions"
              spellCheck={false}
              disabled={!desktopAvailable}
            />
            <button
              type="button"
              className={`shield-button${blockerEnabled ? "" : " off"}${activePanel === "protection" ? " is-active" : ""}`}
              disabled={!activeTab?.url}
              onClick={() => togglePanel("protection")}
              aria-label={`Ad and tracker blocking: ${activeTab?.blockedCount ?? 0} blocked on this page`}
              title={blockerEnabled ? `${activeTab?.blockedCount ?? 0} ads and trackers blocked on this page` : "Ad and tracker blocking is off"}
            >
              {blockerEnabled ? <Shield size={15} /> : <ShieldOff size={15} />}
              {blockerEnabled && (activeTab?.blockedCount ?? 0) > 0 && (
                <span className="shield-count">{(activeTab?.blockedCount ?? 0) > 99 ? "99+" : activeTab?.blockedCount}</span>
              )}
            </button>
            <button
              type="button"
              className={`bookmark-star${activeBookmark ? " active" : ""}`}
              disabled={!desktopAvailable || !activeTab?.url}
              onClick={() => void toggleCurrentBookmark()}
              aria-label={activeBookmark ? "Edit bookmark" : "Bookmark this page"}
              title={activeBookmark ? "Bookmarked — open in Bookmarks" : "Bookmark this page"}
            >
              <Star size={15} fill={activeBookmark ? "currentColor" : "none"} />
            </button>
          </form>
          <div className="toolbar-actions">
            <button
              type="button"
              className={`icon-button${activePanel === "bookmarks" ? " is-active" : ""}`}
              disabled={!desktopAvailable}
              onClick={() => togglePanel("bookmarks")}
              aria-label="Bookmarks manager"
              title="Bookmarks manager"
            >
              <Bookmark size={16} />
            </button>
            <button
              type="button"
              className={`icon-button${activePanel === "history" ? " is-active" : ""}`}
              disabled={!desktopAvailable}
              onClick={() => togglePanel("history")}
              aria-label="Browsing history"
              title="Browsing history"
            >
              <Clock size={16} />
            </button>
            <button
              type="button"
              className={`icon-button${activePanel === "downloads" ? " is-active" : ""}`}
              disabled={!desktopAvailable}
              onClick={() => togglePanel("downloads")}
              aria-label="Download manager"
              title="Download manager"
            >
              <Download size={16} />
              {hasActiveDownloads && (
                <span className="download-badge" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-button"
              disabled={!desktopAvailable}
              onClick={() => void window.labha.openPrivateWindow()}
              aria-label="New private window"
              title="New private window (Ctrl+Shift+N)"
            >
              <VenetianMask size={16} />
            </button>
            <button
              type="button"
              className={`icon-button${showSettings ? " is-active" : ""}`}
              disabled={!desktopAvailable}
              onClick={() => {
                if (isPrivate) void window.labha.openSettings();
                else setShowSettings((open) => !open);
              }}
              aria-label="Settings"
              title="Settings (Ctrl+,)"
            >
              <Settings size={16} />
            </button>
          </div>
        </div>
        <div className="bookmarks-bar" aria-label="Bookmarks bar">
          {barFolders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              className="bookmark-pill folder"
              onClick={() => {
                setSelectedFolderId(folder.id);
                setActivePanel("bookmarks");
              }}
              title={`Open folder ${folder.name}`}
            >
              <Folder size={13} />
              <span>{folder.name}</span>
            </button>
          ))}
          {rootBarBookmarks.map((item) => (
              <button
                key={item.id}
                type="button"
                className="bookmark-pill"
                onClick={() => openUrlFromLibrary(item.url)}
                title={`${item.title} (${item.url})`}
              >
                <Globe2 size={12} />
                <span>{item.title}</span>
              </button>
            ))}
          {barFolders.length === 0 && barBookmarks.length === 0 && (
            <span className="bookmarks-bar-empty">
              Bookmarks bar — click the star in the address bar to save a page
            </span>
          )}
        </div>
        {suggestions.length > 0 && (
          <ul className="address-suggestions" id="address-suggestions" role="listbox" aria-label="Suggestions">
            {suggestions.map((item, index) => (
              <li
                key={`${item.kind}-${item.url ?? item.text}-${index}`}
                role="option"
                aria-selected={index === selectedSuggestion}
                className={index === selectedSuggestion ? "selected" : ""}
                onMouseDown={(event) => {
                  event.preventDefault();
                  void openAddress(item.url ?? item.text);
                }}
              >
                {item.kind === "history" ? <Clock size={13} /> : item.kind === "bookmark" ? <Star size={13} /> : item.kind === "url" ? <Globe2 size={13} /> : <Search size={13} />}
                <span className="suggestion-text">{item.text}</span>
                {item.url && item.kind !== "url" && <span className="suggestion-meta">{displayAddress(item.url)}</span>}
                {item.kind === "search" && <span className="suggestion-meta">{item.title}</span>}
              </li>
            ))}
          </ul>
        )}
        {error && <div className="address-error" role="alert">{error}</div>}
        {activeTab?.isLoading && (
          <div className="loading-progress" role="progressbar" aria-label="Loading website" />
        )}
      </header>
      <div className="workspace">
        <section ref={contentRef} className="web-content" aria-label="Website content">
          {showSettings && settingsSnapshot && !isPrivate ? (
            <SettingsPage snapshot={settingsSnapshot} windowInfo={windowInfo} onClose={() => setShowSettings(false)} />
          ) : !desktopAvailable ? (
            <div className="preview-notice">
              <span className="preview-icon"><Globe2 size={24} /></span>
              <strong>Labha Browser preview</strong>
              <span>The interface preview is running in your browser.</span>
              <span>Website tabs and navigation require the Electron desktop app.</span>
            </div>
          ) : !activeTab ? (
            <div className="empty-state">
              <Globe2 size={34} />
              <span>Getting your browser ready…</span>
            </div>
          ) : null}
        </section>
        {activePanel === "protection" && (
          <ProtectionPanel
            tabId={activeTab?.id}
            tabUrl={activeTab?.url ?? ""}
            blockedCount={activeTab?.blockedCount ?? 0}
            isPrivate={isPrivate}
            onClose={() => setActivePanel(null)}
            onOpenSettings={() => {
              setActivePanel(null);
              if (isPrivate) void window.labha.openSettings();
              else setShowSettings(true);
            }}
          />
        )}
        {activePanel && activePanel !== "protection" && (
          <LibraryPanel
            isPrivate={isPrivate}
            activePanel={activePanel}
            onSwitchPanel={(panel) => {
              setActivePanel(panel);
              if (panel === "history") void refreshHistory();
              if (panel === "bookmarks") void refreshBookmarks();
            }}
            onClose={() => setActivePanel(null)}
            folders={folders}
            bookmarks={bookmarks}
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
            bookmarkQuery={bookmarkQuery}
            onBookmarkQueryChange={setBookmarkQuery}
            onAddBookmark={async (input) => {
              await window.labha.addBookmark(input);
              await refreshBookmarks();
            }}
            onUpdateBookmark={async (id, input) => {
              await window.labha.updateBookmark(id, input);
              await refreshBookmarks();
            }}
            onDeleteBookmark={async (id) => {
              await window.labha.deleteBookmark(id);
              await refreshBookmarks();
            }}
            onCreateFolder={async (name) => {
              await window.labha.createBookmarkFolder(name);
              await refreshBookmarks();
            }}
            onRenameFolder={async (id, name) => {
              await window.labha.renameBookmarkFolder(id, name);
              await refreshBookmarks();
            }}
            onDeleteFolder={async (id) => {
              await window.labha.deleteBookmarkFolder(id);
              await refreshBookmarks();
            }}
            history={history}
            historyQuery={historyQuery}
            onHistoryQueryChange={(q) => {
              setHistoryQuery(q);
              void refreshHistory(q);
            }}
            onDeleteHistoryEntry={async (id) => {
              await window.labha.deleteHistoryEntry(id);
              await refreshHistory();
            }}
            onClearHistory={async (period: HistoryClearPeriod) => {
              await window.labha.clearHistory(period);
              await refreshHistory();
            }}
            downloads={downloads}
            onPauseDownload={(id) => window.labha.pauseDownload(id)}
            onResumeDownload={(id) => window.labha.resumeDownload(id)}
            onCancelDownload={(id) => window.labha.cancelDownload(id)}
            onOpenDownloadedFile={(id) => window.labha.openDownloadedFile(id)}
            onOpenDownloadFolder={(id) => window.labha.openDownloadFolder(id)}
            onRemoveDownload={(id) => window.labha.removeDownload(id)}
            onOpenUrl={openUrlFromLibrary}
            currentPageTitle={activeTab?.title ?? ""}
            currentPageUrl={activeTab?.url ?? ""}
          />
        )}
      </div>
    </main>
  );
}
