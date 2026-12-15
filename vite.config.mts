import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Content-Security-Policy for the browser's own interface in production.
 * The interface only loads its bundled scripts and styles and never contacts
 * the network itself (all web traffic goes through the main process), so
 * everything else is denied. It is not applied in development because Vite's
 * hot reload relies on inline scripts and a WebSocket.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "labha-content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
        injectTo: "head-prepend",
      },
    ],
  };
}

export default defineConfig({
  // Relative asset paths so the bundled interface loads from file:// in Electron.
  base: "./",
  plugins: [react(), contentSecurityPolicy()],
  build: {
    // The interface is loaded from local disk, so minifying gains little.
    // Vite 8's native minifier also crashes (SIGBUS) on some Linux setups.
    minify: false,
  },
  clearScreen: false,
});
