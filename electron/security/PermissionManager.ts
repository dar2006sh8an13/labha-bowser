import { BrowserWindow, dialog, type Session, type WebContents } from "electron";
import type { BrowserSettings, ManagedPermission, SitePermission } from "../shared";
import type { BrowserDatabase } from "../storage/BrowserDatabase";

/** Permissions every site gets without asking, because they are harmless or user-initiated. */
const ALWAYS_ALLOWED = new Set(["fullscreen", "clipboard-sanitized-write"]);

const PERMISSION_LABELS: Record<ManagedPermission, string> = {
  camera: "use your camera",
  microphone: "use your microphone",
  location: "know your location",
  notifications: "show notifications",
};

type Decision = "allow" | "block";

interface PermissionContext {
  isPrivate: boolean;
  /** Private decisions live only in memory and are dropped with the private session. */
  privateDecisions: Map<string, Decision>;
}

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/** Maps a Chromium permission request to the permissions users manage in Settings. */
export function toManagedPermissions(
  permission: string,
  mediaTypes: readonly string[] | undefined,
): ManagedPermission[] | null {
  switch (permission) {
    case "media": {
      const types = mediaTypes?.length ? mediaTypes : ["audio", "video"];
      const result: ManagedPermission[] = [];
      if (types.includes("video")) result.push("camera");
      if (types.includes("audio")) result.push("microphone");
      return result.length ? result : null;
    }
    case "geolocation":
      return ["location"];
    case "notifications":
      return ["notifications"];
    default:
      return null;
  }
}

/**
 * Controls what websites may access. Camera, microphone, location and
 * notifications follow the user's choices; every other permission is denied
 * by default. The handlers are installed on each browsing session, normal and
 * private, so the policy applies to the session the tabs actually use.
 */
export class PermissionManager {
  private readonly contexts = new WeakMap<Session, PermissionContext>();
  private readonly pendingPrompts = new Map<string, Promise<boolean>>();

  constructor(
    private readonly database: BrowserDatabase,
    private readonly getSettings: () => Readonly<BrowserSettings>,
    private readonly isTabContents: (contents: WebContents) => boolean,
    private readonly findWindow: (contents: WebContents) => BrowserWindow | null,
  ) {}

  attach(session: Session, isPrivate: boolean): void {
    this.contexts.set(session, { isPrivate, privateDecisions: new Map() });

    session.setPermissionRequestHandler((contents, permission, callback, details) => {
      if (!this.isTabContents(contents)) {
        callback(false);
        return;
      }
      if (ALWAYS_ALLOWED.has(permission)) {
        callback(true);
        return;
      }
      const mediaTypes = "mediaTypes" in details ? details.mediaTypes : undefined;
      const managed = toManagedPermissions(permission, mediaTypes);
      const origin = originOf(details.requestingUrl);
      if (!managed || !origin) {
        callback(false);
        return;
      }
      void this.decide(session, contents, origin, managed).then(callback, () => callback(false));
    });

    session.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
      if (ALWAYS_ALLOWED.has(permission)) return true;
      if (contents && !this.isTabContents(contents)) return false;
      const mediaType = details.mediaType && details.mediaType !== "unknown" ? [details.mediaType] : undefined;
      const managed = toManagedPermissions(permission, mediaType);
      const origin = originOf(details.requestingUrl ?? requestingOrigin);
      if (!managed || !origin) return false;
      return managed.every((name) => this.storedDecision(session, origin, name) === "allow");
    });

    // USB, HID, serial and Bluetooth device access is never granted.
    session.setDevicePermissionHandler(() => false);
  }

  getSitePermissions(): SitePermission[] {
    return this.database.getSitePermissions();
  }

  getSitePermissionsFor(session: Session, origin: string): SitePermission[] {
    const context = this.contexts.get(session);
    if (context?.isPrivate) {
      const result: SitePermission[] = [];
      for (const [key, decision] of context.privateDecisions) {
        const [keyOrigin, permission] = key.split("|");
        if (keyOrigin === origin) {
          result.push({ origin, permission: permission as ManagedPermission, decision, updatedAt: Date.now() });
        }
      }
      return result;
    }
    return this.database.getSitePermissions().filter((entry) => entry.origin === origin);
  }

  setSitePermission(
    session: Session,
    origin: string,
    permission: ManagedPermission,
    decision: Decision | "default",
  ): void {
    const context = this.contexts.get(session);
    if (context?.isPrivate) {
      const key = `${origin}|${permission}`;
      if (decision === "default") context.privateDecisions.delete(key);
      else context.privateDecisions.set(key, decision);
      return;
    }
    this.database.setSitePermission(origin, permission, decision);
  }

  private storedDecision(session: Session, origin: string, permission: ManagedPermission): Decision | null {
    const stored = this.database.getSitePermission(origin, permission);
    const context = this.contexts.get(session);
    if (context?.isPrivate) {
      // Private windows respect sites the user blocked, but do not inherit
      // permissions they allowed in normal windows.
      if (stored === "block") return "block";
      return context.privateDecisions.get(`${origin}|${permission}`) ?? null;
    }
    return stored;
  }

  private async decide(
    session: Session,
    contents: WebContents,
    origin: string,
    permissions: ManagedPermission[],
  ): Promise<boolean> {
    const settings = this.getSettings();
    const decisions = permissions.map((name) => this.storedDecision(session, origin, name));
    if (decisions.includes("block")) return false;
    if (decisions.every((decision) => decision === "allow")) return true;
    const undecided = permissions.filter((_name, index) => decisions[index] !== "allow");
    if (undecided.some((name) => settings.permissions[name] === "block")) return false;

    const key = `${session.storagePath ?? "memory"}|${origin}|${undecided.join(",")}`;
    const pending = this.pendingPrompts.get(key);
    if (pending) return pending;
    const prompt = this.prompt(session, contents, origin, undecided).finally(() => {
      this.pendingPrompts.delete(key);
    });
    this.pendingPrompts.set(key, prompt);
    return prompt;
  }

  private async prompt(
    session: Session,
    contents: WebContents,
    origin: string,
    permissions: ManagedPermission[],
  ): Promise<boolean> {
    const parent = this.findWindow(contents) ?? BrowserWindow.getFocusedWindow();
    const host = new URL(origin).host;
    const what = permissions.map((name) => PERMISSION_LABELS[name]);
    const message = `${host} wants to ${what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what.at(-1)}` : what[0]}`;
    const isPrivate = this.contexts.get(session)?.isPrivate ?? false;

    const options: Electron.MessageBoxOptions = {
      type: "question",
      title: "Site permission",
      message,
      detail: isPrivate
        ? "This choice is forgotten when you close all private windows."
        : "You can change this later in Settings → Site permissions.",
      buttons: ["Allow", "Block"],
      defaultId: 1,
      cancelId: 1,
      checkboxLabel: "Remember this decision for this site",
      checkboxChecked: true,
      noLink: true,
    };
    const result = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options);
    if (contents.isDestroyed()) return false;
    const decision: Decision = result.response === 0 ? "allow" : "block";
    if (result.checkboxChecked) {
      for (const permission of permissions) {
        this.setSitePermission(session, origin, permission, decision);
      }
    }
    return decision === "allow";
  }
}
