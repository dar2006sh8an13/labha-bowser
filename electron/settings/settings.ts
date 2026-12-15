import path from "node:path";
import { isWebUrl } from "../navigation";
import {
  DEFAULT_SEARCH_ENGINE_ID,
  getAllSearchEngines,
  sanitizeStoredSearchEngine,
} from "../search/searchEngines";
import { normalizeSiteInput } from "../privacy/site";
import type {
  BrowserSettings,
  CookiePolicy,
  FontSizePreference,
  ManagedPermission,
  PermissionDefault,
  SearchEngine,
  SettingsPatch,
  StartupBehavior,
  ThemePreference,
} from "../shared";

export const THEMES: readonly ThemePreference[] = ["system", "light", "dark"];
export const STARTUP_BEHAVIORS: readonly StartupBehavior[] = ["homepage", "restore"];
export const COOKIE_POLICIES: readonly CookiePolicy[] = ["allow-all", "block-third-party"];
export const PERMISSION_DEFAULTS: readonly PermissionDefault[] = ["ask", "block"];
export const MANAGED_PERMISSIONS: readonly ManagedPermission[] = [
  "camera",
  "microphone",
  "location",
  "notifications",
];
export const FONT_SIZES: Readonly<Record<FontSizePreference, number>> = {
  small: 14,
  medium: 16,
  large: 20,
  "very-large": 24,
};
export const ZOOM_LEVELS: readonly number[] = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
export const DEFAULT_FILTER_LIST_IDS: readonly string[] = ["easylist", "easyprivacy", "peter-lowe"];

const MAX_URL_LENGTH = 2048;
const MAX_ALLOWLIST_ENTRIES = 1000;
const MAX_CUSTOM_ENGINES = 20;

export const DEFAULT_SETTINGS: Readonly<BrowserSettings> = Object.freeze({
  theme: "system",
  homepage: "https://www.google.com/",
  startup: "homepage",
  downloadDirectory: "",
  cookiePolicy: "block-third-party",
  doNotTrack: false,
  httpsOnly: false,
  adBlockEnabled: true,
  adBlockAllowlist: [],
  enabledFilterLists: [...DEFAULT_FILTER_LIST_IDS],
  permissions: { camera: "ask", microphone: "ask", location: "ask", notifications: "ask" },
  fontSize: "medium",
  defaultZoom: 100,
  searchEngineId: DEFAULT_SEARCH_ENGINE_ID,
  customSearchEngines: [],
  searchSuggestions: false,
} satisfies BrowserSettings);

export function createDefaultSettings(): BrowserSettings {
  return structuredClone(DEFAULT_SETTINGS) as BrowserSettings;
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === "string" && (options as readonly string[]).includes(value);
}

/** Normalises a homepage URL; bare domains get HTTPS. Throws for anything that is not a web URL. */
export function normalizeHomepage(value: unknown): string {
  if (typeof value !== "string") throw new Error("Enter a homepage address.");
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Enter a homepage address.");
  if (trimmed.length > MAX_URL_LENGTH) throw new Error("Homepage address is too long.");
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!isWebUrl(candidate)) {
    throw new Error("Homepage must be an http:// or https:// web address.");
  }
  const url = new URL(candidate);
  if (!url.hostname.includes(".") && url.hostname !== "localhost") {
    throw new Error("Enter a full homepage address, for example example.com.");
  }
  if (url.username || url.password) {
    throw new Error("Homepage addresses cannot contain user names or passwords.");
  }
  return url.href;
}

function validateDownloadDirectory(value: unknown): string {
  if (value === "") return "";
  if (typeof value !== "string" || !path.isAbsolute(value) || value.length > 4096) {
    throw new Error("Download folder must be an absolute folder path.");
  }
  return path.normalize(value);
}

function validateZoom(value: unknown): number {
  if (typeof value !== "number" || !ZOOM_LEVELS.includes(value)) {
    throw new Error("Choose a supported zoom level.");
  }
  return value;
}

function validateFilterListIds(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("Filter lists must be a list.");
  return [...new Set(value.filter((id): id is string => isOneOf(id, DEFAULT_FILTER_LIST_IDS)))];
}

/**
 * Applies a patch coming from the browser interface. Every field is validated
 * and an Error with a readable message is thrown for the first invalid one,
 * so nothing invalid is ever stored.
 */
export function applySettingsPatch(current: BrowserSettings, patch: SettingsPatch): BrowserSettings {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new Error("Invalid settings update.");
  }
  const next: BrowserSettings = structuredClone(current);
  const known = new Set<string>([
    "theme",
    "homepage",
    "startup",
    "downloadDirectory",
    "cookiePolicy",
    "doNotTrack",
    "httpsOnly",
    "adBlockEnabled",
    "enabledFilterLists",
    "permissions",
    "fontSize",
    "defaultZoom",
    "searchEngineId",
    "searchSuggestions",
  ]);
  for (const key of Object.keys(patch)) {
    if (!known.has(key)) throw new Error(`Unknown setting: ${key}`);
  }

  if ("theme" in patch) {
    if (!isOneOf(patch.theme, THEMES)) throw new Error("Choose light, dark or system theme.");
    next.theme = patch.theme;
  }
  if ("homepage" in patch) next.homepage = normalizeHomepage(patch.homepage);
  if ("startup" in patch) {
    if (!isOneOf(patch.startup, STARTUP_BEHAVIORS)) throw new Error("Choose a startup option.");
    next.startup = patch.startup;
  }
  if ("downloadDirectory" in patch) {
    next.downloadDirectory = validateDownloadDirectory(patch.downloadDirectory);
  }
  if ("cookiePolicy" in patch) {
    if (!isOneOf(patch.cookiePolicy, COOKIE_POLICIES)) throw new Error("Choose a cookie policy.");
    next.cookiePolicy = patch.cookiePolicy;
  }
  for (const key of ["doNotTrack", "httpsOnly", "adBlockEnabled", "searchSuggestions"] as const) {
    if (key in patch) {
      if (typeof patch[key] !== "boolean") throw new Error(`${key} must be on or off.`);
      next[key] = patch[key] as boolean;
    }
  }
  if ("enabledFilterLists" in patch) {
    next.enabledFilterLists = validateFilterListIds(patch.enabledFilterLists);
  }
  if ("permissions" in patch) {
    const permissions = patch.permissions;
    if (!permissions || typeof permissions !== "object") throw new Error("Invalid permissions.");
    for (const [name, value] of Object.entries(permissions)) {
      if (!isOneOf(name, MANAGED_PERMISSIONS)) throw new Error(`Unknown permission: ${name}`);
      if (!isOneOf(value, PERMISSION_DEFAULTS)) throw new Error("Permissions can be ask or block.");
      next.permissions[name] = value;
    }
  }
  if ("fontSize" in patch) {
    if (!isOneOf(patch.fontSize, Object.keys(FONT_SIZES) as FontSizePreference[])) {
      throw new Error("Choose a supported font size.");
    }
    next.fontSize = patch.fontSize;
  }
  if ("defaultZoom" in patch) next.defaultZoom = validateZoom(patch.defaultZoom);
  if ("searchEngineId" in patch) {
    const engines = getAllSearchEngines(next.customSearchEngines);
    if (!engines.some((engine) => engine.id === patch.searchEngineId)) {
      throw new Error("Choose an available search engine.");
    }
    next.searchEngineId = patch.searchEngineId as string;
  }
  return next;
}

/**
 * Reads settings loaded from disk. Unlike applySettingsPatch this never
 * throws: missing or invalid values fall back to their defaults so a damaged
 * settings file cannot stop the browser from starting.
 */
export function sanitizeSettings(raw: unknown): BrowserSettings {
  const settings = createDefaultSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return settings;
  const input = raw as Record<string, unknown>;

  const customSearchEngines: SearchEngine[] = Array.isArray(input.customSearchEngines)
    ? input.customSearchEngines
        .map(sanitizeStoredSearchEngine)
        .filter((engine): engine is SearchEngine => engine !== null)
        .slice(0, MAX_CUSTOM_ENGINES)
    : [];
  settings.customSearchEngines = customSearchEngines;

  if (Array.isArray(input.adBlockAllowlist)) {
    const sites = new Set<string>();
    for (const entry of input.adBlockAllowlist.slice(0, MAX_ALLOWLIST_ENTRIES)) {
      try {
        sites.add(normalizeSiteInput(String(entry)));
      } catch {
        // Skip entries that are not valid sites.
      }
    }
    settings.adBlockAllowlist = [...sites].sort();
  }

  const fields: Array<keyof SettingsPatch> = [
    "theme",
    "homepage",
    "startup",
    "downloadDirectory",
    "cookiePolicy",
    "doNotTrack",
    "httpsOnly",
    "adBlockEnabled",
    "enabledFilterLists",
    "fontSize",
    "defaultZoom",
    "searchEngineId",
    "searchSuggestions",
  ];
  let current = settings;
  for (const field of fields) {
    if (!(field in input)) continue;
    try {
      current = applySettingsPatch(current, { [field]: input[field] } as SettingsPatch);
    } catch {
      // Keep the default for this field.
    }
  }

  if (input.permissions && typeof input.permissions === "object") {
    for (const name of MANAGED_PERMISSIONS) {
      const value = (input.permissions as Record<string, unknown>)[name];
      if (isOneOf(value, PERMISSION_DEFAULTS)) current.permissions[name] = value;
    }
  }
  return current;
}

export function addCustomSearchEngine(
  current: BrowserSettings,
  engine: SearchEngine,
): BrowserSettings {
  if (current.customSearchEngines.length >= MAX_CUSTOM_ENGINES) {
    throw new Error(`You can add up to ${MAX_CUSTOM_ENGINES} custom search engines.`);
  }
  return { ...current, customSearchEngines: [...current.customSearchEngines, engine] };
}

export function removeCustomSearchEngine(current: BrowserSettings, id: string): BrowserSettings {
  if (!current.customSearchEngines.some((engine) => engine.id === id)) {
    throw new Error("Only custom search engines can be removed.");
  }
  const customSearchEngines = current.customSearchEngines.filter((engine) => engine.id !== id);
  return {
    ...current,
    customSearchEngines,
    searchEngineId:
      current.searchEngineId === id ? DEFAULT_SEARCH_ENGINE_ID : current.searchEngineId,
  };
}

export function setSiteAllowlisted(
  current: BrowserSettings,
  siteInput: string,
  allowlisted: boolean,
): BrowserSettings {
  const site = normalizeSiteInput(siteInput);
  const sites = new Set(current.adBlockAllowlist);
  if (allowlisted) {
    if (sites.size >= MAX_ALLOWLIST_ENTRIES) throw new Error("The allowlist is full.");
    sites.add(site);
  } else {
    sites.delete(site);
  }
  return { ...current, adBlockAllowlist: [...sites].sort() };
}
