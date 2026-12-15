import { describe, expect, it } from "vitest";
import { BUILT_IN_FILTER_LIST } from "../electron/privacy/builtInFilterList";
import { ContentBlocker, type BlockerPolicy } from "../electron/privacy/ContentBlocker";
import { countRules, parseFilterList, validateFilterListText } from "../electron/privacy/filterList";
import { getSite, isThirdPartyRequest, normalizeSiteInput } from "../electron/privacy/site";

describe("site helpers", () => {
  it("finds the registrable domain", () => {
    expect(getSite("www.example.com")).toBe("example.com");
    expect(getSite("a.b.news.bbc.co.uk")).toBe("bbc.co.uk");
    expect(getSite("user.github.io")).toBe("user.github.io");
    expect(getSite("localhost")).toBe("localhost");
    expect(getSite("192.168.1.10")).toBe("192.168.1.10");
  });

  it("detects third-party requests", () => {
    expect(isThirdPartyRequest("https://cdn.example.com/x.js", "https://www.example.com/")).toBe(false);
    expect(isThirdPartyRequest("https://tracker.net/p.gif", "https://www.example.com/")).toBe(true);
    expect(isThirdPartyRequest("https://tracker.net/p.gif", undefined)).toBe(false);
  });

  it("normalises user-entered sites", () => {
    expect(normalizeSiteInput("https://shop.example.com/cart")).toBe("example.com");
    expect(normalizeSiteInput("Example.com")).toBe("example.com");
    expect(() => normalizeSiteInput("")).toThrow();
    expect(() => normalizeSiteInput("bad_host!")).toThrow();
  });
});

describe("parseFilterList", () => {
  it("reads domain rules from Adblock Plus lists and skips rules it cannot enforce safely", () => {
    const parsed = parseFilterList(`[Adblock Plus 2.0]
! comment
||ads.example.com^
||tracker.example.net^$third-party
||images.example.org^$image
||scoped.example.org^$domain=news.com
@@||allowed.example.com^
@@||scoped-exception.com^$domain=site.com
||example.com/path/ad.js
##.banner-ad
example.org##.sponsored
plain-domain.com`);
    expect(parsed.blocked).toEqual(["ads.example.com"]);
    expect(parsed.blockedThirdParty).toEqual(["tracker.example.net"]);
    expect(parsed.allowed).toEqual(["allowed.example.com"]);
  });

  it("reads hosts files and plain domain lists", () => {
    const parsed = parseFilterList(`# hosts
127.0.0.1 localhost
0.0.0.0 ads.one.com
127.0.0.1 ads.two.com # comment
ads.three.com
not_a_domain`);
    expect(parsed.blocked.sort()).toEqual(["ads.one.com", "ads.three.com", "ads.two.com"]);
  });

  it("parses the built-in list", () => {
    expect(countRules(parseFilterList(BUILT_IN_FILTER_LIST))).toBeGreaterThan(90);
  });
});

describe("validateFilterListText", () => {
  const manyRules = Array.from({ length: 30 }, (_, index) => `||ads${index}.example.com^`).join("\n");

  it("accepts a real-looking list", () => {
    expect(countRules(validateFilterListText(`[Adblock Plus 2.0]\n${manyRules}`))).toBe(30);
  });

  it("rejects empty, HTML, binary, oversized and nearly empty downloads", () => {
    expect(() => validateFilterListText("")).toThrow("empty");
    expect(() => validateFilterListText("<!DOCTYPE html><html>Not found</html>")).toThrow("web page");
    expect(() => validateFilterListText(`${manyRules}\u0000`)).toThrow("not a text file");
    expect(() => validateFilterListText(manyRules, 20 * 1024 * 1024)).toThrow("too large");
    expect(() => validateFilterListText("||one.example.com^")).toThrow("too few");
  });
});

describe("ContentBlocker", () => {
  function createBlocker(policy: Partial<BlockerPolicy> = {}) {
    const current: BlockerPolicy = { enabled: true, allowlist: [], ...policy };
    const blocker = new ContentBlocker(() => current);
    blocker.setRules([
      parseFilterList(`[Adblock Plus 2.0]
||doubleclick.net^
||analytics.example^$third-party
@@||safe.doubleclick.net^`),
    ]);
    return blocker;
  }
  const page = "https://news.example.com/article";

  it("blocks listed domains and their subdomains", () => {
    const blocker = createBlocker();
    expect(blocker.shouldBlock({ url: "https://ad.doubleclick.net/x", resourceType: "script", topLevelUrl: page })).toBe(true);
    expect(blocker.shouldBlock({ url: "https://doubleclick.net/x", resourceType: "image", topLevelUrl: page })).toBe(true);
    expect(blocker.shouldBlock({ url: "https://notdoubleclick.net/x", resourceType: "image", topLevelUrl: page })).toBe(false);
  });

  it("honours exception rules", () => {
    expect(createBlocker().shouldBlock({ url: "https://safe.doubleclick.net/x", resourceType: "script", topLevelUrl: page })).toBe(false);
  });

  it("blocks third-party-only rules only from other sites", () => {
    const blocker = createBlocker();
    expect(blocker.shouldBlock({ url: "https://cdn.analytics.example/t.js", resourceType: "script", topLevelUrl: page })).toBe(true);
    expect(
      blocker.shouldBlock({ url: "https://cdn.analytics.example/t.js", resourceType: "script", topLevelUrl: "https://analytics.example/" }),
    ).toBe(false);
  });

  it("never blocks the page itself", () => {
    expect(createBlocker().shouldBlock({ url: "https://doubleclick.net/", resourceType: "mainFrame", topLevelUrl: undefined })).toBe(false);
  });

  it("respects the global switch and the site allowlist", () => {
    const request = { url: "https://ad.doubleclick.net/x", resourceType: "script", topLevelUrl: page };
    expect(createBlocker({ enabled: false }).shouldBlock(request)).toBe(false);
    expect(createBlocker({ allowlist: ["example.com"] }).shouldBlock(request)).toBe(false);
    expect(createBlocker({ allowlist: ["other.com"] }).shouldBlock(request)).toBe(true);
  });
});
