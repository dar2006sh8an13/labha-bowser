import { ipcMain, type IpcMainInvokeEvent } from "electron";
import type { BrowserApp, WindowContext } from "../app/BrowserApp";
import {
  expectBookmarkInput,
  expectBoolean,
  expectBounds,
  expectClearDataOptions,
  expectId,
  expectOneOf,
  expectOptionalBoolean,
  expectOptionalString,
  expectOrigin,
  expectSearchEngineInput,
  expectSettingsPatch,
  expectString,
  HISTORY_PERIODS,
  PERMISSION_NAMES,
} from "./validate";

type Handler = (context: WindowContext, args: unknown[]) => unknown;

const registeredChannels: string[] = [];
const registeredListeners: string[] = [];

/**
 * Registers every IPC channel once for the whole app. Each request is checked
 * twice: the sender must be the top frame of a Labha window showing the
 * browser interface (BrowserApp.resolveSender), and every argument is
 * validated before it reaches the main process.
 */
export function registerBrowserIpc(browser: BrowserApp): void {
  const handle = (channel: string, handler: Handler) => {
    registeredChannels.push(channel);
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      const context = browser.resolveSender(event);
      return handler(context, args);
    });
  };

  // Tabs and navigation
  handle("browser:get-state", (ctx) => ctx.tabs.getState());
  handle("browser:create-tab", (ctx, [url]) => ctx.tabs.createTab(expectOptionalString(url, "url", 2048)));
  handle("browser:close-tab", (ctx, [id]) => ctx.tabs.closeTab(expectId(id)));
  handle("browser:activate-tab", (ctx, [id]) => ctx.tabs.activateTab(expectId(id)));
  handle("browser:navigate", (ctx, [id, input]) => ctx.tabs.navigate(expectId(id), expectString(input, "address", 2048)));
  handle("browser:go-back", (ctx, [id]) => ctx.tabs.goBack(expectId(id)));
  handle("browser:go-forward", (ctx, [id]) => ctx.tabs.goForward(expectId(id)));
  handle("browser:reload", (ctx, [id]) => ctx.tabs.reload(expectId(id)));
  handle("browser:stop", (ctx, [id]) => ctx.tabs.stop(expectId(id)));
  handle("browser:next-tab", (ctx, [reverse]) => ctx.tabs.nextTab(expectOptionalBoolean(reverse, "reverse")));
  handle("browser:window-info", (ctx) => browser.getWindowInfo(ctx));
  handle("browser:open-private-window", () => {
    browser.openPrivateWindow();
  });
  handle("browser:open-settings", () => {
    browser.openSettings();
  });
  handle("browser:suggestions", (ctx, [input]) => browser.getAddressSuggestions(ctx, expectString(input, "address", 500)));

  const listen = (channel: string, listener: (context: WindowContext, args: unknown[]) => void) => {
    registeredListeners.push(channel);
    ipcMain.on(channel, (event, ...args: unknown[]) => {
      try {
        listener(browser.resolveSender(event), args);
      } catch (error) {
        console.warn(`Ignored invalid ${channel} message:`, error instanceof Error ? error.message : error);
      }
    });
  };
  listen("browser:set-content-bounds", (ctx, [bounds]) => ctx.tabs.setContentBounds(expectBounds(bounds)));
  listen("browser:set-content-visible", (ctx, [visible]) => ctx.tabs.setContentVisible(expectBoolean(visible, "visible")));

  // Bookmarks and history (history is shared read-only with private windows)
  handle("bookmarks:list", (_ctx, [query]) => browser.database.getBookmarks(expectOptionalString(query, "query", 500)));
  handle("bookmarks:add", (_ctx, [input]) => browser.database.addBookmark(expectBookmarkInput(input)));
  handle("bookmarks:update", (_ctx, [id, input]) => browser.database.updateBookmark(expectId(id), expectBookmarkInput(input)));
  handle("bookmarks:delete", (_ctx, [id]) => browser.database.deleteBookmark(expectId(id)));
  handle("bookmarks:create-folder", (_ctx, [name]) => browser.database.createBookmarkFolder(expectString(name, "name", 200)));
  handle("bookmarks:rename-folder", (_ctx, [id, name]) =>
    browser.database.renameBookmarkFolder(expectId(id), expectString(name, "name", 200)),
  );
  handle("bookmarks:delete-folder", (_ctx, [id]) => browser.database.deleteBookmarkFolder(expectId(id)));
  handle("history:list", (ctx, [query]) =>
    ctx.profile.isPrivate ? [] : browser.database.getHistory(expectOptionalString(query, "query", 500)),
  );
  handle("history:delete", (ctx, [id]) => {
    requireNormalWindow(ctx);
    return browser.database.deleteHistoryEntry(expectId(id));
  });
  handle("history:clear", (ctx, [period]) => {
    requireNormalWindow(ctx);
    return browser.database.clearHistory(expectOneOf(period, HISTORY_PERIODS, "period"));
  });

  // Downloads, routed to the window's own profile (normal or private)
  handle("downloads:list", (ctx) => ctx.profile.downloads.getDownloads());
  handle("downloads:pause", (ctx, [id]) => ctx.profile.downloads.pause(expectId(id)));
  handle("downloads:resume", (ctx, [id]) => ctx.profile.downloads.resume(expectId(id)));
  handle("downloads:cancel", (ctx, [id]) => ctx.profile.downloads.cancel(expectId(id)));
  handle("downloads:open-file", (ctx, [id]) => ctx.profile.downloads.openFile(expectId(id)));
  handle("downloads:open-folder", (ctx, [id]) => ctx.profile.downloads.openFolder(expectId(id)));
  handle("downloads:remove", (ctx, [id]) => ctx.profile.downloads.remove(expectId(id)));

  // Settings
  handle("settings:get", () => browser.getSettingsSnapshot());
  handle("settings:update", (_ctx, [patch]) => {
    const validated = expectSettingsPatch(patch);
    if ("downloadDirectory" in validated && validated.downloadDirectory !== "") {
      throw new Error("Use the Choose folder button to change the download folder.");
    }
    browser.settings.update(validated);
    return browser.getSettingsSnapshot();
  });
  handle("settings:reset", () => {
    browser.settings.reset();
    return browser.getSettingsSnapshot();
  });
  handle("settings:choose-download-folder", (ctx) => browser.chooseDownloadFolder(ctx));
  handle("settings:add-search-engine", (_ctx, [input]) => {
    browser.settings.addSearchEngine(expectSearchEngineInput(input));
    return browser.getSettingsSnapshot();
  });
  handle("settings:remove-search-engine", (_ctx, [id]) => {
    browser.settings.removeSearchEngine(expectId(id));
    return browser.getSettingsSnapshot();
  });
  handle("settings:default-browser-status", () => browser.isDefaultBrowser());
  handle("settings:set-default-browser", () => browser.setAsDefaultBrowser());

  // Privacy and protection
  handle("blocker:status", () => browser.getBlockerStatus());
  handle("blocker:update-lists", () => browser.updateFilterLists());
  handle("blocker:set-allowlisted", (_ctx, [site, allowlisted]) => {
    browser.settings.setSiteAllowlisted(expectString(site, "site", 300), expectBoolean(allowlisted, "allowlisted"));
    return browser.getBlockerStatus();
  });
  handle("privacy:site-info", (ctx, [tabId]) => browser.getSiteProtection(ctx, expectId(tabId, "tabId")));
  handle("permissions:list", () => browser.permissions.getSitePermissions());
  handle("permissions:set", (ctx, [origin, permission, decision]) =>
    browser.setSitePermission(
      ctx,
      expectOrigin(origin),
      expectOneOf(permission, PERMISSION_NAMES, "permission"),
      expectOneOf(decision, ["allow", "block", "default"] as const, "decision"),
    ),
  );
  handle("cookies:sites", (ctx) => browser.getCookieSites(ctx));
  handle("cookies:delete-site", (ctx, [site]) => browser.deleteCookiesForSite(ctx, expectString(site, "site", 300)));
  handle("privacy:clear-data", (ctx, [options]) => {
    requireNormalWindow(ctx);
    return browser.clearBrowsingData(expectClearDataOptions(options));
  });
}

/** Private windows must not read or change the normal profile's browsing data. */
function requireNormalWindow(context: WindowContext): void {
  if (context.profile.isPrivate) {
    throw new Error("This action is not available in a private window.");
  }
}

export function unregisterBrowserIpc(): void {
  for (const channel of registeredChannels.splice(0)) ipcMain.removeHandler(channel);
  for (const channel of registeredListeners.splice(0)) ipcMain.removeAllListeners(channel);
}
