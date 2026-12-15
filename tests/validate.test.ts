import { describe, expect, it } from "vitest";
import {
  expectBookmarkInput,
  expectBounds,
  expectClearDataOptions,
  expectId,
  expectOrigin,
  expectSettingsPatch,
  expectString,
  isTrustedAppUrl,
} from "../electron/security/validate";

describe("IPC validators", () => {
  it("accepts valid values", () => {
    expect(expectId("3b1f2c4d-aaaa-bbbb-cccc-123456789abc")).toBe("3b1f2c4d-aaaa-bbbb-cccc-123456789abc");
    expect(expectBounds({ x: 0, y: 112, width: 800, height: 600 })).toEqual({ x: 0, y: 112, width: 800, height: 600 });
    expect(expectBookmarkInput({ title: "Docs", url: "example.com", folderId: null })).toEqual({
      title: "Docs",
      url: "example.com",
      folderId: null,
    });
    expect(expectOrigin("https://meet.example.com")).toBe("https://meet.example.com");
    expect(expectClearDataOptions({ period: "day", history: true, downloads: false, cookies: false, cache: true }).period).toBe("day");
  });

  it("rejects wrong types, oversized values and injection attempts", () => {
    expect(() => expectString(42, "address")).toThrow("must be text");
    expect(() => expectString("x".repeat(5000), "address")).toThrow("too long");
    expect(() => expectId("../../etc/passwd")).toThrow("not valid");
    expect(() => expectId({ toString: () => "id" })).toThrow();
    expect(() => expectBounds({ x: Number.NaN, y: 0, width: 1, height: 1 })).toThrow();
    expect(() => expectBounds([0, 0, 1, 1])).toThrow();
    expect(() => expectOrigin("https://example.com/path")).toThrow();
    expect(() => expectOrigin("file:///etc")).toThrow();
    expect(() => expectClearDataOptions({ period: "year", history: true, downloads: true, cookies: true, cache: true })).toThrow();
    expect(() => expectSettingsPatch({ homepage: { toString: "x" } })).toThrow();
    expect(() => expectSettingsPatch("theme=dark")).toThrow();
  });
});

describe("isTrustedAppUrl", () => {
  it("trusts only the dev server origin in development", () => {
    const options = { devServerUrl: "http://127.0.0.1:5173", appIndexPath: "/app/dist/index.html" };
    expect(isTrustedAppUrl("http://127.0.0.1:5173/", options)).toBe(true);
    expect(isTrustedAppUrl("http://127.0.0.1:5174/", options)).toBe(false);
    expect(isTrustedAppUrl("https://evil.example/", options)).toBe(false);
  });

  it("trusts only the bundled index.html in production", () => {
    const options = { appIndexPath: "/opt/labha/resources/app/dist/index.html" };
    expect(isTrustedAppUrl("file:///opt/labha/resources/app/dist/index.html", options)).toBe(true);
    expect(isTrustedAppUrl("file:///home/user/Downloads/index.html", options)).toBe(false);
    expect(isTrustedAppUrl("https://example.com/dist/index.html", options)).toBe(false);
  });
});
