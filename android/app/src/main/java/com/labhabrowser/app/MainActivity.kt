package com.labhabrowser.app

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var database: BrowserDatabase
    private lateinit var blocker: ContentBlocker
    private lateinit var chromeWebView: WebView
    private lateinit var contentContainer: FrameLayout
    private lateinit var tabManager: TabManager

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        database = BrowserDatabase(this)
        blocker = ContentBlocker(database)

        val root = FrameLayout(this)
        chromeWebView = WebView(this)
        contentContainer = FrameLayout(this)

        root.addView(
            chromeWebView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        root.addView(
            contentContainer,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(root)

        tabManager = TabManager(
            context = this,
            container = contentContainer,
            database = database,
            blocker = blocker,
            onStateChange = { stateJson -> emitToChrome("state", stateJson) },
            onDownloadsChange = { downloadsJson -> emitToChrome("downloads", downloadsJson) }
        )

        val bridge = AndroidLabhaBridge(
            context = this,
            database = database,
            blocker = blocker,
            tabManager = tabManager,
            emitToChrome = { event, payload -> emitToChrome(event, payload) }
        )

        chromeWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
        }
        chromeWebView.addJavascriptInterface(bridge, "_labhaNative")

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        chromeWebView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

            override fun onPageFinished(view: WebView, url: String) {
                val initialUrl = intent?.dataString
                if (tabManager.getStateJson().contains("\"tabs\":[]")) {
                    tabManager.createTab(initialUrl)
                }
            }
        }

        chromeWebView.loadUrl("https://appassets.androidplatform.net/assets/chrome/index.html")

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (!tabManager.handleHardwareBack()) {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val url = intent.dataString
        if (!url.isNullOrBlank() && (url.startsWith("http://") || url.startsWith("https://"))) {
            tabManager.createTab(url)
        }
    }

    override fun onDestroy() {
        tabManager.destroy()
        chromeWebView.destroy()
        database.close()
        super.onDestroy()
    }

    private fun emitToChrome(eventName: String, payloadJson: String?) {
        val quotedEvent = JSONObject.quote(eventName)
        val quotedPayload = if (payloadJson == null) "undefined" else JSONObject.quote(payloadJson)
        runOnUiThread {
            chromeWebView.evaluateJavascript(
                "window.__labhaEmit && window.__labhaEmit($quotedEvent, $quotedPayload);",
                null
            )
        }
    }
}
