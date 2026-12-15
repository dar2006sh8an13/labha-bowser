package com.labhabrowser.app

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebStorage
import org.json.JSONArray
import org.json.JSONObject

class AndroidLabhaBridge(
    private val context: Context,
    private val database: BrowserDatabase,
    private val blocker: ContentBlocker,
    private val tabManager: TabManager,
    private val emitToChrome: (String, String?) -> Unit
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun getState(): String = tabManager.getStateJson()

    @JavascriptInterface
    fun createTab(url: String) = mainHandler.post { tabManager.createTab(url) }

    @JavascriptInterface
    fun closeTab(id: String) = mainHandler.post { tabManager.closeTab(id) }

    @JavascriptInterface
    fun activateTab(id: String) = mainHandler.post { tabManager.activateTab(id) }

    @JavascriptInterface
    fun navigate(id: String, input: String) = mainHandler.post { tabManager.navigate(id, input) }

    @JavascriptInterface
    fun goBack(id: String) = mainHandler.post { tabManager.goBack(id) }

    @JavascriptInterface
    fun goForward(id: String) = mainHandler.post { tabManager.goForward(id) }

    @JavascriptInterface
    fun reload(id: String) = mainHandler.post { tabManager.reload(id) }

    @JavascriptInterface
    fun stop(id: String) = mainHandler.post { tabManager.stop(id) }

    @JavascriptInterface
    fun nextTab(reverse: Boolean) = mainHandler.post { tabManager.nextTab(reverse) }

    @JavascriptInterface
    fun setContentBounds(boundsJson: String) {
        val obj = JSONObject(boundsJson)
        mainHandler.post {
            tabManager.setContentBounds(
                obj.optDouble("x", 0.0),
                obj.optDouble("y", 112.0),
                obj.optDouble("width", 0.0),
                obj.optDouble("height", 0.0)
            )
        }
    }

    @JavascriptInterface
    fun setContentVisible(visible: Boolean) = mainHandler.post {
        tabManager.setContentVisible(visible)
    }

    @JavascriptInterface
    fun getBookmarks(query: String): String = database.getBookmarksJson(query)

    @JavascriptInterface
    fun addBookmark(inputJson: String): String {
        val obj = JSONObject(inputJson)
        val folderId = if (obj.isNull("folderId")) null else obj.optString("folderId")
        return database.addBookmark(obj.optString("title"), obj.optString("url"), folderId)
    }

    @JavascriptInterface
    fun updateBookmark(id: String, inputJson: String): String {
        val obj = JSONObject(inputJson)
        val folderId = if (obj.isNull("folderId")) null else obj.optString("folderId")
        return database.updateBookmark(id, obj.optString("title"), obj.optString("url"), folderId)
    }

    @JavascriptInterface
    fun deleteBookmark(id: String) = database.deleteBookmark(id)

    @JavascriptInterface
    fun createBookmarkFolder(name: String): String = database.createFolder(name)

    @JavascriptInterface
    fun renameBookmarkFolder(id: String, name: String): String = database.renameFolder(id, name)

    @JavascriptInterface
    fun deleteBookmarkFolder(id: String) = database.deleteFolder(id)

    @JavascriptInterface
    fun getHistory(query: String): String =
        if (tabManager.isPrivate) "[]" else database.getHistoryJson(query)

    @JavascriptInterface
    fun deleteHistoryEntry(id: String) {
        if (!tabManager.isPrivate) database.deleteHistoryEntry(id)
    }

    @JavascriptInterface
    fun clearHistory(period: String) {
        if (!tabManager.isPrivate) database.clearHistory(period)
    }

    @JavascriptInterface
    fun getDownloads(): String =
        if (tabManager.isPrivate) "[]" else database.getDownloadsJson()

    @JavascriptInterface
    fun pauseDownload(id: String) = Unit

    @JavascriptInterface
    fun resumeDownload(id: String) = Unit

    @JavascriptInterface
    fun cancelDownload(id: String) {
        id.toLongOrNull()?.let { sysId ->
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.remove(sysId)
        }
    }

    @JavascriptInterface
    fun openDownloadedFile(id: String): String {
        return try {
            context.startActivity(
                Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            ""
        } catch (e: Exception) {
            e.message ?: "Could not open downloads"
        }
    }

    @JavascriptInterface
    fun openDownloadFolder(id: String) {
        openDownloadedFile(id)
    }

    @JavascriptInterface
    fun removeDownload(id: String) {
        database.deleteDownload(id)
        emitToChrome("downloads", getDownloads())
    }

    @JavascriptInterface
    fun getWindowInfo(): String = JSONObject()
        .put("isPrivate", tabManager.isPrivate)
        .put("appVersion", "1.0.0")
        .put("electronVersion", "Android WebView")
        .put("chromiumVersion", "Android ${Build.VERSION.RELEASE}")
        .toString()

    @JavascriptInterface
    fun openPrivateWindow() = mainHandler.post { tabManager.togglePrivateMode() }

    @JavascriptInterface
    fun openSettings() = emitToChrome("openSettings", null)

    @JavascriptInterface
    fun getSettings(): String = buildSettingsSnapshot(database.getSettingsObject()).toString()

    @JavascriptInterface
    fun updateSettings(patchJson: String): String {
        val updated = database.updateSettings(patchJson)
        val snapshot = buildSettingsSnapshot(updated).toString()
        emitToChrome("settings", snapshot)
        return snapshot
    }

    @JavascriptInterface
    fun resetSettings(): String {
        val reset = database.resetSettings()
        val snapshot = buildSettingsSnapshot(reset).toString()
        emitToChrome("settings", snapshot)
        return snapshot
    }

    @JavascriptInterface
    fun addSearchEngine(inputJson: String): String = getSettings()

    @JavascriptInterface
    fun removeSearchEngine(id: String): String = getSettings()

    @JavascriptInterface
    fun getAddressSuggestions(input: String): String = "[]"

    @JavascriptInterface
    fun getBlockerStatus(): String {
        val settings = database.getSettingsObject()
        return JSONObject()
            .put("enabled", blocker.isEnabled())
            .put("totalBlocked", blocker.getTotalBlocked())
            .put("builtInRuleCount", blocker.getRuleCount())
            .put("activeRuleCount", blocker.getRuleCount())
            .put("lists", JSONArray())
            .put("allowlist", settings.optJSONArray("adBlockAllowlist") ?: JSONArray())
            .toString()
    }

    @JavascriptInterface
    fun setSiteAllowlisted(site: String, allowlisted: Boolean): String {
        blocker.setSiteAllowlisted(site, allowlisted)
        return getBlockerStatus()
    }

    @JavascriptInterface
    fun getSiteProtection(tabId: String): String {
        val tab = tabManager.getTab(tabId) ?: return "null"
        val uri = Uri.parse(tab.url)
        val host = uri.host ?: ""
        return JSONObject()
            .put("site", host)
            .put("origin", "${uri.scheme ?: "https"}://$host")
            .put("isSecure", uri.scheme == "https")
            .put("blockerEnabled", blocker.isEnabled())
            .put("allowlisted", blocker.isSiteAllowlisted(host))
            .put("blockedCount", tab.blockedCount)
            .put("cookieCount", 0)
            .put("permissions", JSONArray())
            .toString()
    }

    @JavascriptInterface
    fun clearBrowsingData(optionsJson: String) {
        val opts = JSONObject(optionsJson)
        val period = opts.optString("period", "all")
        if (opts.optBoolean("history", false)) {
            database.clearHistory(period)
        }
        if (opts.optBoolean("cookies", false)) {
            mainHandler.post {
                WebStorage.getInstance().deleteAllData()
                CookieManager.getInstance().removeAllCookies(null)
                CookieManager.getInstance().flush()
            }
        }
    }

    private fun buildSettingsSnapshot(settings: JSONObject): JSONObject {
        val engines = JSONArray()
            .put(
                JSONObject()
                    .put("id", "google")
                    .put("name", "Google")
                    .put("searchUrl", "https://www.google.com/search?q={searchTerms}")
                    .put("builtIn", true)
            )
            .put(
                JSONObject()
                    .put("id", "bing")
                    .put("name", "Bing")
                    .put("searchUrl", "https://www.bing.com/search?q={searchTerms}")
                    .put("builtIn", true)
            )
            .put(
                JSONObject()
                    .put("id", "duckduckgo")
                    .put("name", "DuckDuckGo")
                    .put("searchUrl", "https://duckduckgo.com/?q={searchTerms}")
                    .put("builtIn", true)
            )
        return JSONObject()
            .put("settings", settings)
            .put("searchEngines", engines)
            .put("effectiveDownloadDirectory", "Downloads")
    }
}
