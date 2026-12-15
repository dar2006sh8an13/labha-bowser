import { contextBridge, ipcRenderer } from "electron";
import type {
  BrowserBounds,
  BrowserState,
  DownloadRecord,
  HistoryClearPeriod,
  LabhaBrowserAPI,
  SettingsSnapshot,
} from "./shared";

/**
 * The only bridge between the browser interface and the main process. It
 * exposes named functions, never ipcRenderer itself, and it is loaded only in
 * Labha's own windows; websites run without a preload script.
 */
function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: LabhaBrowserAPI = {
  getState: () => ipcRenderer.invoke("browser:get-state"),
  createTab: (url) => ipcRenderer.invoke("browser:create-tab", url),
  closeTab: (id) => ipcRenderer.invoke("browser:close-tab", id),
  activateTab: (id) => ipcRenderer.invoke("browser:activate-tab", id),
  navigate: (id, input) => ipcRenderer.invoke("browser:navigate", id, input),
  goBack: (id) => ipcRenderer.invoke("browser:go-back", id),
  goForward: (id) => ipcRenderer.invoke("browser:go-forward", id),
  reload: (id) => ipcRenderer.invoke("browser:reload", id),
  stop: (id) => ipcRenderer.invoke("browser:stop", id),
  nextTab: (reverse) => ipcRenderer.invoke("browser:next-tab", reverse),
  setContentBounds: (bounds: BrowserBounds) => ipcRenderer.send("browser:set-content-bounds", bounds),
  onStateChange: (callback) => subscribe<BrowserState>("browser:state-changed", callback),
  onFocusAddress: (callback) => subscribe<void>("browser:focus-address", () => callback()),
  getBookmarks: (query) => ipcRenderer.invoke("bookmarks:list", query),
  addBookmark: (input) => ipcRenderer.invoke("bookmarks:add", input),
  updateBookmark: (id, input) => ipcRenderer.invoke("bookmarks:update", id, input),
  deleteBookmark: (id) => ipcRenderer.invoke("bookmarks:delete", id),
  createBookmarkFolder: (name) => ipcRenderer.invoke("bookmarks:create-folder", name),
  renameBookmarkFolder: (id, name) => ipcRenderer.invoke("bookmarks:rename-folder", id, name),
  deleteBookmarkFolder: (id) => ipcRenderer.invoke("bookmarks:delete-folder", id),
  getHistory: (query) => ipcRenderer.invoke("history:list", query),
  deleteHistoryEntry: (id) => ipcRenderer.invoke("history:delete", id),
  clearHistory: (period: HistoryClearPeriod) => ipcRenderer.invoke("history:clear", period),
  getDownloads: () => ipcRenderer.invoke("downloads:list"),
  pauseDownload: (id) => ipcRenderer.invoke("downloads:pause", id),
  resumeDownload: (id) => ipcRenderer.invoke("downloads:resume", id),
  cancelDownload: (id) => ipcRenderer.invoke("downloads:cancel", id),
  openDownloadedFile: (id) => ipcRenderer.invoke("downloads:open-file", id),
  openDownloadFolder: (id) => ipcRenderer.invoke("downloads:open-folder", id),
  removeDownload: (id) => ipcRenderer.invoke("downloads:remove", id),
  onDownloadsChange: (callback) => subscribe<DownloadRecord[]>("downloads:changed", callback),
  getWindowInfo: () => ipcRenderer.invoke("browser:window-info"),
  openPrivateWindow: () => ipcRenderer.invoke("browser:open-private-window"),
  openSettings: () => ipcRenderer.invoke("browser:open-settings"),
  setContentVisible: (visible) => ipcRenderer.send("browser:set-content-visible", visible),
  onOpenSettings: (callback) => subscribe<void>("browser:open-settings", () => callback()),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  resetSettings: () => ipcRenderer.invoke("settings:reset"),
  chooseDownloadFolder: () => ipcRenderer.invoke("settings:choose-download-folder"),
  addSearchEngine: (input) => ipcRenderer.invoke("settings:add-search-engine", input),
  removeSearchEngine: (id) => ipcRenderer.invoke("settings:remove-search-engine", id),
  onSettingsChange: (callback) => subscribe<SettingsSnapshot>("settings:changed", callback),
  getAddressSuggestions: (input) => ipcRenderer.invoke("browser:suggestions", input),
  getBlockerStatus: () => ipcRenderer.invoke("blocker:status"),
  updateFilterLists: () => ipcRenderer.invoke("blocker:update-lists"),
  setSiteAllowlisted: (site, allowlisted) => ipcRenderer.invoke("blocker:set-allowlisted", site, allowlisted),
  getSiteProtection: (tabId) => ipcRenderer.invoke("privacy:site-info", tabId),
  getSitePermissions: () => ipcRenderer.invoke("permissions:list"),
  setSitePermission: (origin, permission, decision) =>
    ipcRenderer.invoke("permissions:set", origin, permission, decision),
  getCookieSites: () => ipcRenderer.invoke("cookies:sites"),
  deleteCookiesForSite: (domain) => ipcRenderer.invoke("cookies:delete-site", domain),
  clearBrowsingData: (options) => ipcRenderer.invoke("privacy:clear-data", options),
  getDefaultBrowserStatus: () => ipcRenderer.invoke("settings:default-browser-status"),
  setAsDefaultBrowser: () => ipcRenderer.invoke("settings:set-default-browser"),
};

contextBridge.exposeInMainWorld("labha", api);
