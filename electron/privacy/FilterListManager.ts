import fs from "node:fs";
import path from "node:path";
import { session as electronSession } from "electron";
import type { FilterListInfo } from "../shared";
import { BUILT_IN_FILTER_LIST } from "./builtInFilterList";
import type { ContentBlocker } from "./ContentBlocker";
import {
  countRules,
  MAX_FILTER_LIST_BYTES,
  parseFilterList,
  validateFilterListText,
  type ParsedFilterList,
} from "./filterList";

export interface FilterListSource {
  id: string;
  name: string;
  description: string;
  url: string;
}

export const FILTER_LIST_SOURCES: readonly FilterListSource[] = [
  {
    id: "easylist",
    name: "EasyList",
    description: "Blocks advertising networks.",
    url: "https://easylist.to/easylist/easylist.txt",
  },
  {
    id: "easyprivacy",
    name: "EasyPrivacy",
    description: "Blocks tracking and analytics services.",
    url: "https://easylist.to/easylist/easyprivacy.txt",
  },
  {
    id: "peter-lowe",
    name: "Peter Lowe's list",
    description: "Blocks known ad and tracking servers.",
    url: "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext",
  },
];

interface StoredListMeta {
  ruleCount: number;
  updatedAt: number | null;
  lastError?: string;
}

const DOWNLOAD_TIMEOUT_MS = 30_000;

/**
 * Loads, stores and updates the maintained filter lists. Lists are only
 * downloaded when the user asks for an update; a download replaces the stored
 * copy only after it has been validated.
 */
export class FilterListManager {
  private readonly builtIn: ParsedFilterList = parseFilterList(BUILT_IN_FILTER_LIST);
  private readonly loaded = new Map<string, ParsedFilterList>();
  private meta: Record<string, StoredListMeta> = {};
  private updating: Promise<void> | null = null;

  constructor(
    private readonly directory: string,
    private readonly blocker: ContentBlocker,
    private readonly getEnabledListIds: () => readonly string[],
  ) {
    fs.mkdirSync(directory, { recursive: true });
    this.meta = this.readMeta();
    for (const source of FILTER_LIST_SOURCES) {
      const file = this.listPath(source.id);
      if (!fs.existsSync(file)) continue;
      try {
        this.loaded.set(source.id, parseFilterList(fs.readFileSync(file, "utf8")));
      } catch (error) {
        console.error(`Could not read stored filter list ${source.id}`, error);
      }
    }
    this.applyRules();
  }

  get builtInRuleCount(): number {
    return countRules(this.builtIn);
  }

  /** Rebuilds the active rule set from the built-in list and every enabled list. */
  applyRules(): void {
    const enabled = new Set(this.getEnabledListIds());
    const lists = [this.builtIn];
    for (const [id, list] of this.loaded) {
      if (enabled.has(id)) lists.push(list);
    }
    this.blocker.setRules(lists);
  }

  getLists(): FilterListInfo[] {
    const enabled = new Set(this.getEnabledListIds());
    return FILTER_LIST_SOURCES.map((source) => {
      const meta = this.meta[source.id];
      const list = this.loaded.get(source.id);
      return {
        ...source,
        enabled: enabled.has(source.id),
        ruleCount: list ? countRules(list) : 0,
        updatedAt: meta?.updatedAt ?? null,
        ...(meta?.lastError ? { lastError: meta.lastError } : {}),
      };
    });
  }

  /** Downloads every enabled list. Failed lists keep their previous copy. */
  async updateEnabledLists(): Promise<void> {
    if (this.updating) return this.updating;
    const enabled = new Set(this.getEnabledListIds());
    const sources = FILTER_LIST_SOURCES.filter((source) => enabled.has(source.id));
    this.updating = (async () => {
      const downloadSession = electronSession.fromPartition("labha-filter-updates", { cache: false });
      await Promise.all(sources.map((source) => this.updateList(source, downloadSession)));
      this.writeMeta();
      this.applyRules();
    })().finally(() => {
      this.updating = null;
    });
    return this.updating;
  }

  private async updateList(source: FilterListSource, downloadSession: Electron.Session): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
    try {
      const response = await downloadSession.fetch(source.url, {
        signal: controller.signal,
        credentials: "omit",
        redirect: "follow",
      });
      if (!response.ok) throw new Error(`The server responded with status ${response.status}.`);
      const finalUrl = new URL(response.url || source.url);
      if (finalUrl.protocol !== "https:") throw new Error("Filter lists must be downloaded over HTTPS.");
      const declaredLength = Number(response.headers.get("content-length") ?? 0);
      if (declaredLength > MAX_FILTER_LIST_BYTES) throw new Error("The filter list is too large.");

      const buffer = Buffer.from(await response.arrayBuffer());
      const text = buffer.toString("utf8");
      const parsed = validateFilterListText(text, buffer.byteLength);

      const target = this.listPath(source.id);
      const temporary = `${target}.download`;
      fs.writeFileSync(temporary, text, "utf8");
      fs.renameSync(temporary, target);
      this.loaded.set(source.id, parsed);
      this.meta[source.id] = { ruleCount: countRules(parsed), updatedAt: Date.now() };
    } catch (error) {
      const message =
        error instanceof Error && error.name === "AbortError"
          ? "The download timed out."
          : error instanceof Error
            ? error.message
            : "The download failed.";
      this.meta[source.id] = { ...(this.meta[source.id] ?? { ruleCount: 0, updatedAt: null }), lastError: message };
    } finally {
      clearTimeout(timer);
    }
  }

  private listPath(id: string): string {
    return path.join(this.directory, `${id}.txt`);
  }

  private readMeta(): Record<string, StoredListMeta> {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(this.directory, "meta.json"), "utf8")) as unknown;
      if (!raw || typeof raw !== "object") return {};
      const result: Record<string, StoredListMeta> = {};
      for (const source of FILTER_LIST_SOURCES) {
        const entry = (raw as Record<string, Partial<StoredListMeta>>)[source.id];
        if (!entry) continue;
        result[source.id] = {
          ruleCount: typeof entry.ruleCount === "number" ? entry.ruleCount : 0,
          updatedAt: typeof entry.updatedAt === "number" ? entry.updatedAt : null,
          ...(typeof entry.lastError === "string" ? { lastError: entry.lastError.slice(0, 200) } : {}),
        };
      }
      return result;
    } catch {
      return {};
    }
  }

  private writeMeta(): void {
    const target = path.join(this.directory, "meta.json");
    fs.writeFileSync(`${target}.tmp`, JSON.stringify(this.meta, null, 2), "utf8");
    fs.renameSync(`${target}.tmp`, target);
  }
}
