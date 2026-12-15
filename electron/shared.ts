export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  isLoading: boolean;
  isSuspended?: boolean;
  errorMessage?: string;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Requests blocked by the ad and tracker blocker since the last page load. */
  blockedCount: number;
}

export interface BrowserState {
  tabs: BrowserTab[];
  activeTabId: string;
}

export interface BrowserBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BookmarkFolder {
  id: string;
  name: string;
  createdAt: number;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  folderId: string | null;
  createdAt: number;
}

export interface BookmarksData {
  folders: BookmarkFolder[];
  bookmarks: BookmarkItem[];
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: number;
}

export type HistoryClearPeriod = "hour" | "day" | "week" | "all";

export type DownloadStatus =
  | "in_progress"
  | "completed"
  | "paused"
  | "cancelled"
  | "failed";

export interface DownloadRecord {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  totalBytes: number;
  receivedBytes: number;
  status: DownloadStatus;
  canPause: boolean;
  canResume: boolean;
  errorMessage?: string;
  createdAt: number;
}

export type ThemePreference = "system" | "light" | "dark";
export type StartupBehavior = "homepage" | "restore";
export type CookiePolicy = "allow-all" | "block-third-party";
export type PermissionDefault = "ask" | "block";
export type ManagedPermission = "camera" | "microphone" | "location" | "notifications";
export type FontSizePreference = "small" | "medium" | "large" | "very-large";

export interface SearchEngine {
  id: string;
  name: string;
  /** URL template containing the {searchTerms} placeholder. */
  searchUrl: string;
  /** Optional OpenSearch-style JSON suggestion URL template. */
  suggestUrl?: string;
  builtIn: boolean;
}

export interface BrowserSettings {
  theme: ThemePreference;
  homepage: string;
  startup: StartupBehavior;
  /** Absolute download folder, or "" for the system Downloads folder. */
  downloadDirectory: string;
  cookiePolicy: CookiePolicy;
  doNotTrack: boolean;
  httpsOnly: boolean;
  adBlockEnabled: boolean;
  /** Sites (registrable domains) where ad and tracker blocking is turned off. */
  adBlockAllowlist: string[];
  enabledFilterLists: string[];
  permissions: Record<ManagedPermission, PermissionDefault>;
  fontSize: FontSizePreference;
  /** Default page zoom in percent. */
  defaultZoom: number;
  searchEngineId: string;
  customSearchEngines: SearchEngine[];
  searchSuggestions: boolean;
}

export type SettingsPatch = Partial<
  Pick<
    BrowserSettings,
    | "theme"
    | "homepage"
    | "startup"
    | "downloadDirectory"
    | "cookiePolicy"
    | "doNotTrack"
    | "httpsOnly"
    | "adBlockEnabled"
    | "enabledFilterLists"
    | "fontSize"
    | "defaultZoom"
    | "searchEngineId"
    | "searchSuggestions"
  >
> & { permissions?: Partial<Record<ManagedPermission, PermissionDefault>> };

export interface SettingsSnapshot {
  settings: BrowserSettings;
  searchEngines: SearchEngine[];
  /** The folder downloads are saved to after defaults are applied. */
  effectiveDownloadDirectory: string;
}

export interface FilterListInfo {
  id: string;
  name: string;
  description: string;
  url: string;
  enabled: boolean;
  ruleCount: number;
  updatedAt: number | null;
  lastError?: string;
}

export interface BlockerStatus {
  enabled: boolean;
  totalBlocked: number;
  builtInRuleCount: number;
  activeRuleCount: number;
  lists: FilterListInfo[];
  allowlist: string[];
}

export interface SiteProtectionInfo {
  site: string;
  origin: string;
  isSecure: boolean;
  blockerEnabled: boolean;
  allowlisted: boolean;
  blockedCount: number;
  cookieCount: number;
  permissions: SitePermission[];
}

export interface SitePermission {
  origin: string;
  permission: ManagedPermission;
  decision: "allow" | "block";
  updatedAt: number;
}

export interface CookieSiteSummary {
  domain: string;
  count: number;
}

export interface ClearBrowsingDataOptions {
  period: HistoryClearPeriod;
  history: boolean;
  downloads: boolean;
  cookies: boolean;
  cache: boolean;
}

export interface AddressSuggestion {
  kind: "search" | "url" | "history" | "bookmark" | "suggestion";
  text: string;
  url?: string;
  title?: string;
}

export interface WindowInfo {
  isPrivate: boolean;
  appVersion: string;
  electronVersion: string;
  chromiumVersion: string;
}

export interface LabhaBrowserAPI {
  getState: () => Promise<BrowserState>;
  createTab: (url?: string) => Promise<void>;
  closeTab: (id: string) => Promise<void>;
  activateTab: (id: string) => Promise<void>;
  navigate: (id: string, input: string) => Promise<void>;
  goBack: (id: string) => Promise<void>;
  goForward: (id: string) => Promise<void>;
  reload: (id: string) => Promise<void>;
  stop: (id: string) => Promise<void>;
  nextTab: (reverse?: boolean) => Promise<void>;
  setContentBounds: (bounds: BrowserBounds) => void;
  onStateChange: (callback: (state: BrowserState) => void) => () => void;
  onFocusAddress: (callback: () => void) => () => void;
  getBookmarks: (query?: string) => Promise<BookmarksData>;
  addBookmark: (input: {
    title: string;
    url: string;
    folderId?: string | null;
  }) => Promise<BookmarkItem>;
  updateBookmark: (
    id: string,
    input: { title: string; url: string; folderId?: string | null },
  ) => Promise<BookmarkItem>;
  deleteBookmark: (id: string) => Promise<void>;
  createBookmarkFolder: (name: string) => Promise<BookmarkFolder>;
  renameBookmarkFolder: (id: string, name: string) => Promise<BookmarkFolder>;
  deleteBookmarkFolder: (id: string) => Promise<void>;
  getHistory: (query?: string) => Promise<HistoryEntry[]>;
  deleteHistoryEntry: (id: string) => Promise<void>;
  clearHistory: (period: HistoryClearPeriod) => Promise<void>;
  getDownloads: () => Promise<DownloadRecord[]>;
  pauseDownload: (id: string) => Promise<void>;
  resumeDownload: (id: string) => Promise<void>;
  cancelDownload: (id: string) => Promise<void>;
  openDownloadedFile: (id: string) => Promise<string>;
  openDownloadFolder: (id: string) => Promise<void>;
  removeDownload: (id: string) => Promise<void>;
  onDownloadsChange: (callback: (downloads: DownloadRecord[]) => void) => () => void;
  getWindowInfo: () => Promise<WindowInfo>;
  openPrivateWindow: () => Promise<void>;
  /** Opens Settings in the normal window (used by private windows). */
  openSettings: () => Promise<void>;
  setContentVisible: (visible: boolean) => void;
  onOpenSettings: (callback: () => void) => () => void;
  getSettings: () => Promise<SettingsSnapshot>;
  updateSettings: (patch: SettingsPatch) => Promise<SettingsSnapshot>;
  resetSettings: () => Promise<SettingsSnapshot>;
  chooseDownloadFolder: () => Promise<SettingsSnapshot>;
  addSearchEngine: (input: {
    name: string;
    searchUrl: string;
    suggestUrl?: string;
  }) => Promise<SettingsSnapshot>;
  removeSearchEngine: (id: string) => Promise<SettingsSnapshot>;
  onSettingsChange: (callback: (snapshot: SettingsSnapshot) => void) => () => void;
  getAddressSuggestions: (input: string) => Promise<AddressSuggestion[]>;
  getBlockerStatus: () => Promise<BlockerStatus>;
  updateFilterLists: () => Promise<BlockerStatus>;
  setSiteAllowlisted: (site: string, allowlisted: boolean) => Promise<BlockerStatus>;
  getSiteProtection: (tabId: string) => Promise<SiteProtectionInfo | null>;
  getSitePermissions: () => Promise<SitePermission[]>;
  setSitePermission: (
    origin: string,
    permission: ManagedPermission,
    decision: "allow" | "block" | "default",
  ) => Promise<void>;
  getCookieSites: () => Promise<CookieSiteSummary[]>;
  deleteCookiesForSite: (domain: string) => Promise<void>;
  clearBrowsingData: (options: ClearBrowsingDataOptions) => Promise<void>;
  getDefaultBrowserStatus: () => Promise<boolean>;
  setAsDefaultBrowser: () => Promise<boolean>;
}

declare global {
  interface Window {
    labha: LabhaBrowserAPI;
  }
}
