import { isValidHostname } from "./site";

/**
 * Domain-level rules extracted from an Adblock Plus style list (EasyList,
 * EasyPrivacy) or a hosts / plain domain list (Peter Lowe's list).
 *
 * Only rules that block or allow a whole domain are used, because those can be
 * enforced reliably at the network level. Cosmetic rules, path rules and rules
 * limited to particular sites are skipped: skipping a rule can only let an ad
 * through, whereas misreading one could break a website.
 */
export interface ParsedFilterList {
  /** Domains blocked wherever they are requested from. */
  blocked: string[];
  /** Domains blocked only when loaded by a different site. */
  blockedThirdParty: string[];
  /** Exception domains that are never blocked. */
  allowed: string[];
}

export const MAX_FILTER_LIST_BYTES = 15 * 1024 * 1024;
export const MIN_FILTER_LIST_RULES = 20;

const HOSTS_ADDRESSES = new Set(["0.0.0.0", "127.0.0.1", "::", "::1", "::0"]);
const IGNORED_HOSTS = new Set(["localhost", "localhost.localdomain", "local", "broadcasthost", "0.0.0.0", "ip6-localhost", "ip6-loopback"]);
const BLOCKING_OPTIONS_ALLOWED = new Set(["third-party", "3p", "important", "all"]);

function isUsableDomain(value: string): boolean {
  return value.includes(".") && isValidHostname(value) && !IGNORED_HOSTS.has(value);
}

function parseNetworkRule(
  line: string,
): { kind: "block" | "block-third-party" | "allow"; domain: string } | null {
  const isException = line.startsWith("@@");
  const rule = isException ? line.slice(2) : line;
  const match = /^\|\|([a-z0-9.-]+)\^(?:\$(.*))?$/i.exec(rule);
  if (!match) return null;
  const domain = match[1].toLowerCase();
  if (!isUsableDomain(domain)) return null;
  const options = match[2]
    ? match[2].split(",").map((option) => option.trim().toLowerCase()).filter(Boolean)
    : [];

  if (isException) {
    // Exceptions limited to particular sites cannot be expressed at the
    // domain level, and treating them as global would unblock trackers.
    if (options.some((option) => option.startsWith("domain=") || option.startsWith("from="))) {
      return null;
    }
    return { kind: "allow", domain };
  }

  if (options.some((option) => !BLOCKING_OPTIONS_ALLOWED.has(option))) return null;
  const thirdPartyOnly = options.includes("third-party") || options.includes("3p");
  return { kind: thirdPartyOnly ? "block-third-party" : "block", domain };
}

export function parseFilterList(text: string): ParsedFilterList {
  const blocked = new Set<string>();
  const blockedThirdParty = new Set<string>();
  const allowed = new Set<string>();
  const isAdblockFormat = /^\s*\[adblock/i.test(text.slice(0, 200));

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("!") || line.startsWith("[")) continue;

    if (line.startsWith("||") || line.startsWith("@@")) {
      const rule = parseNetworkRule(line);
      if (!rule) continue;
      if (rule.kind === "allow") allowed.add(rule.domain);
      else if (rule.kind === "block-third-party") blockedThirdParty.add(rule.domain);
      else blocked.add(rule.domain);
      continue;
    }

    if (isAdblockFormat || line.startsWith("#")) continue;

    // hosts format ("0.0.0.0 ads.example.com # comment") or a plain domain per line.
    const parts = line.replace(/#.*$/, "").trim().split(/\s+/);
    const candidate =
      parts.length >= 2 && HOSTS_ADDRESSES.has(parts[0]) ? parts[1] : parts.length === 1 ? parts[0] : "";
    const domain = candidate.toLowerCase();
    if (isUsableDomain(domain)) blocked.add(domain);
  }

  for (const domain of blocked) blockedThirdParty.delete(domain);
  return {
    blocked: [...blocked],
    blockedThirdParty: [...blockedThirdParty],
    allowed: [...allowed],
  };
}

export function countRules(list: ParsedFilterList): number {
  return list.blocked.length + list.blockedThirdParty.length + list.allowed.length;
}

/**
 * Checks a downloaded filter list before it replaces the current copy. It
 * must be a reasonably sized plain-text list that yields a sensible number of
 * rules; error pages, binary files and truncated downloads are rejected.
 */
export function validateFilterListText(text: string, byteLength = Buffer.byteLength(text)): ParsedFilterList {
  if (byteLength === 0 || !text.trim()) throw new Error("The downloaded filter list is empty.");
  if (byteLength > MAX_FILTER_LIST_BYTES) throw new Error("The downloaded filter list is too large.");
  if (text.includes("\u0000")) throw new Error("The downloaded filter list is not a text file.");
  const head = text.slice(0, 512).toLowerCase();
  if (head.includes("<!doctype") || head.includes("<html")) {
    throw new Error("The server returned a web page instead of a filter list.");
  }
  const parsed = parseFilterList(text);
  if (countRules(parsed) < MIN_FILTER_LIST_RULES) {
    throw new Error("The downloaded filter list contains too few usable rules.");
  }
  return parsed;
}
