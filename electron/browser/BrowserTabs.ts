import { randomUUID } from "node:crypto";
import {
  WebContentsView,
  type BrowserWindow,
  type Event as ElectronEvent,
  type Input,
  type Session,
  type WebContents,
} from "electron";
import type { BrowserBounds, BrowserSettings, BrowserState, BrowserTab } from "../shared";
import {
  createNavigationErrorPage,
  isWebUrl,
  resolveNavigationInput,
} from "../navigation";
import { buildSearchUrl, findSearchEngine } from "../search/searchEngines";
import { FONT_SIZES, ZOOM_LEVELS } from "../settings/settings";
import type { BrowserDatabase } from "../storage/BrowserDatabase";

export interface BrowserTabsOptions {
  window: BrowserWindow;
  session: Session;
  isPrivate: boolean;
  onChange: (state: BrowserState) => void;
  getSettings: () => Readonly<BrowserSettings>;
  /** History is recorded only for normal windows; private windows pass nothing. */
  history?: BrowserDatabase;
  onOpenPrivateWindow: () => void;
  onOpenSettings: () => void;
}

interface ManagedTab {
  state: BrowserTab;
  view: WebContentsView;
  showingLoadErrorFor?: string;
  /** Increases with every navigate() call so a superseded load cannot report its result. */
  navigationToken: number;
}

export class BrowserTabs {
  private readonly tabs = new Map<string, ManagedTab>();
  private activeTabId = "";
  private contentBounds: BrowserBounds = { x: 0, y: 112, width: 0, height: 0 };
  private contentVisible = true;
  private pendingEmit: NodeJS.Timeout | null = null;
  private readonly window: BrowserWindow;
  private readonly onChange: (state: BrowserState) => void;
  private readonly database?: BrowserDatabase;

  constructor(private readonly options: BrowserTabsOptions) {
    this.window = options.window;
    this.onChange = options.onChange;
    this.database = options.history;
    this.window.webContents.on("before-input-event", (event, input) => {
      this.handleShortcutInput(event, input);
    });
  }

  get isPrivate(): boolean {
    return this.options.isPrivate;
  }

  hasWebContents(contents: WebContents): boolean {
    for (const tab of this.tabs.values()) {
      if (tab.view.webContents === contents) return true;
    }
    return false;
  }

  getTabInfo(id: string): { state: BrowserTab; contents: WebContents } | null {
    const tab = this.tabs.get(id);
    return tab ? { state: { ...tab.state }, contents: tab.view.webContents } : null;
  }

  /** URLs of open web pages, used to restore the session on the next start. */
  getTabUrls(): string[] {
    return [...this.tabs.values()].map(({ state }) => state.url).filter((url) => isWebUrl(url));
  }

  recordBlockedRequest(contents: WebContents): void {
    for (const tab of this.tabs.values()) {
      if (tab.view.webContents === contents) {
        tab.state.blockedCount += 1;
        this.scheduleEmit();
        return;
      }
    }
  }

  /** Hides the active website while the browser shows a full-page view such as Settings. */
  setContentVisible(visible: boolean): void {
    this.contentVisible = visible;
    this.tabs.get(this.activeTabId)?.view.setVisible(visible);
  }

  getState(): BrowserState {
    return {
      tabs: [...this.tabs.values()].map(({ state }) => ({ ...state })),
      activeTabId: this.activeTabId,
    };
  }

  createTab(input?: string): void {
    const settings = this.options.getSettings();
    const id = randomUUID();
    const view = new WebContentsView({
      webPreferences: {
        session: this.options.session,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
        navigateOnDragDrop: false,
        safeDialogs: true,
        defaultFontSize: FONT_SIZES[settings.fontSize],
        zoomFactor: settings.defaultZoom / 100,
      },
    });
    const tab: ManagedTab = {
      state: {
        id,
        title: "New tab",
        url: "",
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        blockedCount: 0,
      },
      view,
      navigationToken: 0,
    };

    this.tabs.set(id, tab);
    this.bindEvents(tab);
    this.activateTab(id);
    view.setVisible(this.contentVisible);
    void this.navigate(id, input ?? settings.homepage).catch((error: unknown) => {
      console.error("Could not open the new tab", error);
    });
  }

  activateTab(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab || this.activeTabId === id) return;

    const previous = this.tabs.get(this.activeTabId);
    if (previous) this.window.contentView.removeChildView(previous.view);
    this.activeTabId = id;
    this.window.contentView.addChildView(tab.view);
    tab.view.setBounds(this.contentBounds);
    tab.view.setVisible(this.contentVisible);
    this.emitChange();
  }

  closeTab(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;

    const wasActive = this.activeTabId === id;
    if (wasActive) this.window.contentView.removeChildView(tab.view);
    this.tabs.delete(id);
    tab.view.webContents.close();

    if (this.tabs.size === 0) {
      this.createTab();
      return;
    }

    if (wasActive) {
      const next = [...this.tabs.keys()][0];
      this.activeTabId = "";
      this.activateTab(next);
    } else {
      this.emitChange();
    }
  }

  async navigate(id: string, input: string): Promise<void> {
    const tab = this.tabs.get(id);
    if (!tab) return;
    const settings = this.options.getSettings();
    const engine = findSearchEngine(settings.searchEngineId, settings.customSearchEngines);
    const url = resolveNavigationInput(input, (query) => buildSearchUrl(engine.searchUrl, query));
    const token = ++tab.navigationToken;
    tab.showingLoadErrorFor = undefined;
    tab.state.url = url;
    tab.state.title = "Loading";
    tab.state.isLoading = true;
    tab.state.errorMessage = undefined;
    this.emitChange();
    try {
      await tab.view.webContents.loadURL(url);
      if (token === tab.navigationToken) this.syncTab(tab);
    } catch (reason) {
      // A newer navigation has replaced this one; its outcome no longer matters.
      if (token !== tab.navigationToken || tab.view.webContents.isDestroyed()) return;
      const code = (reason as { code?: string; errno?: number } | null)?.code;
      const message = reason instanceof Error ? reason.message : String(reason);
      if (code === "ERR_ABORTED" || message.includes("ERR_ABORTED")) {
        tab.state.isLoading = false;
        this.syncTab(tab);
        return;
      }
      this.showLoadError(tab, url, message);
    }
  }

  goBack(id: string): void {
    const tab = this.tabs.get(id);
    if (tab?.view.webContents.navigationHistory.canGoBack()) {
      tab.view.webContents.navigationHistory.goBack();
    }
  }

  goForward(id: string): void {
    const tab = this.tabs.get(id);
    if (tab?.view.webContents.navigationHistory.canGoForward()) {
      tab.view.webContents.navigationHistory.goForward();
    }
  }

  reload(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    if (tab.state.errorMessage) {
      void this.navigate(id, tab.state.url);
      return;
    }
    tab.view.webContents.reload();
  }

  stop(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab || tab.view.webContents.isDestroyed()) return;
    tab.view.webContents.stop();
    tab.state.isLoading = false;
    this.syncTab(tab);
  }

  nextTab(reverse = false): void {
    const ids = [...this.tabs.keys()];
    if (ids.length <= 1) return;
    const currentIndex = ids.indexOf(this.activeTabId);
    const offset = reverse ? -1 : 1;
    const nextIndex = (currentIndex + offset + ids.length) % ids.length;
    this.activateTab(ids[nextIndex]);
  }

  setContentBounds(bounds: BrowserBounds): void {
    if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) {
      return;
    }
    this.contentBounds = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    this.tabs.get(this.activeTabId)?.view.setBounds(this.contentBounds);
  }

  destroy(): void {
    if (this.pendingEmit) clearTimeout(this.pendingEmit);
    for (const { view } of this.tabs.values()) {
      if (!view.webContents.isDestroyed()) view.webContents.close();
    }
    this.tabs.clear();
  }

  private zoom(direction: -1 | 0 | 1): void {
    const tab = this.tabs.get(this.activeTabId);
    if (!tab || tab.view.webContents.isDestroyed()) return;
    const contents = tab.view.webContents;
    if (direction === 0) {
      contents.setZoomFactor(this.options.getSettings().defaultZoom / 100);
      return;
    }
    const current = Math.round(contents.getZoomFactor() * 100);
    const next =
      direction > 0
        ? ZOOM_LEVELS.find((level) => level > current)
        : [...ZOOM_LEVELS].reverse().find((level) => level < current);
    if (next) contents.setZoomFactor(next / 100);
  }

  private bindEvents(tab: ManagedTab): void {
    const { webContents } = tab.view;
    webContents.on("did-start-loading", () => {
      tab.state.isLoading = true;
      this.emitChange();
    });
    webContents.on("did-stop-loading", () => {
      tab.state.isLoading = false;
      this.syncTab(tab);
    });
    webContents.on("did-navigate", (_event, url) => {
      if (isWebUrl(url)) {
        tab.state.url = url;
        this.database?.recordVisit(url, webContents.getTitle() || tab.state.title);
      }
      this.syncTab(tab);
    });
    webContents.on("did-navigate-in-page", (_event, url) => {
      if (isWebUrl(url)) {
        tab.state.url = url;
        this.database?.recordVisit(url, webContents.getTitle() || tab.state.title);
      }
      this.syncTab(tab);
    });
    webContents.on("did-start-navigation", (_event, url, isInPlace, isMainFrame) => {
      if (isMainFrame && isWebUrl(url)) {
        tab.showingLoadErrorFor = undefined;
        tab.state.url = url;
        tab.state.errorMessage = undefined;
        if (!isInPlace) tab.state.blockedCount = 0;
      }
    });
    webContents.on(
      "did-fail-load",
      (_event, errorCode, errorDescription, failedUrl, isMainFrame) => {
        if (isMainFrame && errorCode !== -3 && isWebUrl(failedUrl)) {
          this.showLoadError(tab, failedUrl, errorDescription);
        }
      },
    );
    webContents.on("page-title-updated", (_event, title) => {
      tab.state.title = title || "New tab";
      if (isWebUrl(tab.state.url)) {
        this.database?.updateRecentVisitTitle(tab.state.url, tab.state.title);
      }
      this.emitChange();
    });
    webContents.on("will-navigate", (event, url) => {
      if (!isWebUrl(url)) event.preventDefault();
    });
    webContents.on("will-redirect", (event, url) => {
      if (!isWebUrl(url)) event.preventDefault();
    });
    webContents.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) this.createTab(url);
      return { action: "deny" };
    });
    webContents.on("before-input-event", (event, input) => {
      this.handleShortcutInput(event, input);
    });
  }

  private handleShortcutInput(event: ElectronEvent, input: Input): void {
    if (input.type !== "keyDown") return;

    const hasCtrlOrMeta = input.control || input.meta;
    const key = input.key.toLowerCase();

    if (hasCtrlOrMeta && !input.alt) {
      if (key === "n" && input.shift) {
        event.preventDefault();
        this.options.onOpenPrivateWindow();
        return;
      }
      if (input.key === "," && !input.shift) {
        event.preventDefault();
        this.options.onOpenSettings();
        return;
      }
      if ((input.key === "=" || input.key === "+") && !input.shift) {
        event.preventDefault();
        this.zoom(1);
        return;
      }
      if (input.key === "+" && input.shift) {
        event.preventDefault();
        this.zoom(1);
        return;
      }
      if (input.key === "-" && !input.shift) {
        event.preventDefault();
        this.zoom(-1);
        return;
      }
      if (input.key === "0" && !input.shift) {
        event.preventDefault();
        this.zoom(0);
        return;
      }
      if (key === "t" && !input.shift) {
        event.preventDefault();
        this.createTab();
        return;
      }
      if (key === "w" && !input.shift && this.activeTabId) {
        event.preventDefault();
        this.closeTab(this.activeTabId);
        return;
      }
      if (input.key === "Tab") {
        event.preventDefault();
        this.nextTab(input.shift);
        return;
      }
      if (key === "l" && !input.shift) {
        event.preventDefault();
        if (!this.window.isDestroyed()) {
          this.window.webContents.focus();
          this.window.webContents.send("browser:focus-address");
        }
        return;
      }
      if (key === "r" && !input.shift && this.activeTabId) {
        event.preventDefault();
        this.reload(this.activeTabId);
        return;
      }
    }

    if (input.alt && !hasCtrlOrMeta && !input.shift && this.activeTabId) {
      if (input.key === "ArrowLeft") {
        event.preventDefault();
        this.goBack(this.activeTabId);
        return;
      }
      if (input.key === "ArrowRight") {
        event.preventDefault();
        this.goForward(this.activeTabId);
        return;
      }
    }

    if (input.key === "Escape" && !hasCtrlOrMeta && !input.alt && !input.shift) {
      const active = this.tabs.get(this.activeTabId);
      if (active?.state.isLoading) {
        event.preventDefault();
        this.stop(this.activeTabId);
      }
    }
  }

  private syncTab(tab: ManagedTab): void {
    const history = tab.view.webContents.navigationHistory;
    tab.state.canGoBack = history.canGoBack();
    tab.state.canGoForward = history.canGoForward();
    this.emitChange();
  }

  private showLoadError(tab: ManagedTab, url: string, reason: string): void {
    if (tab.showingLoadErrorFor === url || tab.view.webContents.isDestroyed()) return;

    tab.showingLoadErrorFor = url;
    tab.state.url = url;
    tab.state.title = "Page unavailable";
    tab.state.isLoading = false;
    tab.state.errorMessage = reason;
    this.syncTab(tab);
    void tab.view.webContents
      .loadURL(createNavigationErrorPage(url, reason))
      .catch((error: unknown) => {
        console.error("Failed to display the navigation error page", error);
      });
  }

  /** Coalesces frequent updates, such as blocked-request counts, into one message. */
  private scheduleEmit(): void {
    if (this.pendingEmit) return;
    this.pendingEmit = setTimeout(() => {
      this.pendingEmit = null;
      this.emitChange();
    }, 250);
  }

  private emitChange(): void {
    if (!this.window.isDestroyed()) this.onChange(this.getState());
  }
}
