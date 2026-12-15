import { describe, expect, it } from "vitest";
import {
  createNavigationErrorPage,
  extractUrlsFromArgv,
  isAddressInput,
  isWebUrl,
  resolveNavigationInput,
  upgradeToHttps,
} from "../electron/navigation";

describe("resolveNavigationInput", () => {
  it("uses HTTPS for bare domain names", () => {
    expect(resolveNavigationInput("example.com")).toBe("https://example.com/");
  });

  it("supports local and port-qualified addresses", () => {
    expect(resolveNavigationInput("localhost:5173")).toBe("https://localhost:5173/");
    expect(resolveNavigationInput("example.com:8080/path")).toBe(
      "https://example.com:8080/path",
    );
  });

  it("preserves explicit HTTP and HTTPS URLs", () => {
    expect(resolveNavigationInput("http://example.com/path")).toBe("http://example.com/path");
    expect(resolveNavigationInput("https://example.com/path")).toBe("https://example.com/path");
  });

  it("turns search terms into an encoded web search", () => {
    expect(resolveNavigationInput("hello world")).toBe(
      "https://www.google.com/search?q=hello%20world",
    );
  });

  it("rejects unsafe and empty input", () => {
    expect(() => resolveNavigationInput("javascript:alert(1)")).toThrow(
      "Only HTTP and HTTPS",
    );
    expect(() => resolveNavigationInput("  ")).toThrow("Enter a website address");
  });
});

describe("isWebUrl", () => {
  it("allows only valid HTTP and HTTPS URLs", () => {
    expect(isWebUrl("https://example.com")).toBe(true);
    expect(isWebUrl("http://example.com")).toBe(true);
    expect(isWebUrl("file:///C:/secret.txt")).toBe(false);
    expect(isWebUrl("not a url")).toBe(false);
  });
});

describe("createNavigationErrorPage", () => {
  it("escapes page URLs and network errors in the local error document", () => {
    const page = createNavigationErrorPage(
      "https://example.com/?q=<script>",
      "Network error: <script>alert(1)</script>",
    );
    const html = decodeURIComponent(page.slice(page.indexOf(",") + 1));

    expect(page.startsWith("data:text/html;charset=utf-8,")).toBe(true);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("This site can’t be reached");
  });
});


describe("search engine selection", () => {
  it("searches with the supplied engine and never the default", () => {
    const bing = (query: string) => `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
    expect(resolveNavigationInput("labha browser", bing)).toBe("https://www.bing.com/search?q=labha%20browser");
    expect(resolveNavigationInput("example.com", bing)).toBe("https://example.com/");
  });

  it("tells addresses from search terms", () => {
    expect(isAddressInput("example.com")).toBe(true);
    expect(isAddressInput("https://example.com/a")).toBe(true);
    expect(isAddressInput("how to cook rice")).toBe(false);
    expect(isAddressInput("javascript:alert(1)")).toBe(false);
  });
});

describe("upgradeToHttps", () => {
  it("upgrades public HTTP addresses", () => {
    expect(upgradeToHttps("http://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(upgradeToHttps("http://example.com:80/")).toBe("https://example.com/");
  });

  it("leaves HTTPS, loopback and private-network addresses alone", () => {
    expect(upgradeToHttps("https://example.com/")).toBeNull();
    expect(upgradeToHttps("http://localhost:3000/")).toBeNull();
    expect(upgradeToHttps("http://127.0.0.1/")).toBeNull();
    expect(upgradeToHttps("http://192.168.1.1/")).toBeNull();
    expect(upgradeToHttps("http://router/")).toBeNull();
  });
});

describe("extractUrlsFromArgv", () => {
  it("keeps only web URLs from the command line", () => {
    expect(extractUrlsFromArgv(["/usr/bin/electron", ".", "--flag", "https://example.com", "file:///etc/passwd"])).toEqual([
      "https://example.com/",
    ]);
  });
});
