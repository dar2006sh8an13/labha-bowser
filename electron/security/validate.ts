import type {
  BrowserBounds,
  ClearBrowsingDataOptions,
  HistoryClearPeriod,
  ManagedPermission,
  SettingsPatch,
} from "../shared";

/**
 * Validators for values arriving over IPC. The browser interface is trusted
 * code, but every message is still checked so a compromised or buggy renderer
 * cannot pass unexpected types or oversized values into the main process.
 */
export class IpcValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IpcValidationError";
  }
}

const MAX_TEXT = 4096;
const ID_PATTERN = /^[\w-]{1,80}$/;

export function expectString(value: unknown, name: string, maxLength = MAX_TEXT): string {
  if (typeof value !== "string") throw new IpcValidationError(`${name} must be text.`);
  if (value.length > maxLength) throw new IpcValidationError(`${name} is too long.`);
  return value;
}

export function expectOptionalString(value: unknown, name: string, maxLength = MAX_TEXT): string | undefined {
  return value === undefined || value === null ? undefined : expectString(value, name, maxLength);
}

export function expectId(value: unknown, name = "id"): string {
  const id = expectString(value, name, 80);
  if (!ID_PATTERN.test(id)) throw new IpcValidationError(`${name} is not valid.`);
  return id;
}

export function expectNullableId(value: unknown, name = "id"): string | null {
  return value === null || value === undefined || value === "" ? null : expectId(value, name);
}

export function expectBoolean(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new IpcValidationError(`${name} must be true or false.`);
  return value;
}

export function expectOptionalBoolean(value: unknown, name: string): boolean | undefined {
  return value === undefined ? undefined : expectBoolean(value, name);
}

export function expectOneOf<T extends string>(value: unknown, options: readonly T[], name: string): T {
  if (typeof value !== "string" || !(options as readonly string[]).includes(value)) {
    throw new IpcValidationError(`${name} is not valid.`);
  }
  return value as T;
}

function expectPlainObject(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new IpcValidationError(`${name} must be an object.`);
  }
  return value as Record<string, unknown>;
}

export function expectBounds(value: unknown): BrowserBounds {
  const input = expectPlainObject(value, "bounds");
  const result = {} as BrowserBounds;
  for (const key of ["x", "y", "width", "height"] as const) {
    const number = input[key];
    if (typeof number !== "number" || !Number.isFinite(number) || Math.abs(number) > 100_000) {
      throw new IpcValidationError("bounds are not valid.");
    }
    result[key] = number;
  }
  return result;
}

export function expectBookmarkInput(value: unknown): { title: string; url: string; folderId: string | null } {
  const input = expectPlainObject(value, "bookmark");
  return {
    title: expectString(input.title ?? "", "title", 500),
    url: expectString(input.url, "url", 2048),
    folderId: expectNullableId(input.folderId, "folderId"),
  };
}

export const HISTORY_PERIODS: readonly HistoryClearPeriod[] = ["hour", "day", "week", "all"];

export function expectClearDataOptions(value: unknown): ClearBrowsingDataOptions {
  const input = expectPlainObject(value, "options");
  return {
    period: expectOneOf(input.period, HISTORY_PERIODS, "period"),
    history: expectBoolean(input.history, "history"),
    downloads: expectBoolean(input.downloads, "downloads"),
    cookies: expectBoolean(input.cookies, "cookies"),
    cache: expectBoolean(input.cache, "cache"),
  };
}

export const PERMISSION_NAMES: readonly ManagedPermission[] = ["camera", "microphone", "location", "notifications"];

export function expectOrigin(value: unknown): string {
  const text = expectString(value, "origin", 300);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new IpcValidationError("origin is not valid.");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.origin !== text) {
    throw new IpcValidationError("origin is not valid.");
  }
  return url.origin;
}

/**
 * Checks the shape of a settings patch. Field values are validated in detail
 * by applySettingsPatch; this only guarantees a small plain object of
 * primitives so nothing surprising reaches it.
 */
export function expectSettingsPatch(value: unknown): SettingsPatch {
  const input = expectPlainObject(value, "settings");
  const keys = Object.keys(input);
  if (keys.length > 20) throw new IpcValidationError("Too many settings in one update.");
  for (const key of keys) {
    const field = input[key];
    if (key === "permissions") {
      const permissions = expectPlainObject(field, "permissions");
      for (const entry of Object.values(permissions)) expectString(entry, "permission", 20);
    } else if (key === "enabledFilterLists") {
      if (!Array.isArray(field) || field.length > 20) {
        throw new IpcValidationError("enabledFilterLists is not valid.");
      }
      for (const entry of field) expectString(entry, "filter list", 40);
    } else if (!["string", "number", "boolean"].includes(typeof field)) {
      throw new IpcValidationError(`${key} is not valid.`);
    } else if (typeof field === "string") {
      expectString(field, key);
    }
  }
  return input as SettingsPatch;
}

export function expectSearchEngineInput(value: unknown): { name: string; searchUrl: string; suggestUrl?: string } {
  const input = expectPlainObject(value, "search engine");
  const suggestUrl = expectOptionalString(input.suggestUrl, "suggestUrl", 2048);
  return {
    name: expectString(input.name, "name", 100),
    searchUrl: expectString(input.searchUrl, "searchUrl", 2048),
    ...(suggestUrl ? { suggestUrl } : {}),
  };
}

/**
 * True when a URL is the browser's own interface: the Vite dev server in
 * development, or the bundled index.html in production. IPC is accepted only
 * from these pages, never from websites.
 */
export function isTrustedAppUrl(url: string, options: { devServerUrl?: string; appIndexPath: string }): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (options.devServerUrl) {
    try {
      return parsed.origin === new URL(options.devServerUrl).origin;
    } catch {
      return false;
    }
  }
  if (parsed.protocol !== "file:") return false;
  const expected = new URL(`file://${options.appIndexPath.replace(/\\/g, "/").replace(/^(?!\/)/, "/")}`);
  return decodeURIComponent(parsed.pathname).toLowerCase() === decodeURIComponent(expected.pathname).toLowerCase();
}
