import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Cookie,
  Info,
  LockKeyhole,
  LockOpen,
  MapPin,
  Bell,
  Mic,
  Settings,
  Shield,
  X,
} from "lucide-react";
import type { ManagedPermission, SiteProtectionInfo } from "../../electron/shared";
import { errorMessage } from "../lib/errors";

const PERMISSION_LABELS: Record<ManagedPermission, { label: string; icon: typeof Camera }> = {
  camera: { label: "Camera", icon: Camera },
  microphone: { label: "Microphone", icon: Mic },
  location: { label: "Location", icon: MapPin },
  notifications: { label: "Notifications", icon: Bell },
};

interface ProtectionPanelProps {
  tabId: string | undefined;
  tabUrl: string;
  blockedCount: number;
  isPrivate: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

export function ProtectionPanel({ tabId, tabUrl, blockedCount, isPrivate, onClose, onOpenSettings }: ProtectionPanelProps) {
  const [info, setInfo] = useState<SiteProtectionInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!tabId) {
      setInfo(null);
      return;
    }
    try {
      setInfo(await window.labha.getSiteProtection(tabId));
    } catch (reason) {
      setError(errorMessage(reason, "Could not read site information."));
    }
  }, [tabId]);

  useEffect(() => {
    void refresh();
  }, [refresh, tabUrl, blockedCount]);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(errorMessage(reason, fallback));
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="side-panel" aria-label="Site protection">
      <div className="panel-header">
        <div className="panel-title"><Shield size={15} /> Site protection</div>
        <button type="button" className="icon-button small" onClick={onClose} aria-label="Close site protection" title="Close">
          <X size={14} />
        </button>
      </div>
      {error && <div className="panel-error" role="alert">{error}</div>}
      <div className="panel-body">
        {!info ? (
          <div className="panel-empty">Open a website to see its protection details.</div>
        ) : (
          <>
            <div className="panel-card">
              <div className="site-heading">
                <span className={`site-lock${info.isSecure ? " secure" : " insecure"}`}>
                  {info.isSecure ? <LockKeyhole size={15} /> : <LockOpen size={15} />}
                </span>
                <div>
                  <div className="site-name">{info.site}</div>
                  <div className="panel-item-meta">
                    {info.isSecure ? "Connection is secure (HTTPS)" : "Connection is not secure — don’t enter passwords or payment details"}
                  </div>
                </div>
              </div>
            </div>

            <div className="panel-card">
              <div className="panel-card-title">Ad and tracker blocking</div>
              <div className="stat-row">
                <span className="stat-number">{info.blockedCount}</span>
                <span className="panel-item-meta">requests blocked on this page</span>
              </div>
              {!info.blockerEnabled ? (
                <div className="panel-item-meta">Blocking is turned off for all sites in Settings.</div>
              ) : (
                <label className="toggle-row">
                  <span>
                    Protection on {info.site}
                    <small>{info.allowlisted ? "Off — this site is on your allowlist" : "On"}</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={!info.allowlisted}
                    disabled={busy}
                    onChange={(event) =>
                      void run(
                        () => window.labha.setSiteAllowlisted(info.site, !event.target.checked),
                        "Could not change protection for this site.",
                      )
                    }
                  />
                </label>
              )}
              {info.blockerEnabled && (
                <div className="panel-item-meta">Reload the page to apply changes.</div>
              )}
            </div>

            <div className="panel-card">
              <div className="panel-card-title">Cookies</div>
              <div className="panel-card-row spread">
                <span className="panel-item-meta">
                  <Cookie size={13} /> {info.cookieCount} cookie{info.cookieCount === 1 ? "" : "s"} stored for {info.site}
                </span>
                <button
                  type="button"
                  className="panel-button danger"
                  disabled={busy || info.cookieCount === 0}
                  onClick={() =>
                    void run(() => window.labha.deleteCookiesForSite(info.site), "Could not delete cookies.")
                  }
                >
                  Delete
                </button>
              </div>
            </div>

            <div className="panel-card">
              <div className="panel-card-title">Permissions for {new URL(info.origin).host}</div>
              {info.permissions.length === 0 ? (
                <div className="panel-item-meta">This site hasn’t been given or refused any permissions.</div>
              ) : (
                info.permissions.map((entry) => {
                  const { label, icon: Icon } = PERMISSION_LABELS[entry.permission];
                  return (
                    <div className="panel-card-row spread" key={entry.permission}>
                      <span className="permission-label"><Icon size={13} /> {label}</span>
                      <select
                        value={entry.decision}
                        disabled={busy}
                        aria-label={`${label} permission`}
                        onChange={(event) =>
                          void run(
                            () =>
                              window.labha.setSitePermission(
                                info.origin,
                                entry.permission,
                                event.target.value as "allow" | "block" | "default",
                              ),
                            "Could not change the permission.",
                          )
                        }
                      >
                        <option value="allow">Allow</option>
                        <option value="block">Block</option>
                        <option value="default">Ask (reset)</option>
                      </select>
                    </div>
                  );
                })
              )}
            </div>

            {isPrivate && (
              <div className="panel-note">
                <Info size={13} /> Private window: cookies and permissions for this site are deleted when you close all private windows.
              </div>
            )}
          </>
        )}
        <button type="button" className="panel-button ghost" onClick={onOpenSettings}>
          <Settings size={13} /> Privacy and security settings
        </button>
      </div>
    </aside>
  );
}
