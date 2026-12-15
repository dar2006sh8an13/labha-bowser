package com.labhabrowser.app

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.URLEncoder
import java.util.UUID
import kotlin.math.roundToInt

class TabManager(
    private val context: Context,
    private val container: FrameLayout,
    private val database: BrowserDatabase,
    private val blocker: ContentBlocker,
    private val onStateChange: (String) -> Unit,
    private val onDownloadsChange: (String) -> Unit
) {
    data class Tab(
        val id: String,
        var title: String = "New tab",
        var url: String = "",
        var isLoading: Boolean = false,
        var errorMessage: String? = null,
        var blockedCount: Int = 0,
        var webView: WebView? = null
    )

    private val tabs = linkedMapOf<String, Tab>()
    private var activeTabId: String = ""
    var isPrivate: Boolean = false
        private set

    fun createTab(input: String? = null) {
        val settings = database.getSettingsObject()
        val homepage = settings.optString("homepage", "https://www.google.com")
        val id = UUID.randomUUID().toString()
        val tab = Tab(id = id)
        tab.webView = createWebView(tab)
        tabs[id] = tab
        activateTab(id)
        navigate(id, input?.takeIf { it.isNotBlank() } ?: homepage)
    }

    fun activateTab(id: String) {
        val tab = tabs[id] ?: return
        if (activeTabId == id && container.childCount > 0) return

        activeTabId = id
        container.removeAllViews()
        tab.webView?.let { view ->
            container.addView(
                view,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }
        emitState()
    }

    fun closeTab(id: String) {
        val tab = tabs.remove(id) ?: return
        val wasActive = activeTabId == id
        if (wasActive) container.removeAllViews()
        tab.webView?.destroy()
        tab.webView = null

        if (tabs.isEmpty()) {
            createTab()
            return
        }
        if (wasActive) {
            activeTabId = ""
            activateTab(tabs.keys.first())
        } else {
            emitState()
        }
    }

    fun nextTab(reverse: Boolean) {
        if (tabs.size <= 1) return
        val ids = tabs.keys.toList()
        val idx = ids.indexOf(activeTabId)
        val offset = if (reverse) -1 else 1
        val next = ids[(idx + offset + ids.size) % ids.size]
        activateTab(next)
    }

    fun navigate(id: String, rawInput: String) {
        val tab = tabs[id] ?: return
        val url = resolveInput(rawInput)
        tab.url = url
        tab.title = "Loading"
        tab.isLoading = true
        tab.errorMessage = null
        emitState()
        tab.webView?.loadUrl(url)
    }

    fun goBack(id: String) {
        val view = tabs[id]?.webView ?: return
        if (view.canGoBack()) view.goBack()
    }

    fun goForward(id: String) {
        val view = tabs[id]?.webView ?: return
        if (view.canGoForward()) view.goForward()
    }

    fun handleHardwareBack(): Boolean {
        val view = tabs[activeTabId]?.webView ?: return false
        if (view.canGoBack()) {
            view.goBack()
            return true
        }
        return false
    }

    fun reload(id: String) {
        val tab = tabs[id] ?: return
        if (tab.errorMessage != null && tab.url.isNotBlank()) {
            navigate(id, tab.url)
        } else {
            tab.webView?.reload()
        }
    }

    fun stop(id: String) {
        val tab = tabs[id] ?: return
        tab.webView?.stopLoading()
        tab.isLoading = false
        emitState()
    }

    fun togglePrivateMode() {
        isPrivate = !isPrivate
        if (!isPrivate) {
            WebStorage.getInstance().deleteAllData()
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
        }
        val currentIds = tabs.keys.toList()
        container.removeAllViews()
        currentIds.forEach { id ->
            tabs.remove(id)?.webView?.destroy()
        }
        activeTabId = ""
        createTab()
    }

    fun setContentVisible(visible: Boolean) {
        container.visibility = if (visible) View.VISIBLE else View.GONE
    }

    fun setContentBounds(x: Double, y: Double, width: Double, height: Double) {
        val density = context.resources.displayMetrics.density
        val lp = FrameLayout.LayoutParams(
            (width * density).roundToInt().coerceAtLeast(0),
            (height * density).roundToInt().coerceAtLeast(0)
        )
        lp.leftMargin = (x * density).roundToInt().coerceAtLeast(0)
        lp.topMargin = (y * density).roundToInt().coerceAtLeast(0)
        container.layoutParams = lp
    }

    fun getTab(id: String): Tab? = tabs[id]

    fun getStateJson(): String {
        val arr = JSONArray()
        for (tab in tabs.values) {
            val view = tab.webView
            arr.put(
                JSONObject()
                    .put("id", tab.id)
                    .put("title", tab.title)
                    .put("url", tab.url)
                    .put("isLoading", tab.isLoading)
                    .put("isSuspended", false)
                    .put("errorMessage", tab.errorMessage ?: JSONObject.NULL)
                    .put("canGoBack", view?.canGoBack() ?: false)
                    .put("canGoForward", view?.canGoForward() ?: false)
                    .put("blockedCount", tab.blockedCount)
            )
        }
        return JSONObject()
            .put("tabs", arr)
            .put("activeTabId", activeTabId)
            .toString()
    }

    fun destroy() {
        container.removeAllViews()
        for (tab in tabs.values) {
            tab.webView?.destroy()
            tab.webView = null
        }
        tabs.clear()
    }

    private fun createWebView(tab: Tab): WebView {
        val webView = WebView(context)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(true)
            builtInZoomControls = true
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        CookieManager.getInstance().setAcceptThirdPartyCookies(
            webView,
            !database.getSettingsObject().optBoolean("blockThirdPartyCookies", true)
        )

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val scheme = request.url.scheme?.lowercase() ?: return true
                if (scheme == "http" || scheme == "https") {
                    tab.blockedCount = 0
                    return false
                }
                return try {
                    context.startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val pageHost = Uri.parse(tab.url).host
                if (blocker.shouldBlock(request.url.toString(), pageHost)) {
                    tab.blockedCount += 1
                    view.post { emitState() }
                    return WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                tab.url = url
                tab.isLoading = true
                tab.errorMessage = null
                emitState()
            }

            override fun onPageFinished(view: WebView, url: String) {
                tab.url = url
                tab.isLoading = false
                tab.title = view.title?.takeIf { it.isNotBlank() } ?: tab.title
                if (!isPrivate) {
                    database.recordVisit(url, tab.title)
                }
                emitState()
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                if (request.isForMainFrame) {
                    tab.isLoading = false
                    tab.title = "Page unavailable"
                    tab.errorMessage = error.description?.toString() ?: "Failed to load page"
                    emitState()
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView, title: String?) {
                if (!title.isNullOrBlank()) {
                    tab.title = title
                    emitState()
                }
            }

            override fun onCreateWindow(
                view: WebView,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message
            ): Boolean {
                val href = view.hitTestResult.extra
                if (!href.isNullOrBlank() && (href.startsWith("http://") || href.startsWith("https://"))) {
                    createTab(href)
                }
                return false
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->
            enqueueDownload(url, userAgent, contentDisposition, mimetype, contentLength)
        }

        return webView
    }

    private fun enqueueDownload(
        url: String,
        userAgent: String,
        contentDisposition: String,
        mimeType: String,
        contentLength: Long
    ) {
        val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val request = DownloadManager.Request(Uri.parse(url)).apply {
            setTitle(filename)
            setDescription("Labha Browser download")
            addRequestHeader("User-Agent", userAgent)
            setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
        }
        val systemId = dm.enqueue(request)
        if (!isPrivate) {
            val savePath = "${Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)}/$filename"
            database.saveDownload(
                id = systemId.toString(),
                filename = filename,
                url = url,
                savePath = savePath,
                totalBytes = contentLength.coerceAtLeast(0L),
                receivedBytes = 0L,
                status = "completed"
            )
            onDownloadsChange(database.getDownloadsJson())
        }
    }

    private fun resolveInput(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true)
        ) {
            return trimmed
        }
        if (!trimmed.contains(" ") && trimmed.contains(".")) {
            return "https://$trimmed"
        }
        val engineId = database.getSettingsObject().optString("searchEngineId", "google")
        val template = when (engineId) {
            "bing" -> "https://www.bing.com/search?q={searchTerms}"
            "duckduckgo" -> "https://duckduckgo.com/?q={searchTerms}"
            else -> "https://www.google.com/search?q={searchTerms}"
        }
        val encoded = URLEncoder.encode(trimmed, "UTF-8")
        return template.replace("{searchTerms}", encoded)
    }

    private fun emitState() {
        onStateChange(getStateJson())
    }
}
