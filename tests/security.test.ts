import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../electron/settings/settings";
import { BrowserDatabase } from "../electron/storage/BrowserDatabase";

const { capturedWebPreferences, mockDialog } = vi.hoisted(() => ({
  mockDialog: {
    showMessageBox: vi.fn().mockResolvedValue({ response: 1 }),
  },
  capturedWebPreferences: [] as Array<Record<string, unknown>>,
}));

vi.mock("electron", async () => {
  const { EventEmitter: Emitter } = await import("node:events");
  const mockApp = Object.assign(new Emitter(), {});
  class MockWebContentsView {
    webContents = Object.assign(new Emitter(), {
      loadURL: vi.fn().mockResolvedValue(undefined),
      reload: vi.fn(),
      stop: vi.fn(),
      close: vi.fn(),
      getTitle: vi.fn(() => "Test"),
      isDestroyed: vi.fn(() => false),
      isCurrentlyAudible: vi.fn(() => false),
      setZoomFactor: vi.fn(),
      getZoomFactor: vi.fn(() => 1),
      setWindowOpenHandler: vi.fn(),
      navigationHistory: {
        canGoBack: vi.fn(() => false),
        canGoForward: vi.fn(() => false),
        goBack: vi.fn(),
        goForward: vi.fn(),
      },
    });
    setBounds = vi.fn();
    setVisible = vi.fn();

    constructor(opts: { webPreferences: Record<string, unknown> }) {
      capturedWebPreferences.push(opts.webPreferences);
    }
  }

  return {
    app: mockApp,
    dialog: mockDialog,
    BrowserWindow: class {},
    WebContentsView: MockWebContentsView,
  };
});

import { app as electronApp } from "electron";

import { BrowserTabs } from "../electron/browser/BrowserTabs";
import { applyAppHardening } from "../electron/security/hardening";
import { PermissionManager, toManagedPermissions } from "../electron/security/PermissionManager";

describe("Security & isolation", () => {
  it("applies app-wide hardening against webview attachment, unsafe schemes, and bad certs", () => {
    applyAppHardening();

    const contents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: vi.fn(),
    });
    electronApp.emit("web-contents-created" as never, {}, contents);

    expect(contents.setWindowOpenHandler).toHaveBeenCalledTimes(1);

    const webviewEvent = { preventDefault: vi.fn() };
    contents.emit("will-attach-webview", webviewEvent);
    expect(webviewEvent.preventDefault).toHaveBeenCalledTimes(1);

    const fileNav = { preventDefault: vi.fn() };
    contents.emit("will-navigate", fileNav, "file:///C:/Windows/System32");
    expect(fileNav.preventDefault).toHaveBeenCalledTimes(1);

    const httpsNav = { preventDefault: vi.fn() };
    contents.emit("will-navigate", httpsNav, "https://example.com");
    expect(httpsNav.preventDefault).not.toHaveBeenCalled();

    const frameJsNav = { preventDefault: vi.fn(), url: "javascript:alert(1)" };
    contents.emit("will-frame-navigate", frameJsNav);
    expect(frameJsNav.preventDefault).toHaveBeenCalledTimes(1);

    const certEvent = { preventDefault: vi.fn() };
    const certCb = vi.fn();
    electronApp.emit("certificate-error" as never, certEvent, {}, "https://bad.ssl", "ERR", {}, certCb);
    expect(certEvent.preventDefault).toHaveBeenCalled();
    expect(certCb).toHaveBeenCalledWith(false);
  });

  it("enforces strict sandbox and isolation on tab WebContentsView instances", () => {
    capturedWebPreferences.length = 0;
    const window = {
      isDestroyed: () => false,
      webContents: Object.assign(new EventEmitter(), { focus: vi.fn(), send: vi.fn() }),
      contentView: { children: [] as unknown[], addChildView: vi.fn(), removeChildView: vi.fn() },
    };

    const tabs = new BrowserTabs({
      window: window as never,
      session: {} as never,
      isPrivate: false,
      onChange: () => undefined,
      getSettings: () => DEFAULT_SETTINGS,
      onOpenPrivateWindow: () => undefined,
      onOpenSettings: () => undefined,
    });

    tabs.createTab("https://example.com");
    const prefs = capturedWebPreferences[0]!;
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
    expect(prefs.nodeIntegrationInSubFrames).toBe(false);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.webSecurity).toBe(true);
    expect(prefs.allowRunningInsecureContent).toBe(false);
    expect(prefs.webviewTag).toBe(false);

    tabs.destroy();
  });

  it("enforces PermissionManager policies and isolates private-window permissions", async () => {
    const db = new BrowserDatabase(":memory:");
    const tabContents = { id: 1 } as never;
    const foreignContents = { id: 2 } as never;

    const manager = new PermissionManager(
      db,
      () => ({ ...DEFAULT_SETTINGS, permissions: { ...DEFAULT_SETTINGS.permissions, location: "block" } }),
      (contents) => contents === tabContents,
      () => null,
    );

    let reqHandler!: (c: unknown, p: string, cb: (allowed: boolean) => void, d: Record<string, unknown>) => void;
    let checkHandler!: (c: unknown, p: string, o: string, d: Record<string, unknown>) => boolean;
    let deviceHandler!: () => boolean;

    const privateSession = {
      setPermissionRequestHandler: (fn: typeof reqHandler) => { reqHandler = fn; },
      setPermissionCheckHandler: (fn: typeof checkHandler) => { checkHandler = fn; },
      setDevicePermissionHandler: (fn: typeof deviceHandler) => { deviceHandler = fn; },
    };

    manager.attach(privateSession as never, true);

    expect(deviceHandler()).toBe(false);
    expect(toManagedPermissions("media", ["video"])).toEqual(["camera"]);
    expect(toManagedPermissions("unknown-perm", undefined)).toBeNull();

    // Non-tab contents are always denied.
    const foreignResult = await new Promise<boolean>((resolve) => {
      reqHandler(foreignContents, "geolocation", resolve, { requestingUrl: "https://example.com" });
    });
    expect(foreignResult).toBe(false);

    // Blocked setting denies geolocation.
    const blockedLocation = await new Promise<boolean>((resolve) => {
      reqHandler(tabContents, "geolocation", resolve, { requestingUrl: "https://example.com" });
    });
    expect(blockedLocation).toBe(false);

    // Fullscreen is always allowed for tab contents.
    const fullscreen = await new Promise<boolean>((resolve) => {
      reqHandler(tabContents, "fullscreen", resolve, { requestingUrl: "https://example.com" });
    });
    expect(fullscreen).toBe(true);
    expect(checkHandler(tabContents, "fullscreen", "https://example.com", {})).toBe(true);

    // Private session decisions never leak into SQLite.
    expect(db.getSitePermissions()).toHaveLength(0);
    db.close();
  });
});
