import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../electron/settings/settings";

const { createdViews } = vi.hoisted(() => ({
  createdViews: [] as Array<{
    webContents: EventEmitter & {
      loadURL: ReturnType<typeof vi.fn>;
      reload: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
      getTitle: ReturnType<typeof vi.fn>;
      isDestroyed: ReturnType<typeof vi.fn>;
      isCurrentlyAudible: ReturnType<typeof vi.fn>;
      setZoomFactor: ReturnType<typeof vi.fn>;
      getZoomFactor: ReturnType<typeof vi.fn>;
      setWindowOpenHandler: ReturnType<typeof vi.fn>;
      navigationHistory: {
        canGoBack: ReturnType<typeof vi.fn>;
        canGoForward: ReturnType<typeof vi.fn>;
        goBack: ReturnType<typeof vi.fn>;
        goForward: ReturnType<typeof vi.fn>;
      };
    };
    setBounds: ReturnType<typeof vi.fn>;
    setVisible: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock("electron", () => {
  class MockWebContentsView {
    webContents: (typeof createdViews)[number]["webContents"];
    setBounds = vi.fn();
    setVisible = vi.fn();

    constructor() {
      const wc = Object.assign(new EventEmitter(), {
        loadURL: vi.fn(async () => {
          wc.emit("did-stop-loading");
        }),
        reload: vi.fn(),
        stop: vi.fn(),
        close: vi.fn(() => {
          wc.isDestroyed.mockReturnValue(true);
        }),
        getTitle: vi.fn(() => "Example"),
        isDestroyed: vi.fn(() => false),
        isCurrentlyAudible: vi.fn(() => false),
        setZoomFactor: vi.fn(),
        getZoomFactor: vi.fn(() => 1),
        setWindowOpenHandler: vi.fn(),
        navigationHistory: {
          canGoBack: vi.fn(() => false),
          canGoForward: vi.fn(() => false),
          goBack: vi.fn(),
          goForward: vi.fn(),
        },
      });
      this.webContents = wc;
      createdViews.push(this);
    }
  }

  return {
    WebContentsView: MockWebContentsView,
  };
});

import { BrowserTabs } from "../electron/browser/BrowserTabs";

function createMockWindow() {
  const children: unknown[] = [];
  return {
    isDestroyed: () => false,
    webContents: Object.assign(new EventEmitter(), {
      focus: vi.fn(),
      send: vi.fn(),
    }),
    contentView: {
      children,
      addChildView: vi.fn((view: unknown) => {
        if (!children.includes(view)) children.push(view);
      }),
      removeChildView: vi.fn((view: unknown) => {
        const idx = children.indexOf(view);
        if (idx >= 0) children.splice(idx, 1);
      }),
    },
  };
}

describe("BrowserTabs performance & lifecycle", () => {
  it("defers WebContentsView creation for suspended restored tabs and wakes them on activation", async () => {
    createdViews.length = 0;
    const window = createMockWindow();
    const tabs = new BrowserTabs({
      window: window as never,
      session: {} as never,
      isPrivate: false,
      onChange: () => undefined,
      getSettings: () => DEFAULT_SETTINGS,
      onOpenPrivateWindow: () => undefined,
      onOpenSettings: () => undefined,
    });

    tabs.createTab("https://example.com/1", { activate: true });
    for (let i = 2; i <= 15; i += 1) {
      tabs.createTab(`https://example.com/${i}`, { activate: false, suspend: true });
    }

    const state = tabs.getState();
    expect(state.tabs).toHaveLength(15);
    expect(createdViews).toHaveLength(1);
    expect(state.tabs[0]?.isSuspended).toBe(false);
    expect(state.tabs[1]?.isSuspended).toBe(true);

    tabs.activateTab(state.tabs[1]!.id);
    expect(createdViews).toHaveLength(2);
    expect(tabs.getState().tabs[1]?.isSuspended).toBe(false);

    tabs.destroy();
  });

  it("suspends eligible inactive tabs while sparing active and audible tabs", async () => {
    createdViews.length = 0;
    const window = createMockWindow();
    const tabs = new BrowserTabs({
      window: window as never,
      session: {} as never,
      isPrivate: false,
      onChange: () => undefined,
      getSettings: () => DEFAULT_SETTINGS,
      onOpenPrivateWindow: () => undefined,
      onOpenSettings: () => undefined,
      inactiveSuspendMs: 1000,
    });

    tabs.createTab("https://example.com/a");
    tabs.createTab("https://example.com/b");
    tabs.createTab("https://example.com/c");
    await Promise.resolve();

    // Make the first tab audible so it must not be suspended.
    createdViews[0]!.webContents.isCurrentlyAudible.mockReturnValue(true);

    // Wait past inactiveSuspendMs using an explicit future timestamp.
    const suspendedCount = tabs.suspendInactiveTabs(Date.now() + 5000);
    expect(suspendedCount).toBe(1);

    const state = tabs.getState();
    expect(state.tabs[0]?.isSuspended).toBe(false);
    expect(state.tabs[1]?.isSuspended).toBe(true);
    expect(state.tabs[2]?.isSuspended).toBe(false);

    tabs.destroy();
  });

  it("detects renderer crashes and recovers when reloaded", () => {
    createdViews.length = 0;
    const window = createMockWindow();
    const tabs = new BrowserTabs({
      window: window as never,
      session: {} as never,
      isPrivate: false,
      onChange: () => undefined,
      getSettings: () => DEFAULT_SETTINGS,
      onOpenPrivateWindow: () => undefined,
      onOpenSettings: () => undefined,
    });

    tabs.createTab("https://example.com/");
    const crashedView = createdViews[0]!;
    crashedView.webContents.emit("render-process-gone", {}, { reason: "oom" });

    const crashedState = tabs.getState().tabs[0]!;
    expect(crashedState.title).toBe("Tab crashed");
    expect(crashedState.errorMessage).toContain("oom");

    crashedView.webContents.isDestroyed.mockReturnValue(true);
    tabs.reload(crashedState.id);
    expect(createdViews).toHaveLength(2);
    expect(tabs.getState().tabs[0]?.errorMessage).toBeUndefined();

    tabs.destroy();
  });
});
