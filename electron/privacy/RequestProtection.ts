import type { Session, WebContents } from "electron";
import { upgradeToHttps } from "../navigation";
import type { BrowserSettings } from "../shared";
import type { ContentBlocker } from "./ContentBlocker";
import { isThirdPartyRequest } from "./site";

export interface RequestProtectionOptions {
  blocker: ContentBlocker;
  getSettings: () => Readonly<BrowserSettings>;
  /** Only website tabs are filtered; the browser's own interface is left alone. */
  isTabContents: (contents: WebContents) => boolean;
  onBlocked: (contents: WebContents) => void;
}

const WEB_FILTER = { urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] };

function topLevelUrlFor(details: {
  url: string;
  resourceType: string;
  frame?: Electron.WebFrameMain | null;
  webContents?: WebContents;
}): string | undefined {
  if (details.resourceType === "mainFrame") return details.url;
  try {
    const top = details.frame?.top?.url;
    if (top) return top;
  } catch {
    // The frame may already be gone.
  }
  return details.webContents && !details.webContents.isDestroyed()
    ? details.webContents.getURL()
    : undefined;
}

function hasHeader(headers: Record<string, unknown>, name: string): string | undefined {
  const lower = name.toLowerCase();
  return Object.keys(headers).find((key) => key.toLowerCase() === lower);
}

/**
 * Installs the network-level protections on a browsing session:
 * ad and tracker blocking, the HTTPS-only upgrade, third-party cookie
 * blocking and the Do Not Track / Global Privacy Control signals.
 *
 * Electron allows one listener per webRequest event, so every protection that
 * inspects requests lives here.
 */
export function installRequestProtection(session: Session, options: RequestProtectionOptions): void {
  const { blocker, getSettings, isTabContents, onBlocked } = options;

  session.webRequest.onBeforeRequest(WEB_FILTER, (details, callback) => {
    const contents = details.webContents;
    if (!contents || !isTabContents(contents)) {
      callback({});
      return;
    }

    if (details.resourceType === "mainFrame" && getSettings().httpsOnly) {
      const upgraded = upgradeToHttps(details.url);
      if (upgraded) {
        callback({ redirectURL: upgraded });
        return;
      }
    }

    const topLevelUrl = topLevelUrlFor(details);
    if (blocker.shouldBlock({ url: details.url, resourceType: details.resourceType, topLevelUrl })) {
      onBlocked(contents);
      callback({ cancel: true });
      return;
    }
    callback({});
  });

  session.webRequest.onBeforeSendHeaders(WEB_FILTER, (details, callback) => {
    const contents = details.webContents;
    if (!contents || !isTabContents(contents)) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }
    const settings = getSettings();
    const requestHeaders = { ...details.requestHeaders };
    if (settings.doNotTrack) {
      requestHeaders.DNT = "1";
      requestHeaders["Sec-GPC"] = "1";
    }
    if (
      settings.cookiePolicy === "block-third-party" &&
      isThirdPartyRequest(details.url, topLevelUrlFor(details))
    ) {
      const cookieHeader = hasHeader(requestHeaders, "cookie");
      if (cookieHeader) delete requestHeaders[cookieHeader];
    }
    callback({ requestHeaders });
  });

  session.webRequest.onHeadersReceived(WEB_FILTER, (details, callback) => {
    const contents = details.webContents;
    const responseHeaders = details.responseHeaders;
    if (
      !responseHeaders ||
      !contents ||
      !isTabContents(contents) ||
      getSettings().cookiePolicy !== "block-third-party" ||
      !isThirdPartyRequest(details.url, topLevelUrlFor(details))
    ) {
      callback({});
      return;
    }
    const filtered = { ...responseHeaders };
    const setCookie = hasHeader(filtered, "set-cookie");
    if (!setCookie) {
      callback({});
      return;
    }
    delete filtered[setCookie];
    callback({ responseHeaders: filtered });
  });
}
