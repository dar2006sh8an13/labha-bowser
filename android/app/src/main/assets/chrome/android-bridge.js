(function () {
  if (typeof window === "undefined" || window.labha || !window._labhaNative) return;

  var native = window._labhaNative;
  var listeners = {
    state: [],
    downloads: [],
    settings: [],
    focusAddress: [],
    openSettings: [],
  };

  window.__labhaEmit = function (eventName, payloadJson) {
    var list = listeners[eventName];
    if (!list) return;
    var payload = payloadJson ? JSON.parse(payloadJson) : undefined;
    for (var i = 0; i < list.length; i += 1) {
      list[i](payload);
    }
  };

  function callJson(fn) {
    return Promise.resolve().then(function () {
      var raw = fn();
      return raw ? JSON.parse(raw) : undefined;
    });
  }

  function callVoid(fn) {
    return Promise.resolve().then(function () {
      fn();
    });
  }

  function subscribe(eventName, callback) {
    listeners[eventName].push(callback);
    return function () {
      listeners[eventName] = listeners[eventName].filter(function (item) {
        return item !== callback;
      });
    };
  }

  window.labha = {
    getState: function () { return callJson(function () { return native.getState(); }); },
    createTab: function (url) { return callVoid(function () { native.createTab(url || ""); }); },
    closeTab: function (id) { return callVoid(function () { native.closeTab(id); }); },
    activateTab: function (id) { return callVoid(function () { native.activateTab(id); }); },
    navigate: function (id, input) { return callVoid(function () { native.navigate(id, input); }); },
    goBack: function (id) { return callVoid(function () { native.goBack(id); }); },
    goForward: function (id) { return callVoid(function () { native.goForward(id); }); },
    reload: function (id) { return callVoid(function () { native.reload(id); }); },
    stop: function (id) { return callVoid(function () { native.stop(id); }); },
    nextTab: function (reverse) { return callVoid(function () { native.nextTab(Boolean(reverse)); }); },
    setContentBounds: function (bounds) {
      native.setContentBounds(JSON.stringify(bounds));
    },
    onStateChange: function (cb) { return subscribe("state", cb); },
    onFocusAddress: function (cb) { return subscribe("focusAddress", cb); },

    getBookmarks: function (query) { return callJson(function () { return native.getBookmarks(query || ""); }); },
    addBookmark: function (input) { return callJson(function () { return native.addBookmark(JSON.stringify(input)); }); },
    updateBookmark: function (id, input) { return callJson(function () { return native.updateBookmark(id, JSON.stringify(input)); }); },
    deleteBookmark: function (id) { return callVoid(function () { native.deleteBookmark(id); }); },
    createBookmarkFolder: function (name) { return callJson(function () { return native.createBookmarkFolder(name); }); },
    renameBookmarkFolder: function (id, name) { return callJson(function () { return native.renameBookmarkFolder(id, name); }); },
    deleteBookmarkFolder: function (id) { return callVoid(function () { native.deleteBookmarkFolder(id); }); },

    getHistory: function (query) { return callJson(function () { return native.getHistory(query || ""); }); },
    deleteHistoryEntry: function (id) { return callVoid(function () { native.deleteHistoryEntry(id); }); },
    clearHistory: function (period) { return callVoid(function () { native.clearHistory(period); }); },

    getDownloads: function () { return callJson(function () { return native.getDownloads(); }); },
    pauseDownload: function (id) { return callVoid(function () { native.pauseDownload(id); }); },
    resumeDownload: function (id) { return callVoid(function () { native.resumeDownload(id); }); },
    cancelDownload: function (id) { return callVoid(function () { native.cancelDownload(id); }); },
    openDownloadedFile: function (id) { return Promise.resolve(native.openDownloadedFile(id)); },
    openDownloadFolder: function (id) { return callVoid(function () { native.openDownloadFolder(id); }); },
    removeDownload: function (id) { return callVoid(function () { native.removeDownload(id); }); },
    onDownloadsChange: function (cb) { return subscribe("downloads", cb); },

    getWindowInfo: function () { return callJson(function () { return native.getWindowInfo(); }); },
    openPrivateWindow: function () { return callVoid(function () { native.openPrivateWindow(); }); },
    openSettings: function () { return callVoid(function () { native.openSettings(); }); },
    setContentVisible: function (visible) { native.setContentVisible(Boolean(visible)); },
    onOpenSettings: function (cb) { return subscribe("openSettings", cb); },

    getSettings: function () { return callJson(function () { return native.getSettings(); }); },
    updateSettings: function (patch) { return callJson(function () { return native.updateSettings(JSON.stringify(patch)); }); },
    resetSettings: function () { return callJson(function () { return native.resetSettings(); }); },
    chooseDownloadFolder: function () { return callJson(function () { return native.getSettings(); }); },
    addSearchEngine: function (input) { return callJson(function () { return native.addSearchEngine(JSON.stringify(input)); }); },
    removeSearchEngine: function (id) { return callJson(function () { return native.removeSearchEngine(id); }); },
    onSettingsChange: function (cb) { return subscribe("settings", cb); },
    getAddressSuggestions: function (input) { return callJson(function () { return native.getAddressSuggestions(input); }); },

    getBlockerStatus: function () { return callJson(function () { return native.getBlockerStatus(); }); },
    updateFilterLists: function () { return callJson(function () { return native.getBlockerStatus(); }); },
    setSiteAllowlisted: function (site, allowlisted) {
      return callJson(function () { return native.setSiteAllowlisted(site, Boolean(allowlisted)); });
    },
    getSiteProtection: function (tabId) { return callJson(function () { return native.getSiteProtection(tabId); }); },
    getSitePermissions: function () { return Promise.resolve([]); },
    setSitePermission: function () { return Promise.resolve(); },
    getCookieSites: function () { return Promise.resolve([]); },
    deleteCookiesForSite: function () { return Promise.resolve(); },
    clearBrowsingData: function (options) { return callVoid(function () { native.clearBrowsingData(JSON.stringify(options)); }); },
    getDefaultBrowserStatus: function () { return Promise.resolve(false); },
    setAsDefaultBrowser: function () { return Promise.resolve(false); },
  };
})();
