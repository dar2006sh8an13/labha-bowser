package com.labhabrowser.app

import android.net.Uri
import java.util.concurrent.atomic.AtomicInteger

class ContentBlocker(private val database: BrowserDatabase) {
    private val totalBlocked = AtomicInteger(0)

    private val blockedHosts = setOf(
        "doubleclick.net",
        "googlesyndication.com",
        "googleadservices.com",
        "google-analytics.com",
        "googletagmanager.com",
        "adservice.google.com",
        "connect.facebook.net",
        "scorecardresearch.com",
        "quantserve.com",
        "adnxs.com",
        "criteo.com",
        "taboola.com",
        "outbrain.com",
        "hotjar.com",
        "mixpanel.com",
        "segment.io"
    )

    fun isEnabled(): Boolean = database.getSettingsObject().optBoolean("adBlockEnabled", true)

    fun isSiteAllowlisted(pageHost: String): Boolean {
        val list = database.getSettingsObject().optJSONArray("adBlockAllowlist") ?: return false
        val lower = pageHost.lowercase()
        for (i in 0 until list.length()) {
            if (list.optString(i).lowercase() == lower) return true
        }
        return false
    }

    fun setSiteAllowlisted(site: String, allowlisted: Boolean) {
        val settings = database.getSettingsObject()
        val list = settings.optJSONArray("adBlockAllowlist") ?: org.json.JSONArray()
        val next = org.json.JSONArray()
        val lower = site.lowercase()
        for (i in 0 until list.length()) {
            val item = list.optString(i)
            if (item.lowercase() != lower) next.put(item)
        }
        if (allowlisted) next.put(lower)
        database.updateSettings(org.json.JSONObject().put("adBlockAllowlist", next).toString())
    }

    fun shouldBlock(requestUrl: String, pageHost: String?): Boolean {
        if (!isEnabled()) return false
        if (!pageHost.isNullOrBlank() && isSiteAllowlisted(pageHost)) return false

        val host = Uri.parse(requestUrl).host?.lowercase() ?: return false
        if (!pageHost.isNullOrBlank() && host == pageHost.lowercase()) return false

        val matched = blockedHosts.any { blocked ->
            host == blocked || host.endsWith(".$blocked")
        }
        if (matched) {
            totalBlocked.incrementAndGet()
        }
        return matched
    }

    fun getTotalBlocked(): Int = totalBlocked.get()
    fun getRuleCount(): Int = blockedHosts.size
}
