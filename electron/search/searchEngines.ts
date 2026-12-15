import { randomUUID } from "node:crypto";
import type { SearchEngine } from "../shared";

export const SEARCH_TERMS_PLACEHOLDER = "{searchTerms}";
const MAX_TEMPLATE_LENGTH = 2048;
const MAX_ENGINE_NAME_LENGTH = 40;
const MAX_SUGGESTIONS = 6;
const MAX_SUGGESTION_LENGTH = 200;

export const BUILT_IN_SEARCH_ENGINES: readonly SearchEngine[] = Object.freeze([
  {
    id: "google",
    name: "Google",
    searchUrl: "https://www.google.com/search?q={searchTerms}",
    suggestUrl:
      "https://suggestqueries.google.com/complete/search?client=firefox&q={searchTerms}",
    builtIn: true,
  },
  {
    id: "bing",
    name: "Bing",
    searchUrl: "https://www.bing.com/search?q={searchTerms}",
    suggestUrl: "https://api.bing.com/osjson.aspx?query={searchTerms}",
    builtIn: true,
  },
  {
    id: "duckduckgo",
    name: "DuckDuckGo",
    searchUrl: "https://duckduckgo.com/?q={searchTerms}",
    suggestUrl: "https://duckduckgo.com/ac/?q={searchTerms}&type=list",
    builtIn: true,
  },
]);

export const DEFAULT_SEARCH_ENGINE_ID = "google";

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Validates a search or suggestion URL template and returns it in canonical
 * form. `%s` is accepted as an alias for {searchTerms}. The placeholder must
 * appear exactly once and only in the path, query or fragment, so a query can
 * never change which host it is sent to. Only HTTPS is accepted, except for
 * loopback addresses used for local development.
 */
export function normalizeSearchTemplate(template: string): string {
  const value = template.trim().replaceAll("%s", SEARCH_TERMS_PLACEHOLDER);
  if (!value) throw new Error("Enter a search URL.");
  if (value.length > MAX_TEMPLATE_LENGTH) throw new Error("Search URL is too long.");

  const occurrences = value.split(SEARCH_TERMS_PLACEHOLDER).length - 1;
  if (occurrences !== 1) {
    throw new Error("Search URL must contain %s or {searchTerms} exactly once.");
  }

  const marker = "labhaquerymarker";
  let parsed: URL;
  try {
    parsed = new URL(value.replace(SEARCH_TERMS_PLACEHOLDER, marker));
  } catch {
    throw new Error("Enter a valid search URL, for example https://example.com/search?q=%s");
  }

  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopbackHost(parsed.hostname))) {
    throw new Error("Search URLs must use HTTPS.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Search URLs cannot contain user names or passwords.");
  }
  if (parsed.host.includes(marker) || !parsed.hostname) {
    throw new Error("The search placeholder must be in the path or query, not the host.");
  }
  if (!parsed.hostname.includes(".") && !isLoopbackHost(parsed.hostname)) {
    throw new Error("Enter a search URL with a full domain name.");
  }

  return parsed.href.replace(marker, SEARCH_TERMS_PLACEHOLDER);
}

/** Builds a search URL, percent-encoding the query so it cannot alter the URL. */
export function buildSearchUrl(template: string, query: string): string {
  return template.replace(SEARCH_TERMS_PLACEHOLDER, encodeURIComponent(query.trim()));
}

export function getAllSearchEngines(customEngines: readonly SearchEngine[]): SearchEngine[] {
  return [...BUILT_IN_SEARCH_ENGINES, ...customEngines].map((engine) => ({ ...engine }));
}

export function findSearchEngine(
  id: string,
  customEngines: readonly SearchEngine[],
): SearchEngine {
  return (
    getAllSearchEngines(customEngines).find((engine) => engine.id === id) ??
    { ...BUILT_IN_SEARCH_ENGINES[0] }
  );
}

export function createCustomSearchEngine(
  input: { name: string; searchUrl: string; suggestUrl?: string },
  existing: readonly SearchEngine[],
): SearchEngine {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Enter a name for the search engine.");
  if (name.length > MAX_ENGINE_NAME_LENGTH) {
    throw new Error(`Search engine names can be up to ${MAX_ENGINE_NAME_LENGTH} characters.`);
  }
  const all = getAllSearchEngines(existing);
  if (all.some((engine) => engine.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("A search engine with this name already exists.");
  }

  const searchUrl = normalizeSearchTemplate(input.searchUrl);
  const suggestUrl = input.suggestUrl?.trim()
    ? normalizeSearchTemplate(input.suggestUrl)
    : undefined;

  return {
    id: `custom-${randomUUID()}`,
    name,
    searchUrl,
    ...(suggestUrl ? { suggestUrl } : {}),
    builtIn: false,
  };
}

/** Validates a stored custom engine, returning null if it is unusable. */
export function sanitizeStoredSearchEngine(value: unknown): SearchEngine | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<SearchEngine>;
  if (typeof candidate.id !== "string" || !/^custom-[\w-]{1,64}$/.test(candidate.id)) {
    return null;
  }
  if (typeof candidate.name !== "string" || typeof candidate.searchUrl !== "string") {
    return null;
  }
  try {
    const name = candidate.name.trim();
    if (!name || name.length > MAX_ENGINE_NAME_LENGTH) return null;
    const searchUrl = normalizeSearchTemplate(candidate.searchUrl);
    const suggestUrl =
      typeof candidate.suggestUrl === "string" && candidate.suggestUrl.trim()
        ? normalizeSearchTemplate(candidate.suggestUrl)
        : undefined;
    return {
      id: candidate.id,
      name,
      searchUrl,
      ...(suggestUrl ? { suggestUrl } : {}),
      builtIn: false,
    };
  } catch {
    return null;
  }
}

/**
 * Reads an OpenSearch suggestion response (`[query, [suggestion, ...]]`) or
 * the DuckDuckGo list format, returning at most a few short strings.
 */
export function parseSuggestionResponse(data: unknown, query: string): string[] {
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  const normalizedQuery = query.trim().toLowerCase();
  const seen = new Set<string>();
  const results: string[] = [];
  for (const item of data[1] as unknown[]) {
    if (typeof item !== "string") continue;
    const text = item.trim();
    if (!text || text.length > MAX_SUGGESTION_LENGTH) continue;
    const key = text.toLowerCase();
    if (key === normalizedQuery || seen.has(key)) continue;
    seen.add(key);
    results.push(text);
    if (results.length >= MAX_SUGGESTIONS) break;
  }
  return results;
}
