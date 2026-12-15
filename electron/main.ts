import path from "node:path";
import { app, BrowserWindow } from "electron";
import { BrowserApp } from "./app/BrowserApp";
import { extractUrlsFromArgv } from "./navigation";
import { applyAppHardening } from "./security/hardening";
import { registerBrowserIpc, unregisterBrowserIpc } from "./security/ipc";

const currentDirectory = __dirname;

// Every renderer runs in Chromium's sandbox, including any created indirectly.
app.enableSandbox();
applyAppHardening();

let browser: BrowserApp | null = null;
const pendingUrls: string[] = [];

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // When Labha is the default browser, links opened from other apps arrive here.
  app.on("second-instance", (_event, argv) => {
    const urls = extractUrlsFromArgv(argv);
    if (browser) browser.openNormalWindow(urls);
    else pendingUrls.push(...urls);
  });

  app.on("open-url", (event, url) => {
    event.preventDefault();
    const urls = extractUrlsFromArgv([url]);
    if (browser) browser.openNormalWindow(urls);
    else pendingUrls.push(...urls);
  });

  app.whenReady().then(() => {
    browser = new BrowserApp({
      userData: app.getPath("userData"),
      preload: path.join(currentDirectory, "preload.js"),
      appIndex: path.join(currentDirectory, "..", "dist", "index.html"),
      devServerUrl: process.env.VITE_DEV_SERVER_URL,
    });
    registerBrowserIpc(browser);
    browser.openNormalWindow([...extractUrlsFromArgv(process.argv), ...pendingUrls.splice(0)]);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) browser?.openNormalWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("will-quit", () => {
    unregisterBrowserIpc();
    browser?.shutdown();
    browser = null;
  });
}
