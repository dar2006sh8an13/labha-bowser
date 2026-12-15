import type { ParsedFilterList } from "./filterList";
import { getSiteForUrl, hostnameSuffixes, isThirdPartyRequest } from "./site";

export interface BlockerPolicy {
  enabled: boolean;
  allowlist: readonly string[];
}

export interface BlockRequest {
  url: string;
  resourceType: string;
  /** URL of the top-level page the request was made from. */
  topLevelUrl?: string;
}

/**
 * Decides whether a network request should be blocked. The rules come from
 * the built-in list plus any maintained lists the user has downloaded.
 */
export class ContentBlocker {
  private blocked = new Set<string>();
  private blockedThirdParty = new Set<string>();
  private allowed = new Set<string>();

  constructor(private readonly getPolicy: () => BlockerPolicy) {}

  setRules(lists: readonly ParsedFilterList[]): void {
    const blocked = new Set<string>();
    const blockedThirdParty = new Set<string>();
    const allowed = new Set<string>();
    for (const list of lists) {
      for (const domain of list.blocked) blocked.add(domain);
      for (const domain of list.blockedThirdParty) blockedThirdParty.add(domain);
      for (const domain of list.allowed) allowed.add(domain);
    }
    for (const domain of blocked) blockedThirdParty.delete(domain);
    this.blocked = blocked;
    this.blockedThirdParty = blockedThirdParty;
    this.allowed = allowed;
  }

  get ruleCount(): number {
    return this.blocked.size + this.blockedThirdParty.size + this.allowed.size;
  }

  isSiteAllowlisted(pageUrl: string | undefined): boolean {
    if (!pageUrl) return false;
    const site = getSiteForUrl(pageUrl);
    return site !== null && this.getPolicy().allowlist.includes(site);
  }

  shouldBlock(request: BlockRequest): boolean {
    const policy = this.getPolicy();
    if (!policy.enabled) return false;
    // Never block the page the user asked to open, only what it loads.
    if (request.resourceType === "mainFrame") return false;

    let hostname: string;
    try {
      const url = new URL(request.url);
      if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return false;
      hostname = url.hostname;
    } catch {
      return false;
    }
    if (this.isSiteAllowlisted(request.topLevelUrl)) return false;

    const suffixes = [...hostnameSuffixes(hostname)];
    if (suffixes.some((suffix) => this.allowed.has(suffix))) return false;
    if (suffixes.some((suffix) => this.blocked.has(suffix))) return true;
    if (suffixes.some((suffix) => this.blockedThirdParty.has(suffix))) {
      return isThirdPartyRequest(request.url, request.topLevelUrl);
    }
    return false;
  }
}
