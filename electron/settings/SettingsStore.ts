import fs from "node:fs";
import path from "node:path";
import type { BrowserSettings, SearchEngine, SettingsPatch } from "../shared";
import { createCustomSearchEngine } from "../search/searchEngines";
import {
  addCustomSearchEngine,
  applySettingsPatch,
  createDefaultSettings,
  removeCustomSearchEngine,
  sanitizeSettings,
  setSiteAllowlisted,
} from "./settings";

type Listener = (settings: BrowserSettings, previous: BrowserSettings) => void;

/**
 * Keeps the user's settings in a JSON file on their device. Writes go to a
 * temporary file that is then renamed, so a crash cannot leave a half-written
 * settings file behind. A damaged file is set aside and defaults are used.
 */
export class SettingsStore {
  private settings: BrowserSettings;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly filename: string) {
    this.settings = this.load();
  }

  get(): BrowserSettings {
    return structuredClone(this.settings);
  }

  /** Read-only access for hot paths such as request filtering. */
  peek(): Readonly<BrowserSettings> {
    return this.settings;
  }

  update(patch: SettingsPatch): BrowserSettings {
    return this.commit(applySettingsPatch(this.settings, patch));
  }

  /** Sets the download folder; only the main process can choose a folder. */
  setDownloadDirectory(directory: string): BrowserSettings {
    return this.commit(applySettingsPatch(this.settings, { downloadDirectory: directory }));
  }

  addSearchEngine(input: { name: string; searchUrl: string; suggestUrl?: string }): SearchEngine {
    const engine = createCustomSearchEngine(input, this.settings.customSearchEngines);
    this.commit(addCustomSearchEngine(this.settings, engine));
    return engine;
  }

  removeSearchEngine(id: string): BrowserSettings {
    return this.commit(removeCustomSearchEngine(this.settings, id));
  }

  setSiteAllowlisted(site: string, allowlisted: boolean): BrowserSettings {
    return this.commit(setSiteAllowlisted(this.settings, site, allowlisted));
  }

  reset(): BrowserSettings {
    return this.commit(createDefaultSettings());
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private commit(next: BrowserSettings): BrowserSettings {
    const previous = this.settings;
    this.settings = next;
    this.save();
    for (const listener of this.listeners) listener(this.get(), previous);
    return this.get();
  }

  private load(): BrowserSettings {
    if (!fs.existsSync(this.filename)) return createDefaultSettings();
    try {
      return sanitizeSettings(JSON.parse(fs.readFileSync(this.filename, "utf8")));
    } catch (error) {
      console.error("Settings file is damaged; using default settings.", error);
      try {
        fs.renameSync(this.filename, `${this.filename}.damaged-${Date.now()}`);
      } catch {
        // Ignore: the next save will overwrite the file.
      }
      return createDefaultSettings();
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.filename), { recursive: true });
    const temporary = `${this.filename}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(this.settings, null, 2), "utf8");
    fs.renameSync(temporary, this.filename);
  }
}
