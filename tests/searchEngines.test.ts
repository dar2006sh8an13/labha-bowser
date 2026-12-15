import { describe, expect, it } from "vitest";
import {
  BUILT_IN_SEARCH_ENGINES,
  buildSearchUrl,
  createCustomSearchEngine,
  findSearchEngine,
  normalizeSearchTemplate,
  parseSuggestionResponse,
  sanitizeStoredSearchEngine,
} from "../electron/search/searchEngines";

describe("built-in search engines", () => {
  it("provides Google, Bing and DuckDuckGo over HTTPS", () => {
    expect(BUILT_IN_SEARCH_ENGINES.map((engine) => engine.id)).toEqual(["google", "bing", "duckduckgo"]);
    for (const engine of BUILT_IN_SEARCH_ENGINES) {
      expect(normalizeSearchTemplate(engine.searchUrl)).toBe(engine.searchUrl);
      expect(engine.searchUrl.startsWith("https://")).toBe(true);
    }
  });

  it("falls back to Google for an unknown engine id", () => {
    expect(findSearchEngine("missing", []).id).toBe("google");
    expect(findSearchEngine("bing", []).name).toBe("Bing");
  });
});

describe("buildSearchUrl", () => {
  it("encodes search terms so they cannot change the URL", () => {
    const url = buildSearchUrl("https://duckduckgo.com/?q={searchTerms}", "a&b=c #frag /path?x");
    expect(url).toBe("https://duckduckgo.com/?q=a%26b%3Dc%20%23frag%20%2Fpath%3Fx");
    expect(new URL(url).hostname).toBe("duckduckgo.com");
    expect(new URL(url).searchParams.get("q")).toBe("a&b=c #frag /path?x");
  });
});

describe("normalizeSearchTemplate", () => {
  it("accepts %s as the placeholder", () => {
    expect(normalizeSearchTemplate("https://en.wikipedia.org/w/index.php?search=%s")).toBe(
      "https://en.wikipedia.org/w/index.php?search={searchTerms}",
    );
  });

  it("rejects unsafe or malformed templates", () => {
    expect(() => normalizeSearchTemplate("http://example.com/?q=%s")).toThrow("HTTPS");
    expect(() => normalizeSearchTemplate("javascript:alert(%s)")).toThrow();
    expect(() => normalizeSearchTemplate("https://example.com/search")).toThrow("exactly once");
    expect(() => normalizeSearchTemplate("https://%s.example.com/")).toThrow("not the host");
    expect(() => normalizeSearchTemplate("https://user:pw@example.com/?q=%s")).toThrow("passwords");
    expect(() => normalizeSearchTemplate("https://example.com/?a=%s&b=%s")).toThrow("exactly once");
  });

  it("allows plain HTTP only for loopback development servers", () => {
    expect(normalizeSearchTemplate("http://localhost:8080/?q=%s")).toBe("http://localhost:8080/?q={searchTerms}");
  });
});

describe("custom search engines", () => {
  it("creates validated custom engines and rejects duplicate names", () => {
    const engine = createCustomSearchEngine(
      { name: " Wikipedia ", searchUrl: "https://en.wikipedia.org/w/index.php?search=%s" },
      [],
    );
    expect(engine.id).toMatch(/^custom-/);
    expect(engine.name).toBe("Wikipedia");
    expect(engine.builtIn).toBe(false);
    expect(() => createCustomSearchEngine({ name: "wikipedia", searchUrl: "https://w.org/?q=%s" }, [engine])).toThrow(
      "already exists",
    );
    expect(() => createCustomSearchEngine({ name: "Google", searchUrl: "https://g.org/?q=%s" }, [])).toThrow(
      "already exists",
    );
  });

  it("drops stored engines that are no longer valid", () => {
    expect(sanitizeStoredSearchEngine({ id: "custom-1", name: "OK", searchUrl: "https://ok.org/?q={searchTerms}" })).not.toBeNull();
    expect(sanitizeStoredSearchEngine({ id: "google", name: "Fake", searchUrl: "https://ok.org/?q=%s" })).toBeNull();
    expect(sanitizeStoredSearchEngine({ id: "custom-2", name: "Bad", searchUrl: "file:///etc/passwd?%s" })).toBeNull();
  });
});

describe("parseSuggestionResponse", () => {
  it("reads OpenSearch suggestions, removing duplicates and the query itself", () => {
    expect(parseSuggestionResponse(["cat", ["cat", "cats", "Cats", "cat food", 3, ""]], "cat")).toEqual(["cats", "cat food"]);
  });

  it("ignores unexpected responses", () => {
    expect(parseSuggestionResponse({ results: [] }, "x")).toEqual([]);
    expect(parseSuggestionResponse(null, "x")).toEqual([]);
  });
});
