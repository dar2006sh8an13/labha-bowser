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

const INACTIVE_TAB_SUSPEND_MS = 15 * 60 * 1000;
const SUSPEND_CHECK_INTERVAL_MS = 60 * 1000;

export interface CreateTabOptions {
  activate?: boolean;
  suspend?: boolean;
}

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
  inactiveSuspendMs?: number;
}

interface ManagedTab {
  state: BrowserTab;
  view: WebContentsView | null;
  lastActiveAt: number;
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
  private suspendTimer: NodeJS.Timeout | null = null;
  private readonly window: BrowserWindow;
  private readonly onChange: (state: BrowserState) => void;
  private readonly database?: BrowserDatabase;
  private readonly inactiveSuspendMs: number;

  constructor(private readonly options: BrowserTabsOptions) {
    this.window = options.window;
    this.onChange = options.onChange;
    this.database = options.history;
    this.inactiveSuspendMs = options.inactiveSuspendMs ?? INACTIVE_TAB_SUSPEND_MS;
    this.window.webContents.on("before-input-event", (event, input) => {
      this.handleShortcutInput(event, input);
    });
  }

  get isPrivate(): boolean {
    return this.options.isPrivate;
  }

  hasWebContents(contents: WebContents): boolean {
    for (const tab of this.tabs.values()) {
      if (tab.view && tab.view.webContents === contents) return true;
    }
    return false;
  }

  getTabInfo(id: string): { state: BrowserTab; contents: WebContents } | null {
    const tab = this.tabs.get(id);
    if (!tab?.view || tab.view.webContents.isDestroyed()) return null;
    return { state: { ...tab.state }, contents: tab.view.webContents };
  }

  /** URLs of open web pages, used to restore the session on the next start. */
  getTabUrls(): string[] {
    return [...this.tabs.values()].map(({ state }) => state.url).filter((url) => isWebUrl(url));
  }

  recordBlockedRequest(contents: WebContents): void {
    for (const tab of this.tabs.values()) {
      if (tab.view && tab.view.webContents === contents) {
        tab.state.blockedCount += 1;
        this.scheduleEmit();
        return;
      }
    }
  }

  /** Hides the active website while the browser shows a full-page view such as Settings. */
  setContentVisible(visible: boolean): void {
    this.contentVisible = visible;
    this.tabs.get(this.activeTabId)?.view?.setVisible(visible);
  }

  getState(): BrowserState {
    return {
      tabs: [...this.tabs.values()].map(({ state }) => ({ ...state })),
      activeTabId: this.activeTabId,
    };
  }

  createTab(input?: string, tabOptions: CreateTabOptions = {}): void {
    const settings = this.options.getSettings();
    const id = randomUUID();
    const activate = tabOptions.activate ?? true;
    const shouldSuspend = Boolean(tabOptions.suspend && !activate && input && isWebUrl(input));

    const tab: ManagedTab = {
      state: {
        id,
        title: shouldSuspend && input ? input : "New tab",
        url: shouldSuspend && input ? input : "",
        isLoading: false,
        isSuspended: shouldSuspend,
        canGoBack: false,
        canGoForward: false,
        blockedCount: 0,
      },
      view: null,
      lastActiveAt: Date.now(),
      navigationToken: 0,
    };

    this.tabs.set(id, tab);
    this.syncSuspendTimer();

    if (shouldSuspend) {
      this.emitChange();
      return;
    }

    const view = this.createView(tab);
    if (activate) {
      this.activateTab(id);
      view.setVisible(this.contentVisible);
    } else {
      this.emitChange();
    }
    void this.navigate(id, input ?? settings.homepage).catch((error: unknown) => {
      console.error("Could not open the new tab", error);
    });
  }

  activateTab(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab || this.activeTabId === id) return;

    const previous = this.tabs.get(this.activeTabId);
    if (previous) {
      previous.lastActiveAt = Date.now();
      if (previous.view) this.window.contentView.removeChildView(previous.view);
    }

    this.activeTabId = id;
    tab.lastActiveAt = Date.now();
    const wasSuspended = !tab.view;
    const view = this.wakeTab(tab);
    this.window.contentView.addChildView(view);
    view.setBounds(this.contentBounds);
    view.setVisible(this.contentVisible);
    this.emitChange();

    if (wasSuspended && isWebUrl(tab.state.url)) {
      void this.navigate(id, tab.state.url).catch((error: unknown) => {
        console.error("Could not restore suspended tab", error);
      });
    }
  }

  closeTab(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;

    const wasActive = this.activeTabId === id;
    if (wasActive && tab.view) this.window.contentView.removeChildView(tab.view);
    this.tabs.delete(id);
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      tab.view.webContents.close();
    }
    this.syncSuspendTimer();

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

  suspendTab(id: string): boolean {
    const tab = this.tabs.get(id);
    if (!tab || id === this.activeTabId || !tab.view) return false;
    if (tab.state.isLoading || !isWebUrl(tab.state.url)) return false;
    if (!tab.view.webContents.isDestroyed() && tab.view.webContents.isCurrentlyAudible()) {
      return false;
    }

    const view = tab.view;
    tab.view = null;
    tab.state.isSuspended = true;
    tab.state.isLoading = false;
    if (!view.webContents.isDestroyed()) {
      view.webContents.close();
    }
    this.emitChange();
    return true;
  }

  suspendInactiveTabs(now = Date.now()): number {
    let suspended = 0;
    for (const [id, tab] of this.tabs) {
      if (id === this.activeTabId || !tab.view) continue;
      if (now - tab.lastActiveAt >= this.inactiveSuspendMs) {
        if (this.suspendTab(id)) suspended += 1;
      }
    }
    return suspended;
  }

  async navigate(id: string, input: string): Promise<void> {
    const tab = this.tabs.get(id);
    if (!tab) return;
    const settings = this.options.getSettings();
    const engine = findSearchEngine(settings.searchEngineId, settings.customSearchEngines);
    const url = resolveNavigationInput(input, (query) => buildSearchUrl(engine.searchUrl, query));
    const view = this.wakeTab(tab);
    if (this.activeTabId === id && !this.window.contentView.children.includes(view)) {
      this.window.contentView.addChildView(view);
      view.setBounds(this.contentBounds);
      view.setVisible(this.contentVisible);
    }
    const token = ++tab.navigationToken;
    tab.showingLoadErrorFor = undefined;
    tab.state.url = url;
    tab.state.title = "Loading";
    tab.state.isLoading = true;
    tab.state.isSuspended = false;
    tab.state.errorMessage = undefined;
    this.emitChange();
    try {
      await view.webContents.loadURL(url);
      if (token === tab.navigationToken) this.syncTab(tab);
    } catch (reason) {
      // A newer navigation has replaced this one; its outcome no longer matters.
      if (token !== tab.navigationToken || view.webContents.isDestroyed()) return;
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
    if (tab?.view && !tab.view.webContents.isDestroyed() && tab.view.webContents.navigationHistory.canGoBack()) {
      tab.view.webContents.navigationHistory.goBack();
    }
  }

  goForward(id: string): void {
    const tab = this.tabs.get(id);
    if (tab?.view && !tab.view.webContents.isDestroyed() && tab.view.webContents.navigationHistory.canGoForward()) {
      tab.view.webContents.navigationHistory.goForward();
    }
  }

  reload(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    if (tab.state.errorMessage || !tab.view || tab.view.webContents.isDestroyed()) {
      if (tab.view && tab.view.webContents.isDestroyed()) {
        if (this.activeTabId === id) this.window.contentView.removeChildView(tab.view);
        tab.view = null;
      }
      void this.navigate(id, tab.state.url);
      return;
    }
    tab.view.webContents.reload();
  }

  stop(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab?.view || tab.view.webContents.isDestroyed()) return;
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
    const nextBounds: BrowserBounds = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    if (
      nextBounds.x === this.contentBounds.x &&
      nextBounds.y === this.contentBounds.y &&
      nextBounds.width === this.contentBounds.width &&
      nextBounds.height === this.contentBounds.height
    ) {
      return;
    }
    this.contentBounds = nextBounds;
    this.tabs.get(this.activeTabId)?.view?.setBounds(this.contentBounds);
  }

  destroy(): void {
    if (this.pendingEmit) clearTimeout(this.pendingEmit);
    if (this.suspendTimer) {
      clearInterval(this.suspendTimer);
      this.suspendTimer = null;
    }
    for (const { view } of this.tabs.values()) {
      if (view && !view.webContents.isDestroyed()) view.webContents.close();
    }
    this.tabs.clear();
  }

  private createView(tab: ManagedTab): WebContentsView {
    const settings = this.options.getSettings();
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
    tab.view = view;
    tab.state.isSuspended = false;
    this.bindEvents(tab, view);
    return view;
  }

  private wakeTab(tab: ManagedTab): WebContentsView {
    if (tab.view && !tab.view.webContents.isDestroyed()) return tab.view;
    if (tab.view && tab.view.webContents.isDestroyed()) {
      if (this.activeTabId === tab.state.id) {
        this.window.contentView.removeChildView(tab.view);
      }
      tab.view = null;
    }
    return this.createView(tab);
  }

  private syncSuspendTimer(): void {
    if (this.tabs.size > 1) {
      if (!this.suspendTimer) {
        this.suspendTimer = setInterval(() => {
          this.suspendInactiveTabs();
        }, SUSPEND_CHECK_INTERVAL_MS);
      }
    } else if (this.suspendTimer) {
      clearInterval(this.suspendTimer);
      this.suspendTimer = null;
    }
  }

  private zoom(direction: -1 | 0 | 1): void {
    const tab = this.tabs.get(this.activeTabId);
    if (!tab?.view || tab.view.webContents.isDestroyed()) return;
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

  private bindEvents(tab: ManagedTab, view: WebContentsView): void {
    const { webContents } = view;
    webContents.on("did-start-loading", () => {
      if (tab.view !== view) return;
      tab.state.isLoading = true;
      this.emitChange();
    });
    webContents.on("did-stop-loading", () => {
      if (tab.view !== view) return;
      tab.state.isLoading = false;
      this.syncTab(tab);
    });
    webContents.on("did-navigate", (_event, url) => {
      if (tab.view !== view) return;
      if (isWebUrl(url)) {
        tab.state.url = url;
        this.database?.recordVisit(url, webContents.getTitle() || tab.state.title);
      }
      this.syncTab(tab);
    });
    webContents.on("did-navigate-in-page", (_event, url) => {
      if (tab.view !== view) return;
      if (isWebUrl(url)) {
        tab.state.url = url;
        this.database?.recordVisit(url, webContents.getTitle() || tab.state.title);
      }
      this.syncTab(tab);
    });
    webContents.on("did-start-navigation", (_event, url, isInPlace, isMainFrame) => {
      if (tab.view !== view) return;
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
        if (tab.view !== view) return;
        if (isMainFrame && errorCode !== -3 && isWebUrl(failedUrl)) {
          this.showLoadError(tab, failedUrl, errorDescription);
        }
      },
    );
    webContents.on("render-process-gone", (_event, details) => {
      if (tab.view !== view || details.reason === "clean-exit") return;
      tab.state.isLoading = false;
      tab.state.title = "Tab crashed";
      tab.state.errorMessage = `The page process stopped (${details.reason}). Reload to recover.`;
      this.emitChange();
    });
    webContents.on("page-title-updated", (_event, title) => {
      if (tab.view !== view) return;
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
    if (!tab.view || tab.view.webContents.isDestroyed()) return;
    const history = tab.view.webContents.navigationHistory;
    tab.state.canGoBack = history.canGoBack();
    tab.state.canGoForward = history.canGoForward();
    this.emitChange();
  }

  private showLoadError(tab: ManagedTab, url: string, reason: string): void {
    if (!tab.view || tab.showingLoadErrorFor === url || tab.view.webContents.isDestroyed()) return;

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
