import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  Download,
  Eraser,
  Info,
  LockKeyhole,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Type,
  House,
  Cookie,
  Camera,
  Globe,
} from "lucide-react";
import type {
  BlockerStatus,
  BrowserSettings,
  ClearBrowsingDataOptions,
  CookieSiteSummary,
  ManagedPermission,
  SettingsPatch,
  SettingsSnapshot,
  SitePermission,
  WindowInfo,
} from "../../electron/shared";
import { errorMessage } from "../lib/errors";

const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "startup", label: "Homepage and startup", icon: House },
  { id: "search", label: "Search engine", icon: Search },
  { id: "downloads", label: "Downloads", icon: Download },
  { id: "privacy", label: "Privacy and security", icon: LockKeyhole },
  { id: "blocker", label: "Ad and tracker blocker", icon: Shield },
  { id: "permissions", label: "Site permissions", icon: Camera },
  { id: "cookies", label: "Cookies", icon: Cookie },
  { id: "browsing", label: "Fonts and zoom", icon: Type },
  { id: "default-browser", label: "Default browser", icon: Globe },
  { id: "clear-data", label: "Clear browsing data", icon: Eraser },
  { id: "reset", label: "Restore defaults", icon: RotateCcw },
] as const;

const PERMISSION_LABELS: Record<ManagedPermission, string> = {
  camera: "Camera",
  microphone: "Microphone",
  location: "Location",
  notifications: "Notifications",
};
const ZOOM_LEVELS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];

function formatDate(value: number | null): string {
  return value ? new Date(value).toLocaleString() : "Never";
}

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={`settings-${id}`} className="settings-section" aria-labelledby={`settings-${id}-title`}>
      <h2 id={`settings-${id}-title`}>{title}</h2>
      {description && <p className="settings-description">{description}</p>}
      <div className="settings-card">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="settings-row-control">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="switch"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

interface SettingsPageProps {
  snapshot: SettingsSnapshot;
  windowInfo: WindowInfo | null;
  onClose: () => void;
}

export function SettingsPage({ snapshot, windowInfo, onClose }: SettingsPageProps) {
  const { settings, searchEngines, effectiveDownloadDirectory } = snapshot;
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [homepage, setHomepage] = useState(settings.homepage);
  const [engineName, setEngineName] = useState("");
  const [engineUrl, setEngineUrl] = useState("");
  const [engineSuggestUrl, setEngineSuggestUrl] = useState("");
  const [blocker, setBlocker] = useState<BlockerStatus | null>(null);
  const [updatingLists, setUpdatingLists] = useState(false);
  const [allowlistInput, setAllowlistInput] = useState("");
  const [permissions, setPermissions] = useState<SitePermission[]>([]);
  const [cookieSites, setCookieSites] = useState<CookieSiteSummary[]>([]);
  const [cookieFilter, setCookieFilter] = useState("");
  const [isDefaultBrowser, setIsDefaultBrowser] = useState<boolean | null>(null);
  const [clearOptions, setClearOptions] = useState<ClearBrowsingDataOptions>({
    period: "hour",
    history: true,
    downloads: true,
    cookies: false,
    cache: true,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => setHomepage(settings.homepage), [settings.homepage]);

  const loadExtras = useCallback(async () => {
    const [status, sitePermissions, sites, isDefault] = await Promise.all([
      window.labha.getBlockerStatus(),
      window.labha.getSitePermissions(),
      window.labha.getCookieSites(),
      window.labha.getDefaultBrowserStatus().catch(() => false),
    ]);
    setBlocker(status);
    setPermissions(sitePermissions);
    setCookieSites(sites);
    setIsDefaultBrowser(isDefault);
  }, []);

  useEffect(() => {
    void loadExtras().catch((reason) => setMessage({ kind: "error", text: errorMessage(reason, "Could not load settings.") }));
  }, [loadExtras]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (success) setMessage({ kind: "ok", text: success });
    } catch (reason) {
      setMessage({ kind: "error", text: errorMessage(reason, "Could not save the setting.") });
    } finally {
      setBusy(false);
    }
  }

  const update = (patch: SettingsPatch, success?: string) => run(() => window.labha.updateSettings(patch), success);

  function saveHomepage(event: FormEvent) {
    event.preventDefault();
    void update({ homepage }, "Homepage saved.");
  }

  function addEngine(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await window.labha.addSearchEngine({
        name: engineName,
        searchUrl: engineUrl,
        ...(engineSuggestUrl.trim() ? { suggestUrl: engineSuggestUrl } : {}),
      });
      setEngineName("");
      setEngineUrl("");
      setEngineSuggestUrl("");
    }, "Search engine added.");
  }

  const filteredCookieSites = useMemo(() => {
    const filter = cookieFilter.trim().toLowerCase();
    return filter ? cookieSites.filter((site) => site.domain.includes(filter)) : cookieSites;
  }, [cookieFilter, cookieSites]);

  const setPermissionDefault = (name: ManagedPermission, value: "ask" | "block") =>
    update({ permissions: { [name]: value } as BrowserSettings["permissions"] });

  return (
    <div className="settings-page">
      <nav className="settings-nav" aria-label="Settings sections">
        <button type="button" className="panel-button ghost settings-back" onClick={onClose}>
          <ArrowLeft size={14} /> Back to browsing
        </button>
        <h1><SlidersHorizontal size={17} /> Settings</h1>
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <a key={id} href={`#settings-${id}`} className="settings-nav-link" onClick={(event) => {
            event.preventDefault();
            document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}>
            <Icon size={14} /> {label}
          </a>
        ))}
      </nav>

      <div className="settings-content">
        {message && (
          <div className={`settings-message ${message.kind}`} role={message.kind === "error" ? "alert" : "status"}>
            {message.text}
          </div>
        )}

        <Section id="appearance" title="Appearance" description="System follows your operating system's light or dark preference. Websites that support dark mode follow this too.">
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {([
              ["light", "Light", Sun],
              ["dark", "Dark", Moon],
              ["system", "System", Monitor],
            ] as const).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={settings.theme === value}
                className={settings.theme === value ? "active" : ""}
                onClick={() => void update({ theme: value })}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
        </Section>

        <Section id="startup" title="Homepage and startup">
          <form className="settings-row" onSubmit={saveHomepage}>
            <div className="settings-row-label">
              <span>Homepage</span>
              <small>Opened in new tabs and when the browser starts.</small>
            </div>
            <div className="settings-row-control wide">
              <input value={homepage} onChange={(event) => setHomepage(event.target.value)} aria-label="Homepage address" spellCheck={false} />
              <button type="submit" className="panel-button primary" disabled={busy || homepage === settings.homepage}>Save</button>
            </div>
          </form>
          <Row label="On startup">
            <select value={settings.startup} onChange={(event) => void update({ startup: event.target.value as BrowserSettings["startup"] })} aria-label="Startup behaviour">
              <option value="homepage">Open the homepage in a new tab</option>
              <option value="restore">Continue where you left off</option>
            </select>
          </Row>
        </Section>

        <Section id="search" title="Search engine" description="Text that isn't a web address is searched with the engine you choose. Queries are never sent to any other provider.">
          <Row label="Search engine used in the address bar">
            <select value={settings.searchEngineId} onChange={(event) => void update({ searchEngineId: event.target.value })} aria-label="Default search engine">
              {searchEngines.map((engine) => (
                <option key={engine.id} value={engine.id}>{engine.name}</option>
              ))}
            </select>
          </Row>
          <Row label="Show search suggestions" hint="Sends what you type to your selected search engine as you type. Never used in private windows.">
            <Toggle label="Search suggestions" checked={settings.searchSuggestions} onChange={(value) => void update({ searchSuggestions: value })} />
          </Row>
          <div className="settings-subheading">Your search engines</div>
          <div className="settings-list">
            {searchEngines.map((engine) => (
              <div className="settings-list-item" key={engine.id}>
                <div>
                  <strong>{engine.name}</strong>
                  {engine.id === settings.searchEngineId && <span className="tag">Default</span>}
                  <small>{engine.searchUrl}</small>
                </div>
                {!engine.builtIn && (
                  <button type="button" className="icon-button small" aria-label={`Remove ${engine.name}`} title="Remove" onClick={() => void run(() => window.labha.removeSearchEngine(engine.id), "Search engine removed.")}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <form className="settings-form" onSubmit={addEngine}>
            <div className="settings-subheading">Add a search engine</div>
            <input value={engineName} onChange={(event) => setEngineName(event.target.value)} placeholder="Name, e.g. Wikipedia" aria-label="Search engine name" />
            <input value={engineUrl} onChange={(event) => setEngineUrl(event.target.value)} placeholder="Search URL with %s, e.g. https://en.wikipedia.org/w/index.php?search=%s" aria-label="Search URL" spellCheck={false} />
            <input value={engineSuggestUrl} onChange={(event) => setEngineSuggestUrl(event.target.value)} placeholder="Suggestion URL with %s (optional)" aria-label="Suggestion URL" spellCheck={false} />
            <button type="submit" className="panel-button primary" disabled={busy || !engineName.trim() || !engineUrl.trim()}>Add search engine</button>
          </form>
        </Section>

        <Section id="downloads" title="Downloads">
          <Row label="Save files to" hint={effectiveDownloadDirectory}>
            <button type="button" className="panel-button" disabled={busy} onClick={() => void run(() => window.labha.chooseDownloadFolder())}>Choose folder…</button>
            {settings.downloadDirectory && (
              <button type="button" className="panel-button ghost" disabled={busy} onClick={() => void update({ downloadDirectory: "" }, "Using the system Downloads folder.")}>Use default</button>
            )}
          </Row>
        </Section>

        <Section id="privacy" title="Privacy and security">
          <Row label="Cookies" hint="Blocking third-party cookies stops many cross-site trackers. A few embedded sign-in or comment widgets may stop working.">
            <select value={settings.cookiePolicy} onChange={(event) => void update({ cookiePolicy: event.target.value as BrowserSettings["cookiePolicy"] })} aria-label="Cookie policy">
              <option value="block-third-party">Block third-party cookies</option>
              <option value="allow-all">Allow all cookies</option>
            </select>
          </Row>
          <Row label="Always use secure connections" hint="Upgrades web addresses to HTTPS. Sites that don't support HTTPS will fail to load instead of loading insecurely.">
            <Toggle label="HTTPS-only mode" checked={settings.httpsOnly} onChange={(value) => void update({ httpsOnly: value })} />
          </Row>
          <Row label='Send a "Do Not Track" request' hint="Also sends Global Privacy Control. Websites decide whether to respect it.">
            <Toggle label="Do Not Track" checked={settings.doNotTrack} onChange={(value) => void update({ doNotTrack: value })} />
          </Row>
          <div className="settings-note">
            <Info size={13} /> Websites run sandboxed and isolated from the browser. Invalid certificates are always refused, and local files can't be opened as websites.
          </div>
        </Section>

        <Section id="blocker" title="Ad and tracker blocker" description="Blocks requests to known advertising and tracking servers. Ads served from a website's own domain can't always be blocked.">
          <Row label="Block ads and trackers">
            <Toggle label="Ad and tracker blocking" checked={settings.adBlockEnabled} onChange={(value) => void update({ adBlockEnabled: value })} />
          </Row>
          {blocker && (
            <>
              <div className="stat-grid">
                <div><span className="stat-number">{blocker.totalBlocked.toLocaleString()}</span><small>requests blocked in total</small></div>
                <div><span className="stat-number">{blocker.activeRuleCount.toLocaleString()}</span><small>active blocking rules</small></div>
              </div>
              <div className="settings-subheading">Filter lists</div>
              <div className="settings-list">
                <div className="settings-list-item">
                  <div>
                    <strong>Labha built-in list</strong> <span className="tag">Always on</span>
                    <small>{blocker.builtInRuleCount} rules for well-known ad and tracking servers</small>
                  </div>
                </div>
                {blocker.lists.map((list) => (
                  <div className="settings-list-item" key={list.id}>
                    <div>
                      <strong>{list.name}</strong>
                      <small>{list.description} {list.ruleCount ? `${list.ruleCount.toLocaleString()} rules.` : "Not downloaded yet."} Last updated: {formatDate(list.updatedAt)}</small>
                      {list.lastError && <small className="error-text">Last update failed: {list.lastError}</small>}
                    </div>
                    <Toggle
                      label={`Use ${list.name}`}
                      checked={list.enabled}
                      onChange={(value) => void run(async () => {
                        const enabled = new Set(settings.enabledFilterLists);
                        if (value) enabled.add(list.id); else enabled.delete(list.id);
                        await window.labha.updateSettings({ enabledFilterLists: [...enabled] });
                        setBlocker(await window.labha.getBlockerStatus());
                      })}
                    />
                  </div>
                ))}
              </div>
              <div className="settings-actions">
                <button
                  type="button"
                  className="panel-button primary"
                  disabled={updatingLists || settings.enabledFilterLists.length === 0}
                  onClick={() => {
                    setUpdatingLists(true);
                    void run(async () => setBlocker(await window.labha.updateFilterLists()), "Filter list update finished.").finally(() => setUpdatingLists(false));
                  }}
                >
                  {updatingLists ? "Updating…" : "Update filter lists now"}
                </button>
                <small>Lists are downloaded only when you click this button, and each one is checked before it's used.</small>
              </div>
              <div className="settings-subheading">Allowlist (blocking turned off)</div>
              <form className="settings-row-control wide" onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  setBlocker(await window.labha.setSiteAllowlisted(allowlistInput, true));
                  setAllowlistInput("");
                });
              }}>
                <input value={allowlistInput} onChange={(event) => setAllowlistInput(event.target.value)} placeholder="example.com" aria-label="Website to allowlist" spellCheck={false} />
                <button type="submit" className="panel-button" disabled={busy || !allowlistInput.trim()}>Add</button>
              </form>
              <div className="settings-list">
                {blocker.allowlist.length === 0 ? (
                  <small className="muted">No sites. Blocking is on everywhere.</small>
                ) : blocker.allowlist.map((site) => (
                  <div className="settings-list-item" key={site}>
                    <strong>{site}</strong>
                    <button type="button" className="icon-button small" aria-label={`Remove ${site} from allowlist`} onClick={() => void run(async () => setBlocker(await window.labha.setSiteAllowlisted(site, false)))}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </Section>

        <Section id="permissions" title="Site permissions" description="Choose what happens when a site asks for access. Any other permissions, such as USB devices, are always refused.">
          {(Object.keys(PERMISSION_LABELS) as ManagedPermission[]).map((name) => (
            <Row key={name} label={PERMISSION_LABELS[name]}>
              <select value={settings.permissions[name]} onChange={(event) => void setPermissionDefault(name, event.target.value as "ask" | "block")} aria-label={`${PERMISSION_LABELS[name]} default`}>
                <option value="ask">Ask before allowing</option>
                <option value="block">Block</option>
              </select>
            </Row>
          ))}
          <div className="settings-subheading">Saved site decisions</div>
          <div className="settings-list">
            {permissions.length === 0 ? (
              <small className="muted">No sites have been allowed or blocked yet.</small>
            ) : permissions.map((entry) => (
              <div className="settings-list-item" key={`${entry.origin}|${entry.permission}`}>
                <div>
                  <strong>{entry.origin}</strong>
                  <small>{PERMISSION_LABELS[entry.permission]}: {entry.decision === "allow" ? "Allowed" : "Blocked"}</small>
                </div>
                <button type="button" className="icon-button small" aria-label={`Reset ${PERMISSION_LABELS[entry.permission]} for ${entry.origin}`} title="Reset" onClick={() => void run(async () => {
                  await window.labha.setSitePermission(entry.origin, entry.permission, "default");
                  setPermissions(await window.labha.getSitePermissions());
                })}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </Section>

        <Section id="cookies" title="Cookies and site data">
          <div className="settings-row-control wide">
            <input value={cookieFilter} onChange={(event) => setCookieFilter(event.target.value)} placeholder="Filter sites" aria-label="Filter sites with cookies" />
          </div>
          <div className="settings-list scroll">
            {filteredCookieSites.length === 0 ? (
              <small className="muted">No cookies stored.</small>
            ) : filteredCookieSites.map((site) => (
              <div className="settings-list-item" key={site.domain}>
                <div>
                  <strong>{site.domain}</strong>
                  <small>{site.count} cookie{site.count === 1 ? "" : "s"}</small>
                </div>
                <button type="button" className="icon-button small" aria-label={`Delete cookies for ${site.domain}`} title="Delete cookies" onClick={() => void run(async () => {
                  await window.labha.deleteCookiesForSite(site.domain);
                  setCookieSites(await window.labha.getCookieSites());
                })}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </Section>

        <Section id="browsing" title="Fonts and zoom" description="Applies to tabs opened after the change. Use Ctrl + and Ctrl − to zoom a single page, and Ctrl 0 to reset it.">
          <Row label="Font size">
            <select value={settings.fontSize} onChange={(event) => void update({ fontSize: event.target.value as BrowserSettings["fontSize"] })} aria-label="Font size">
              <option value="small">Small</option>
              <option value="medium">Medium (recommended)</option>
              <option value="large">Large</option>
              <option value="very-large">Very large</option>
            </select>
          </Row>
          <Row label="Page zoom">
            <select value={settings.defaultZoom} onChange={(event) => void update({ defaultZoom: Number(event.target.value) })} aria-label="Default page zoom">
              {ZOOM_LEVELS.map((level) => <option key={level} value={level}>{level}%</option>)}
            </select>
          </Row>
        </Section>

        <Section id="default-browser" title="Default browser">
          <Row label={isDefaultBrowser ? "Labha is your default browser" : "Labha is not your default browser"} hint="Links you open in other apps will open here.">
            <button type="button" className="panel-button primary" disabled={busy || isDefaultBrowser === true} onClick={() => void run(async () => {
              const result = await window.labha.setAsDefaultBrowser();
              setIsDefaultBrowser(result);
              if (!result) throw new Error("Your system didn't accept the change. Set the default browser in your system settings.");
            }, "Labha is now your default browser.")}>
              Make default
            </button>
          </Row>
        </Section>

        <Section id="clear-data" title="Clear browsing data">
          <Row label="Time range" hint="History and download records use this range. Cookies, site data and cache are cleared for all time.">
            <select value={clearOptions.period} onChange={(event) => setClearOptions({ ...clearOptions, period: event.target.value as ClearBrowsingDataOptions["period"] })} aria-label="Time range">
              <option value="hour">Last hour</option>
              <option value="day">Last 24 hours</option>
              <option value="week">Last 7 days</option>
              <option value="all">All time</option>
            </select>
          </Row>
          {([
            ["history", "Browsing history"],
            ["downloads", "Download history (files stay on your device)"],
            ["cookies", "Cookies and other site data (signs you out of most sites)"],
            ["cache", "Cached images and files"],
          ] as const).map(([key, label]) => (
            <label className="check-row" key={key}>
              <input type="checkbox" checked={clearOptions[key]} onChange={(event) => setClearOptions({ ...clearOptions, [key]: event.target.checked })} />
              {label}
            </label>
          ))}
          <div className="settings-actions">
            <button
              type="button"
              className="panel-button danger"
              disabled={busy || !(clearOptions.history || clearOptions.downloads || clearOptions.cookies || clearOptions.cache)}
              onClick={() => void run(async () => {
                await window.labha.clearBrowsingData(clearOptions);
                setCookieSites(await window.labha.getCookieSites());
              }, "Browsing data cleared.")}
            >
              <Eraser size={13} /> Clear data
            </button>
          </div>
        </Section>

        <Section id="reset" title="Restore defaults" description="Resets every setting, including your search engines and allowlist. Bookmarks, history, cookies and saved site permissions are not affected.">
          <div className="settings-actions">
            <button type="button" className="panel-button danger" disabled={busy} onClick={() => {
              if (window.confirm("Restore all settings to their defaults?")) {
                void run(async () => {
                  await window.labha.resetSettings();
                  setBlocker(await window.labha.getBlockerStatus());
                }, "Settings restored to defaults.");
              }
            }}>
              <RotateCcw size={13} /> Restore default settings
            </button>
          </div>
        </Section>

        {windowInfo && (
          <p className="settings-about">
            Labha Browser {windowInfo.appVersion} · Electron {windowInfo.electronVersion} · Chromium {windowInfo.chromiumVersion}
          </p>
        )}
      </div>
    </div>
  );
}
