import { BUILT_IN_SEARCH_ENGINES, buildSearchUrl } from "./search/searchEngines";

export type SearchUrlBuilder = (query: string) => string;

const defaultSearch: SearchUrlBuilder = (query) =>
  buildSearchUrl(BUILT_IN_SEARCH_ENGINES[0].searchUrl, query);

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return character;
    }
  });
}

/**
 * Turns address-bar input into a URL to load. Web addresses open directly
 * (bare domains default to HTTPS); anything else becomes a search with the
 * supplied search URL builder. Non-web schemes such as file: and javascript:
 * are rejected so local files and scripts can never be opened as websites.
 */
export function resolveNavigationInput(
  input: string,
  search: SearchUrlBuilder = defaultSearch,
): string {
  const value = input.trim();
  if (!value) {
    throw new Error("Enter a website address or search term.");
  }

  const explicitScheme = value.match(/^([a-zA-Z][a-zA-Z\d+.-]*):\/\//);
  if (explicitScheme) {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Only HTTP and HTTPS websites can be opened.");
    }
    return url.href;
  }

  const scheme = value.match(/^([a-zA-Z][a-zA-Z\d+.-]*):/);
  const isLocalhost = /^localhost(?:[:/?#]|$)/i.test(value);
  const looksLikeHostWithPort =
    scheme && (scheme[1].includes(".") || scheme[1].toLowerCase() === "localhost");
  if (scheme && !looksLikeHostWithPort) {
    throw new Error("Only HTTP and HTTPS websites can be opened.");
  }

  if (value.includes(" ") || (!value.includes(".") && !isLocalhost)) {
    return search(value);
  }

  const url = new URL(`https://${value}`);
  if (!url.hostname.includes(".") && url.hostname.toLowerCase() !== "localhost") {
    return search(value);
  }
  return url.href;
}

export function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** True when the input would be opened as a website rather than searched. */
export function isAddressInput(input: string): boolean {
  try {
    const marker = "https://labha-search.invalid/";
    return !resolveNavigationInput(input, () => marker).startsWith(marker);
  } catch {
    return false;
  }
}

/** Returns the web URLs passed on the command line (for example by the OS when Labha is the default browser). */
export function extractUrlsFromArgv(argv: readonly string[]): string[] {
  return argv.filter((argument) => isWebUrl(argument)).map((argument) => new URL(argument).href);
}

/** Upgrades a plain-HTTP URL to HTTPS, leaving loopback and private-network hosts alone. */
export function upgradeToHttps(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "[::1]" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    !host.includes(".")
  ) {
    return null;
  }
  url.protocol = "https:";
  if (url.port === "80") url.port = "";
  return url.href;
}

export function createNavigationErrorPage(url: string, reason: string): string {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Page unavailable</title>
    <style>
      :root { color-scheme: light dark; font-family: "Segoe UI", sans-serif; background: #101311; color: #e7eae7; }
      @media (prefers-color-scheme: light) {
        :root { background: #f6f7f4; color: #1c211d; }
        .icon { border-color: #cfdcc4 !important; color: #3f7a17 !important; }
        code { background: #eceee9 !important; }
        p, code { color: #5c665e !important; }
      }
      * { box-sizing: border-box; }
      body { display: grid; min-height: 100vh; margin: 0; place-items: center; }
      main { width: min(520px, calc(100% - 48px)); }
      .icon { display: grid; width: 48px; height: 48px; margin-bottom: 24px; place-items: center; border: 1px solid #34412f; border-radius: 14px; color: #b7ee76; font-size: 22px; }
      h1 { margin: 0 0 10px; font-size: 22px; font-weight: 600; }
      p, code { color: #929b93; font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
      code { display: block; margin-top: 20px; padding: 12px; border-radius: 8px; background: #1d221f; }
    </style>
  </head>
  <body>
    <main>
      <div class="icon" aria-hidden="true">!</div>
      <h1>This site can’t be reached</h1>
      <p>Labha Browser couldn’t load <strong>${escapeHtml(url)}</strong>.</p>
      <code>${escapeHtml(reason)}</code>
    </main>
  </body>
</html>`;

  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
