import { app } from "electron";

/**
 * App-wide safety nets that apply to every web contents Electron creates,
 * including ones created indirectly. Per-window rules live in BrowserApp and
 * BrowserTabs; these guarantee secure defaults if anything is missed there.
 */
export function applyAppHardening(): void {
  app.on("web-contents-created", (_event, contents) => {
    // <webview> could embed content with weaker settings; it is never used.
    contents.on("will-attach-webview", (event) => event.preventDefault());

    // Deny new windows unless a more specific handler (tabs) replaces this one.
    contents.setWindowOpenHandler(() => ({ action: "deny" }));

    // Websites must never navigate to local files or other non-web schemes.
    contents.on("will-navigate", (event, url) => {
      if (!/^https?:/i.test(url)) event.preventDefault();
    });
    // Frames may use blob:, data: or about:srcdoc, but never privileged local schemes.
    contents.on("will-frame-navigate", (event) => {
      if (/^(file|chrome|chrome-extension|devtools|view-source|javascript):/i.test(event.url)) {
        event.preventDefault();
      }
    });
  });

  // Invalid certificates are always rejected (Chromium then shows a load error).
  app.on("certificate-error", (event, _contents, _url, _error, _certificate, callback) => {
    event.preventDefault();
    callback(false);
  });

  // Never hand out credentials automatically for client-certificate prompts.
  app.on("select-client-certificate", (event, _contents, _url, _list, callback) => {
    event.preventDefault();
    callback();
  });
}
