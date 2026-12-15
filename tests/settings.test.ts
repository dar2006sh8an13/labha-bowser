import { describe, expect, it } from "vitest";
import {
  applySettingsPatch,
  createDefaultSettings,
  DEFAULT_SETTINGS,
  normalizeHomepage,
  removeCustomSearchEngine,
  sanitizeSettings,
  setSiteAllowlisted,
} from "../electron/settings/settings";
import type { SettingsPatch } from "../electron/shared";

describe("default settings", () => {
  it("uses secure, privacy-friendly defaults", () => {
    const settings = createDefaultSettings();
    expect(settings.adBlockEnabled).toBe(true);
    expect(settings.cookiePolicy).toBe("block-third-party");
    expect(settings.searchSuggestions).toBe(false);
    expect(Object.values(settings.permissions).every((value) => value === "ask")).toBe(true);
    expect(settings.theme).toBe("system");
  });

  it("returns independent copies", () => {
    const settings = createDefaultSettings();
    settings.permissions.camera = "block";
    expect(DEFAULT_SETTINGS.permissions.camera).toBe("ask");
  });
});

describe("normalizeHomepage", () => {
  it("adds HTTPS to bare domains and accepts web URLs", () => {
    expect(normalizeHomepage("example.com")).toBe("https://example.com/");
    expect(normalizeHomepage("http://example.com/start")).toBe("http://example.com/start");
  });

  it("rejects local files, scripts and malformed input", () => {
    expect(() => normalizeHomepage("file:///etc/passwd")).toThrow("http");
    expect(() => normalizeHomepage("javascript:alert(1)")).toThrow();
    expect(() => normalizeHomepage("")).toThrow("Enter a homepage");
    expect(() => normalizeHomepage("intranet")).toThrow("full homepage");
  });
});

describe("applySettingsPatch", () => {
  it("applies valid changes without mutating the current settings", () => {
    const current = createDefaultSettings();
    const next = applySettingsPatch(current, {
      theme: "dark",
      homepage: "duckduckgo.com",
      startup: "restore",
      searchEngineId: "duckduckgo",
      defaultZoom: 125,
      permissions: { location: "block" },
    });
    expect(next.theme).toBe("dark");
    expect(next.homepage).toBe("https://duckduckgo.com/");
    expect(next.startup).toBe("restore");
    expect(next.searchEngineId).toBe("duckduckgo");
    expect(next.defaultZoom).toBe(125);
    expect(next.permissions.location).toBe("block");
    expect(next.permissions.camera).toBe("ask");
    expect(current.theme).toBe("system");
  });

  it("rejects invalid values and unknown keys", () => {
    const current = createDefaultSettings();
    expect(() => applySettingsPatch(current, { theme: "neon" } as unknown as SettingsPatch)).toThrow();
    expect(() => applySettingsPatch(current, { defaultZoom: 333 })).toThrow("zoom");
    expect(() => applySettingsPatch(current, { searchEngineId: "yahoo" })).toThrow("search engine");
    expect(() => applySettingsPatch(current, { downloadDirectory: "relative/path" })).toThrow("absolute");
    expect(() => applySettingsPatch(current, { adBlockEnabled: "yes" } as unknown as SettingsPatch)).toThrow();
    expect(() => applySettingsPatch(current, { customSearchEngines: [] } as unknown as SettingsPatch)).toThrow("Unknown setting");
    expect(() => applySettingsPatch(current, { permissions: { usb: "ask" } } as unknown as SettingsPatch)).toThrow();
  });

  it("only keeps known filter list ids", () => {
    const next = applySettingsPatch(createDefaultSettings(), { enabledFilterLists: ["easylist", "evil", "easylist"] });
    expect(next.enabledFilterLists).toEqual(["easylist"]);
  });
});

describe("sanitizeSettings", () => {
  it("keeps valid stored values and replaces invalid ones with defaults", () => {
    const settings = sanitizeSettings({
      theme: "light",
      homepage: "javascript:alert(1)",
      defaultZoom: 7,
      adBlockAllowlist: ["https://www.example.co.uk/page", "not a site!"],
      permissions: { camera: "block", microphone: "allow" },
      customSearchEngines: [{ id: "custom-a", name: "Docs", searchUrl: "https://docs.example.com/?q=%s" }],
      searchEngineId: "custom-a",
    });
    expect(settings.theme).toBe("light");
    expect(settings.homepage).toBe(DEFAULT_SETTINGS.homepage);
    expect(settings.defaultZoom).toBe(100);
    expect(settings.adBlockAllowlist).toEqual(["example.co.uk"]);
    expect(settings.permissions.camera).toBe("block");
    expect(settings.permissions.microphone).toBe("ask");
    expect(settings.searchEngineId).toBe("custom-a");
  });

  it("returns defaults for damaged data", () => {
    expect(sanitizeSettings("oops")).toEqual(createDefaultSettings());
    expect(sanitizeSettings(null)).toEqual(createDefaultSettings());
  });
});

describe("search engine and allowlist helpers", () => {
  it("falls back to the default engine when the selected custom engine is removed", () => {
    const settings = sanitizeSettings({
      customSearchEngines: [{ id: "custom-a", name: "Docs", searchUrl: "https://docs.example.com/?q=%s" }],
      searchEngineId: "custom-a",
    });
    const next = removeCustomSearchEngine(settings, "custom-a");
    expect(next.customSearchEngines).toHaveLength(0);
    expect(next.searchEngineId).toBe("google");
    expect(() => removeCustomSearchEngine(next, "google")).toThrow("custom");
  });

  it("stores allowlisted sites by registrable domain", () => {
    let settings = setSiteAllowlisted(createDefaultSettings(), "https://news.example.com/a", true);
    expect(settings.adBlockAllowlist).toEqual(["example.com"]);
    settings = setSiteAllowlisted(settings, "example.com", false);
    expect(settings.adBlockAllowlist).toEqual([]);
    expect(() => setSiteAllowlisted(settings, "<script>", true)).toThrow();
  });
});
