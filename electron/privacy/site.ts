/**
 * Helpers for working out which "site" (registrable domain) a URL belongs to.
 *
 * A complete answer needs the Public Suffix List. This uses a compact list of
 * common multi-part suffixes instead, which is accurate for the vast majority
 * of sites and errs towards treating two hosts as the same site, so cookie and
 * blocking decisions fail open rather than breaking pages.
 */
const MULTI_PART_SUFFIXES = new Set([
  "ac.in", "ac.jp", "ac.nz", "ac.uk", "ac.za",
  "co.id", "co.il", "co.in", "co.jp", "co.ke", "co.kr", "co.nz", "co.th", "co.uk", "co.za",
  "com.ar", "com.au", "com.bd", "com.br", "com.cn", "com.co", "com.eg", "com.hk", "com.my",
  "com.mx", "com.ng", "com.pk", "com.ph", "com.pl", "com.sa", "com.sg", "com.tr", "com.tw",
  "com.ua", "com.vn",
  "edu.au", "edu.cn", "edu.in", "edu.pk",
  "gov.au", "gov.cn", "gov.in", "gov.uk",
  "go.jp", "ne.jp", "or.jp",
  "net.au", "net.cn", "net.in", "net.nz",
  "org.au", "org.cn", "org.in", "org.nz", "org.uk",
  "github.io", "gitlab.io", "herokuapp.com", "netlify.app", "pages.dev", "vercel.app",
  "blogspot.com", "appspot.com", "web.app", "firebaseapp.com", "azurewebsites.net",
  "cloudfront.net", "amazonaws.com",
]);

const HOSTNAME_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

function isIpAddress(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith("[") || hostname.includes(":");
}

export function isValidHostname(hostname: string): boolean {
  return HOSTNAME_PATTERN.test(hostname);
}

/** Returns the registrable domain for a host name, e.g. "news.bbc.co.uk" -> "bbc.co.uk". */
export function getSite(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host || isIpAddress(host) || !host.includes(".")) return host;
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo)) return labels.slice(-3).join(".");
  return lastTwo;
}

export function getSiteForUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname) return null;
    return getSite(parsed.hostname);
  } catch {
    return null;
  }
}

/** True when the request goes to a different site from the page the user is on. */
export function isThirdPartyRequest(requestUrl: string, topLevelUrl: string | undefined): boolean {
  if (!topLevelUrl) return false;
  const requestSite = getSiteForUrl(requestUrl);
  const topSite = getSiteForUrl(topLevelUrl);
  if (!requestSite || !topSite) return false;
  return requestSite !== topSite;
}

/** Accepts "https://www.example.com/page", "www.example.com" or "example.com" and returns "example.com". */
export function normalizeSiteInput(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed.length > 253) throw new Error("Enter a website.");
  let hostname = trimmed;
  if (/^[a-z][a-z\d+.-]*:\/\//.test(trimmed)) {
    try {
      hostname = new URL(trimmed).hostname;
    } catch {
      throw new Error("Enter a valid website.");
    }
  } else {
    hostname = trimmed.split(/[/?#:]/)[0] ?? "";
  }
  if (!isValidHostname(hostname)) throw new Error("Enter a valid website.");
  return getSite(hostname);
}

/** Yields the host and each parent domain: a.b.example.com, b.example.com, example.com, com. */
export function* hostnameSuffixes(hostname: string): Generator<string> {
  let current = hostname.toLowerCase();
  while (current) {
    yield current;
    const dot = current.indexOf(".");
    if (dot === -1) return;
    current = current.slice(dot + 1);
  }
}
