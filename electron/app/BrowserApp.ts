import fs from "node:fs";
import path from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  session as electronSession,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type Session,
  type WebContents,
} from "electron";
import { BrowserTabs } from "../browser/BrowserTabs";
import { DownloadManager } from "../downloads/DownloadManager";
import { isAddressInput, isWebUrl, resolveNavigationInput } from "../navigation";
import { ContentBlocker } from "../privacy/ContentBlocker";
import { FilterListManager } from "../privacy/FilterListManager";
import { installRequestProtection } from "../privacy/RequestProtection";
import { getSite } from "../privacy/site";
import {
  buildSearchUrl,
  findSearchEngine,
  getAllSearchEngines,
  parseSuggestionResponse,
} from "../search/searchEngines";
import { PermissionManager } from "../security/PermissionManager";
import { isTrustedAppUrl } from "../security/validate";
import { SettingsStore } from "../settings/SettingsStore";
import type {
  AddressSuggestion,
  BlockerStatus,
  ClearBrowsingDataOptions,
  CookieSiteSummary,
  ManagedPermission,
  SettingsSnapshot,
  SiteProtectionInfo,
  WindowInfo,
} from "../shared";
import {
  BrowserDatabase,
  MemoryDownloadStore,
  type DownloadStore,
} from "../storage/BrowserDatabase";

export interface BrowserAppPaths {
  userData: string;
  preload: string;
  appIndex: string;
  devServerUrl?: string;
}

interface BrowsingProfile {
  session: Session;
  isPrivate: boolean;
  store: DownloadStore;
  downloads: DownloadManager;
  windows: Set<WindowContext>;
}

export interface WindowContext {
  window: BrowserWindow;
  tabs: BrowserTabs;
  profile: BrowsingProfile;
}

const BLOCKED_STAT_KEY = "blockedRequests";
const SUGGESTION_TIMEOUT_MS = 2500;

/**
 * Owns the browser's windows and the services they share. The normal profile
 * uses Electron's persistent default session; private windows share one
 * in-memory session that is wiped and replaced once the last private window
 * closes, so nothing from a private session reaches the normal profile or the
 * next private session.
 */
export class BrowserApp {
  readonly database: BrowserDatabase;
  readonly settings: SettingsStore;
  readonly blocker: ContentBlocker;
  readonly filterLists: FilterListManager;
  readonly permissions: PermissionManager;
  private readonly contexts = new Map<number, WindowContext>();
  private readonly normalProfile: BrowsingProfile;
  private privateProfile: BrowsingProfile | null = null;
  private privateGeneration = 0;
  private pendingBlocked = 0;
  private statsTimer: NodeJS.Timeout | null = null;
  private readonly sessionFile: string;

  constructor(private readonly paths: BrowserAppPaths) {
    this.database = new BrowserDatabase(path.join(paths.userData, "labha-browser.sqlite"));
    this.settings = new SettingsStore(path.join(paths.userData, "settings.json"));
    this.sessionFile = path.join(paths.userData, "last-session.json");
    this.blocker = new ContentBlocker(() => {
      const settings = this.settings.peek();
      return { enabled: settings.adBlockEnabled, allowlist: settings.adBlockAllowlist };
    });
    this.filterLists = new FilterListManager(
      path.join(paths.userData, "filter-lists"),
      this.blocker,
      () => this.settings.peek().enabledFilterLists,
    );
    this.permissions = new PermissionManager(
      this.database,
      () => this.settings.peek(),
      (contents) => this.isTabContents(contents),
      (contents) => this.findWindowForContents(contents),
    );

    nativeTheme.themeSource = this.settings.peek().theme;
    this.settings.onChange((settings, previous) => {
      nativeTheme.themeSource = settings.theme;
      if (settings.enabledFilterLists.join() !== previous.enabledFilterLists.join()) {
        this.filterLists.applyRules();
      }
      if (settings.startup !== "restore") this.forgetSession();
      const snapshot = this.getSettingsSnapshot();
      for (const context of this.contexts.values()) {
        this.send(context, "settings:changed", snapshot);
      }
    });

    this.normalProfile = this.createProfile(electronSession.defaultSession, false);
  }

  // ----- Windows -----------------------------------------------------------

  /** Opens the normal browser window, or focuses it and opens any given URLs as tabs. */
  openNormalWindow(urls: string[] = []): WindowContext {
    const existing = [...this.normalProfile.windows][0];
    if (existing) {
      if (existing.window.isMinimized()) existing.window.restore();
      existing.window.focus();
      for (const url of urls) existing.tabs.createTab(url);
      return existing;
    }
    const startUrls = urls.length ? urls : this.getStartupUrls();
    return this.createWindow(this.normalProfile, startUrls);
  }

  openPrivateWindow(): WindowContext {
    if (!this.privateProfile) {
      this.privateGeneration += 1;
      const privateSession = electronSession.fromPartition(`labha-private-${this.privateGeneration}`, {
        cache: true,
      });
      this.privateProfile = this.createProfile(privateSession, true);
    }
    return this.createWindow(this.privateProfile, []);
  }

  /** Settings always open in a normal window, never in a private one. */
  openSettings(): void {
    const context = this.openNormalWindow();
    if (context.window.webContents.isLoading()) {
      context.window.webContents.once("did-finish-load", () => this.send(context, "browser:open-settings"));
    } else {
      this.send(context, "browser:open-settings");
    }
  }

  hasWindows(): boolean {
    return this.contexts.size > 0;
  }

  /**
   * Finds the window an IPC message came from. Messages are accepted only from
   * the top frame of a Labha window showing the browser's own interface.
   */
  resolveSender(event: IpcMainInvokeEvent | IpcMainEvent): WindowContext {
    const context = this.contexts.get(event.sender.id);
    const frame = event.senderFrame;
    if (
      !context ||
      !frame ||
      frame.parent !== null ||
      !isTrustedAppUrl(frame.url, { devServerUrl: this.paths.devServerUrl, appIndexPath: this.paths.appIndex })
    ) {
      throw new Error("Request rejected: it did not come from the Labha Browser interface.");
    }
    return context;
  }

  isTabContents(contents: WebContents): boolean {
    for (const context of this.contexts.values()) {
      if (context.tabs.hasWebContents(contents)) return true;
    }
    return false;
  }

  getWindowInfo(context: WindowContext): WindowInfo {
    return {
      isPrivate: context.profile.isPrivate,
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? "",
      chromiumVersion: process.versions.chrome ?? "",
    };
  }

  // ----- Settings ----------------------------------------------------------

  getSettingsSnapshot(): SettingsSnapshot {
    const settings = this.settings.get();
    return {
      settings,
      searchEngines: getAllSearchEngines(settings.customSearchEngines),
      effectiveDownloadDirectory: DownloadManager.resolveDirectory(settings.downloadDirectory),
    };
  }

  async chooseDownloadFolder(context: WindowContext): Promise<SettingsSnapshot> {
    const result = await dialog.showOpenDialog(context.window, {
      title: "Choose download folder",
      defaultPath: DownloadManager.resolveDirectory(this.settings.peek().downloadDirectory),
      properties: ["openDirectory", "createDirectory"],
    });
    const folder = result.filePaths[0];
    if (!result.canceled && folder) this.settings.setDownloadDirectory(folder);
    return this.getSettingsSnapshot();
  }

  // ----- Address bar -------------------------------------------------------

  async getAddressSuggestions(context: WindowContext, input: string): Promise<AddressSuggestion[]> {
    const text = input.trim();
    if (!text || text.length > 500) return [];
    const settings = this.settings.peek();
    const engine = findSearchEngine(settings.searchEngineId, settings.customSearchEngines);
    const isAddress = isAddressInput(text);
    const suggestions: AddressSuggestion[] = [];
    const seenUrls = new Set<string>();

    if (isAddress) {
      try {
        const url = resolveNavigationInput(text);
        suggestions.push({ kind: "url", text, url });
        seenUrls.add(url);
      } catch {
        // Invalid input is reported when the user presses Enter.
      }
    } else {
      suggestions.push({ kind: "search", text, title: `Search ${engine.name}` });
    }

    for (const entry of this.database.getBookmarks(text).bookmarks.slice(0, 2)) {
      if (seenUrls.has(entry.url)) continue;
      seenUrls.add(entry.url);
      suggestions.push({ kind: "bookmark", text: entry.title, url: entry.url, title: entry.title });
    }
    // Private windows never see normal browsing history, matching history:list.
    const history = context.profile.isPrivate ? [] : this.database.getHistory(text, 6);
    for (const entry of history) {
      if (seenUrls.has(entry.url) || suggestions.length >= 5) continue;
      seenUrls.add(entry.url);
      suggestions.push({ kind: "history", text: entry.title, url: entry.url, title: entry.title });
    }

    // Remote suggestions are opt-in, never sent from private windows, never
    // sent for addresses with an explicit scheme, and only ever go to the
    // search engine the user selected.
    const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(text);
    if (settings.searchSuggestions && !context.profile.isPrivate && engine.suggestUrl && !hasScheme) {
      for (const phrase of await this.fetchRemoteSuggestions(engine.suggestUrl, text)) {
        suggestions.push({ kind: "suggestion", text: phrase });
      }
    }
    return suggestions.slice(0, 10);
  }

  private async fetchRemoteSuggestions(template: string, query: string): Promise<string[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SUGGESTION_TIMEOUT_MS);
    try {
      // A separate in-memory session keeps cookies from being sent with suggestion requests.
      const suggestSession = electronSession.fromPartition("labha-suggestions", { cache: false });
      const response = await suggestSession.fetch(buildSearchUrl(template, query), {
        signal: controller.signal,
        credentials: "omit",
        headers: { Accept: "application/json, application/x-suggestions+json" },
      });
      if (!response.ok) return [];
      const text = await response.text();
      if (text.length > 100_000) return [];
      return parseSuggestionResponse(JSON.parse(text), query);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  // ----- Ad and tracker blocking ---------------------------------------------

  getBlockerStatus(): BlockerStatus {
    const settings = this.settings.peek();
    return {
      enabled: settings.adBlockEnabled,
      totalBlocked: this.database.getStat(BLOCKED_STAT_KEY) + this.pendingBlocked,
      builtInRuleCount: this.filterLists.builtInRuleCount,
      activeRuleCount: this.blocker.ruleCount,
      lists: this.filterLists.getLists(),
      allowlist: [...settings.adBlockAllowlist],
    };
  }

  async updateFilterLists(): Promise<BlockerStatus> {
    await this.filterLists.updateEnabledLists();
    return this.getBlockerStatus();
  }

  // ----- Site information, cookies and permissions -----------------------------

  async getSiteProtection(context: WindowContext, tabId: string): Promise<SiteProtectionInfo | null> {
    const tab = context.tabs.getTabInfo(tabId);
    if (!tab || !isWebUrl(tab.state.url)) return null;
    const url = new URL(tab.state.url);
    const site = getSite(url.hostname);
    const cookies = await context.profile.session.cookies.get({});
    const settings = this.settings.peek();
    return {
      site,
      origin: url.origin,
      isSecure: url.protocol === "https:" && !tab.state.errorMessage,
      blockerEnabled: settings.adBlockEnabled,
      allowlisted: settings.adBlockAllowlist.includes(site),
      blockedCount: tab.state.blockedCount,
      cookieCount: cookies.filter((cookie) => cookie.domain && getSite(cookie.domain.replace(/^\./, "")) === site).length,
      permissions: this.permissions.getSitePermissionsFor(context.profile.session, url.origin),
    };
  }

  setSitePermission(
    context: WindowContext,
    origin: string,
    permission: ManagedPermission,
    decision: "allow" | "block" | "default",
  ): void {
    this.permissions.setSitePermission(context.profile.session, origin, permission, decision);
  }

  async getCookieSites(context: WindowContext): Promise<CookieSiteSummary[]> {
    const counts = new Map<string, number>();
    for (const cookie of await context.profile.session.cookies.get({})) {
      if (!cookie.domain) continue;
      const site = getSite(cookie.domain.replace(/^\./, ""));
      counts.set(site, (counts.get(site) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => a.domain.localeCompare(b.domain));
  }

  async deleteCookiesForSite(context: WindowContext, site: string): Promise<void> {
    const cookies = context.profile.session.cookies;
    const matching = (await cookies.get({})).filter(
      (cookie) => cookie.domain && getSite(cookie.domain.replace(/^\./, "")) === site,
    );
    await Promise.all(
      matching.map((cookie) => {
        const host = (cookie.domain ?? "").replace(/^\./, "");
        const url = `${cookie.secure ? "https" : "http"}://${host}${cookie.path ?? "/"}`;
        return cookies.remove(url, cookie.name).catch(() => undefined);
      }),
    );
  }

  /** Clears data from the normal profile. Private data is cleared when private windows close. */
  async clearBrowsingData(options: ClearBrowsingDataOptions): Promise<void> {
    const profile = this.normalProfile;
    if (options.history) this.database.clearHistory(options.period);
    if (options.downloads) profile.downloads.clearFinished(options.period);
    if (options.cookies) {
      await profile.session.clearStorageData({
        storages: ["cookies", "filesystem", "indexdb", "localstorage", "shadercache", "serviceworkers", "cachestorage"],
      });
    }
    if (options.cache) await profile.session.clearCache();
  }

  // ----- Default browser -------------------------------------------------------

  isDefaultBrowser(): boolean {
    return this.protocolArgs((...args) => app.isDefaultProtocolClient(...args));
  }

  setAsDefaultBrowser(): boolean {
    this.protocolArgs((...args) => app.setAsDefaultProtocolClient(...args));
    return this.isDefaultBrowser();
  }

  private protocolArgs(
    call: (protocol: string, executable?: string, args?: string[]) => boolean,
  ): boolean {
    return ["http", "https"].every((protocol) =>
      process.defaultApp && process.argv[1]
        ? call(protocol, process.execPath, [path.resolve(process.argv[1])])
        : call(protocol),
    );
  }

  // ----- Lifecycle -------------------------------------------------------------

  shutdown(): void {
    if (this.statsTimer) {
      clearTimeout(this.statsTimer);
      this.statsTimer = null;
    }
    this.flushStats();
    this.normalProfile.downloads.destroy();
    if (this.privateProfile) {
      this.privateProfile.downloads.destroy();
      if (this.privateProfile.store instanceof MemoryDownloadStore) this.privateProfile.store.clear();
    }
    this.database.close();
  }

  // ----- Internals ---------------------------------------------------------------

  private createProfile(session: Session, isPrivate: boolean): BrowsingProfile {
    const store: DownloadStore = isPrivate ? new MemoryDownloadStore() : this.database;
    const profile: BrowsingProfile = {
      session,
      isPrivate,
      store,
      windows: new Set(),
      downloads: undefined as unknown as DownloadManager,
    };
    profile.downloads = new DownloadManager(
      session,
      store,
      () => this.settings.peek().downloadDirectory,
      (records) => {
        for (const context of profile.windows) this.send(context, "downloads:changed", records);
      },
    );
    this.permissions.attach(session, isPrivate);
    installRequestProtection(session, {
      blocker: this.blocker,
      getSettings: () => this.settings.peek(),
      isTabContents: (contents) => this.isTabContents(contents),
      onBlocked: (contents) => this.recordBlocked(contents, isPrivate),
    });
    return profile;
  }

  private createWindow(profile: BrowsingProfile, urls: string[]): WindowContext {
    const window = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 720,
      minHeight: 480,
      backgroundColor: profile.isPrivate ? "#17131f" : nativeTheme.shouldUseDarkColors ? "#101311" : "#f4f6f2",
      title: profile.isPrivate ? "Labha Browser — Private" : "Labha Browser",
      autoHideMenuBar: true,
      webPreferences: {
        preload: this.paths.preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        navigateOnDragDrop: false,
        spellcheck: false,
      },
    });

    // The browser interface never navigates away or opens windows of its own.
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.webContents.on("will-redirect", (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("render-process-gone", (_event, details) => {
      if (details.reason !== "clean-exit" && !window.isDestroyed()) {
        console.error(`Browser UI renderer stopped (${details.reason}); reloading.`);
        window.webContents.reload();
      }
    });

    const contentsId = window.webContents.id;
    const context: WindowContext = {
      window,
      profile,
      tabs: new BrowserTabs({
        window,
        session: profile.session,
        isPrivate: profile.isPrivate,
        onChange: (state) => this.send(context, "browser:state-changed", state),
        getSettings: () => this.settings.peek(),
        history: profile.isPrivate ? undefined : this.database,
        onOpenPrivateWindow: () => this.openPrivateWindow(),
        onOpenSettings: () => {
          if (profile.isPrivate) this.openSettings();
          else this.send(context, "browser:open-settings");
        },
      }),
    };
    this.contexts.set(contentsId, context);
    profile.windows.add(context);

    window.on("close", () => {
      if (!profile.isPrivate) this.rememberSession(context.tabs.getTabUrls());
    });
    window.on("closed", () => {
      context.tabs.destroy();
      this.contexts.delete(contentsId);
      profile.windows.delete(context);
      if (profile.isPrivate && profile.windows.size === 0) void this.endPrivateSession(profile);
    });

    if (this.paths.devServerUrl) {
      void window.loadURL(this.paths.devServerUrl);
    } else {
      void window.loadFile(this.paths.appIndex);
    }
    window.webContents.once("did-finish-load", () => {
      if (urls.length === 0) {
        context.tabs.createTab();
        return;
      }
      urls.forEach((url, index) => {
        context.tabs.createTab(url, {
          activate: index === 0,
          suspend: index > 0,
        });
      });
    });
    return context;
  }

  /** Wipes everything the private session stored and retires it. */
  private async endPrivateSession(profile: BrowsingProfile): Promise<void> {
    if (this.privateProfile === profile) this.privateProfile = null;
    profile.downloads.destroy();
    if (profile.store instanceof MemoryDownloadStore) profile.store.clear();
    try {
      await profile.session.clearStorageData();
      await profile.session.clearCache();
      await profile.session.clearAuthCache();
      await profile.session.clearHostResolverCache();
    } catch (error) {
      console.error("Could not clear private browsing data", error);
    }
  }

  private recordBlocked(contents: WebContents, isPrivate: boolean): void {
    // Private browsing leaves no trace, including in the blocking statistics.
    if (!isPrivate) {
      this.pendingBlocked += 1;
      this.scheduleStatsFlush();
    }
    for (const context of this.contexts.values()) {
      if (context.tabs.hasWebContents(contents)) {
        context.tabs.recordBlockedRequest(contents);
        return;
      }
    }
  }

  private scheduleStatsFlush(): void {
    if (this.statsTimer) return;
    this.statsTimer = setTimeout(() => {
      this.statsTimer = null;
      this.flushStats();
    }, 5000);
  }

  private flushStats(): void {
    if (this.pendingBlocked === 0) return;
    try {
      this.database.incrementStat(BLOCKED_STAT_KEY, this.pendingBlocked);
      this.pendingBlocked = 0;
    } catch (error) {
      console.error("Could not save blocking statistics", error);
    }
  }

  private findWindowForContents(contents: WebContents): BrowserWindow | null {
    for (const context of this.contexts.values()) {
      if (context.tabs.hasWebContents(contents)) return context.window;
    }
    return null;
  }

  private getStartupUrls(): string[] {
    if (this.settings.peek().startup !== "restore") return [];
    try {
      const raw = JSON.parse(fs.readFileSync(this.sessionFile, "utf8")) as { urls?: unknown };
      return Array.isArray(raw.urls)
        ? raw.urls.filter((url): url is string => typeof url === "string" && isWebUrl(url)).slice(0, 50)
        : [];
    } catch {
      return [];
    }
  }

  private rememberSession(urls: string[]): void {
    if (this.settings.peek().startup !== "restore") return;
    try {
      fs.writeFileSync(`${this.sessionFile}.tmp`, JSON.stringify({ urls }), "utf8");
      fs.renameSync(`${this.sessionFile}.tmp`, this.sessionFile);
    } catch (error) {
      console.error("Could not save the browsing session", error);
    }
  }

  private forgetSession(): void {
    fs.rmSync(this.sessionFile, { force: true });
  }

  private send(context: WindowContext, channel: string, payload?: unknown): void {
    if (!context.window.isDestroyed() && !context.window.webContents.isDestroyed()) {
      context.window.webContents.send(channel, payload);
    }
  }
}
