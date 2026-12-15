import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "../src/App";
import { LibraryPanel } from "../src/components/LibraryPanel";
import { ProtectionPanel } from "../src/components/ProtectionPanel";
import { SettingsPage } from "../src/components/SettingsPage";
import { BUILT_IN_SEARCH_ENGINES } from "../electron/search/searchEngines";
import { DEFAULT_SETTINGS } from "../electron/settings/settings";

describe("UI component rendering", () => {
  it("renders App chrome, toolbar controls, bookmarks bar, and preview state safely", () => {
    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain("LABHA");
    expect(html).toContain("New tab");
    expect(html).toContain("Bookmarks manager");
    expect(html).toContain("Browsing history");
    expect(html).toContain("Download manager");
    expect(html).toContain("Bookmarks bar");
    expect(html).toContain("Labha Browser preview");
  });

  it("renders LibraryPanel across Bookmarks, History, and Downloads tabs", () => {
    const baseProps = {
      onSwitchPanel: () => undefined,
      onClose: () => undefined,
      folders: [{ id: "f1", name: "Work", createdAt: 1 }],
      bookmarks: [{ id: "b1", title: "Docs", url: "https://example.com/docs", folderId: "f1", createdAt: 1 }],
      selectedFolderId: "all" as const,
      onSelectFolder: () => undefined,
      bookmarkQuery: "",
      onBookmarkQueryChange: () => undefined,
      onAddBookmark: async () => undefined,
      onUpdateBookmark: async () => undefined,
      onDeleteBookmark: async () => undefined,
      onCreateFolder: async () => undefined,
      onRenameFolder: async () => undefined,
      onDeleteFolder: async () => undefined,
      history: [{ id: "h1", title: "Example", url: "https://example.com/", visitedAt: 1_700_000_000_000 }],
      historyQuery: "",
      onHistoryQueryChange: () => undefined,
      onDeleteHistoryEntry: async () => undefined,
      onClearHistory: async () => undefined,
      downloads: [
        {
          id: "d1",
          filename: "setup.exe",
          url: "https://example.com/setup.exe",
          savePath: "C:\\Downloads\\setup.exe",
          totalBytes: 2048,
          receivedBytes: 1024,
          status: "in_progress" as const,
          canPause: true,
          canResume: false,
          createdAt: 1,
        },
      ],
      onPauseDownload: async () => undefined,
      onResumeDownload: async () => undefined,
      onCancelDownload: async () => undefined,
      onOpenDownloadedFile: async () => "",
      onOpenDownloadFolder: async () => undefined,
      onRemoveDownload: async () => undefined,
      onOpenUrl: () => undefined,
      currentPageTitle: "Example",
      currentPageUrl: "https://example.com/",
    };

    const bookmarksHtml = renderToStaticMarkup(
      createElement(LibraryPanel, { ...baseProps, activePanel: "bookmarks" }),
    );
    expect(bookmarksHtml).toContain("Work");
    expect(bookmarksHtml).toContain("Docs");

    const historyHtml = renderToStaticMarkup(
      createElement(LibraryPanel, { ...baseProps, activePanel: "history" }),
    );
    expect(historyHtml).toContain("Clear history");
    expect(historyHtml).toContain("https://example.com/");

    const downloadsHtml = renderToStaticMarkup(
      createElement(LibraryPanel, { ...baseProps, activePanel: "downloads" }),
    );
    expect(downloadsHtml).toContain("setup.exe");
    expect(downloadsHtml).toContain("In progress");
    expect(downloadsHtml).toContain("50%");
  });

  it("renders ProtectionPanel and SettingsPage", () => {
    const protectionHtml = renderToStaticMarkup(
      createElement(ProtectionPanel, {
        tabId: "tab-1",
        tabUrl: "https://example.com/",
        blockedCount: 4,
        isPrivate: false,
        onOpenSettings: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(protectionHtml).toContain("Site protection");
    expect(protectionHtml).toContain("4");

    const settingsHtml = renderToStaticMarkup(
      createElement(SettingsPage, {
        snapshot: {
          settings: DEFAULT_SETTINGS,
          searchEngines: [...BUILT_IN_SEARCH_ENGINES],
          effectiveDownloadDirectory: "C:\\Downloads",
        },
        windowInfo: {
          isPrivate: false,
          appVersion: "0.1.0",
          electronVersion: "45.4.1",
          chromiumVersion: "136.0.0.0",
        },
        onClose: () => undefined,
      }),
    );
    expect(settingsHtml).toContain("Settings");
    expect(settingsHtml).toContain("Search engine");
    expect(settingsHtml).toContain("Privacy and security");
  });
});
