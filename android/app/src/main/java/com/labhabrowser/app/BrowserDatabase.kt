package com.labhabrowser.app

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

class BrowserDatabase(context: Context) :
    SQLiteOpenHelper(context, "labha_browser.db", null, 1) {

    private val prefs = context.getSharedPreferences("labha_settings", Context.MODE_PRIVATE)

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS bookmark_folders (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS bookmarks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                url TEXT NOT NULL,
                folder_id TEXT REFERENCES bookmark_folders(id) ON DELETE SET NULL,
                created_at INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS history (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                visited_at INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_history_visited_at ON history(visited_at DESC)")
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS downloads (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                url TEXT NOT NULL,
                save_path TEXT NOT NULL,
                total_bytes INTEGER NOT NULL,
                received_bytes INTEGER NOT NULL,
                status TEXT NOT NULL,
                error_message TEXT,
                created_at INTEGER NOT NULL
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun getBookmarksJson(query: String): String {
        val q = query.trim().lowercase()
        val foldersArr = JSONArray()
        readableDatabase.rawQuery(
            "SELECT id, name, created_at FROM bookmark_folders ORDER BY created_at ASC, name ASC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                foldersArr.put(
                    JSONObject()
                        .put("id", cursor.getString(0))
                        .put("name", cursor.getString(1))
                        .put("createdAt", cursor.getLong(2))
                )
            }
        }

        val bookmarksArr = JSONArray()
        val sql = if (q.isNotEmpty()) {
            "SELECT id, title, url, folder_id, created_at FROM bookmarks WHERE LOWER(title) LIKE ? OR LOWER(url) LIKE ? ORDER BY created_at DESC"
        } else {
            "SELECT id, title, url, folder_id, created_at FROM bookmarks ORDER BY created_at DESC"
        }
        val args = if (q.isNotEmpty()) arrayOf("%$q%", "%$q%") else null
        readableDatabase.rawQuery(sql, args).use { cursor ->
            while (cursor.moveToNext()) {
                bookmarksArr.put(
                    JSONObject()
                        .put("id", cursor.getString(0))
                        .put("title", cursor.getString(1))
                        .put("url", cursor.getString(2))
                        .put("folderId", if (cursor.isNull(3)) JSONObject.NULL else cursor.getString(3))
                        .put("createdAt", cursor.getLong(4))
                )
            }
        }
        return JSONObject()
            .put("folders", foldersArr)
            .put("bookmarks", bookmarksArr)
            .toString()
    }

    fun addBookmark(title: String, url: String, folderId: String?): String {
        val id = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        val cleanTitle = title.trim().ifEmpty { url }
        val values = ContentValues().apply {
            put("id", id)
            put("title", cleanTitle)
            put("url", url)
            if (folderId.isNullOrBlank()) putNull("folder_id") else put("folder_id", folderId)
            put("created_at", now)
        }
        writableDatabase.insertOrThrow("bookmarks", null, values)
        return JSONObject()
            .put("id", id)
            .put("title", cleanTitle)
            .put("url", url)
            .put("folderId", folderId?.takeIf { it.isNotBlank() } ?: JSONObject.NULL)
            .put("createdAt", now)
            .toString()
    }

    fun updateBookmark(id: String, title: String, url: String, folderId: String?): String {
        val cleanTitle = title.trim().ifEmpty { url }
        val values = ContentValues().apply {
            put("title", cleanTitle)
            put("url", url)
            if (folderId.isNullOrBlank()) putNull("folder_id") else put("folder_id", folderId)
        }
        writableDatabase.update("bookmarks", values, "id = ?", arrayOf(id))
        return JSONObject()
            .put("id", id)
            .put("title", cleanTitle)
            .put("url", url)
            .put("folderId", folderId?.takeIf { it.isNotBlank() } ?: JSONObject.NULL)
            .put("createdAt", System.currentTimeMillis())
            .toString()
    }

    fun deleteBookmark(id: String) {
        writableDatabase.delete("bookmarks", "id = ?", arrayOf(id))
    }

    fun createFolder(name: String): String {
        val id = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        val cleanName = name.trim()
        val values = ContentValues().apply {
            put("id", id)
            put("name", cleanName)
            put("created_at", now)
        }
        writableDatabase.insertOrThrow("bookmark_folders", null, values)
        return JSONObject().put("id", id).put("name", cleanName).put("createdAt", now).toString()
    }

    fun renameFolder(id: String, name: String): String {
        val cleanName = name.trim()
        val values = ContentValues().apply { put("name", cleanName) }
        writableDatabase.update("bookmark_folders", values, "id = ?", arrayOf(id))
        return JSONObject().put("id", id).put("name", cleanName).put("createdAt", System.currentTimeMillis()).toString()
    }

    fun deleteFolder(id: String) {
        writableDatabase.delete("bookmark_folders", "id = ?", arrayOf(id))
    }

    fun recordVisit(url: String, title: String) {
        if (!url.startsWith("http://") && !url.startsWith("https://")) return
        val now = System.currentTimeMillis()
        val cleanTitle = title.trim().ifEmpty { url }
        val values = ContentValues().apply {
            put("id", UUID.randomUUID().toString())
            put("url", url)
            put("title", cleanTitle)
            put("visited_at", now)
        }
        writableDatabase.insert("history", null, values)
    }

    fun getHistoryJson(query: String): String {
        val q = query.trim().lowercase()
        val arr = JSONArray()
        val sql = if (q.isNotEmpty()) {
            "SELECT id, url, title, visited_at FROM history WHERE LOWER(title) LIKE ? OR LOWER(url) LIKE ? ORDER BY visited_at DESC LIMIT 250"
        } else {
            "SELECT id, url, title, visited_at FROM history ORDER BY visited_at DESC LIMIT 250"
        }
        val args = if (q.isNotEmpty()) arrayOf("%$q%", "%$q%") else null
        readableDatabase.rawQuery(sql, args).use { cursor ->
            while (cursor.moveToNext()) {
                arr.put(
                    JSONObject()
                        .put("id", cursor.getString(0))
                        .put("url", cursor.getString(1))
                        .put("title", cursor.getString(2))
                        .put("visitedAt", cursor.getLong(3))
                )
            }
        }
        return arr.toString()
    }

    fun deleteHistoryEntry(id: String) {
        writableDatabase.delete("history", "id = ?", arrayOf(id))
    }

    fun clearHistory(period: String) {
        if (period == "all") {
            writableDatabase.delete("history", null, null)
            return
        }
        val durationMs = when (period) {
            "hour" -> 3_600_000L
            "day" -> 86_400_000L
            "week" -> 604_800_000L
            else -> 0L
        }
        val cutoff = System.currentTimeMillis() - durationMs
        writableDatabase.delete("history", "visited_at >= ?", arrayOf(cutoff.toString()))
    }

    fun saveDownload(
        id: String,
        filename: String,
        url: String,
        savePath: String,
        totalBytes: Long,
        receivedBytes: Long,
        status: String,
        errorMessage: String? = null
    ) {
        val values = ContentValues().apply {
            put("id", id)
            put("filename", filename)
            put("url", url)
            put("save_path", savePath)
            put("total_bytes", totalBytes)
            put("received_bytes", receivedBytes)
            put("status", status)
            if (errorMessage == null) putNull("error_message") else put("error_message", errorMessage)
            put("created_at", System.currentTimeMillis())
        }
        writableDatabase.insertWithOnConflict("downloads", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getDownloadsJson(): String {
        val arr = JSONArray()
        readableDatabase.rawQuery(
            "SELECT id, filename, url, save_path, total_bytes, received_bytes, status, error_message, created_at FROM downloads ORDER BY created_at DESC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                arr.put(
                    JSONObject()
                        .put("id", cursor.getString(0))
                        .put("filename", cursor.getString(1))
                        .put("url", cursor.getString(2))
                        .put("savePath", cursor.getString(3))
                        .put("totalBytes", cursor.getLong(4))
                        .put("receivedBytes", cursor.getLong(5))
                        .put("status", cursor.getString(6))
                        .put("canPause", false)
                        .put("canResume", false)
                        .put("errorMessage", if (cursor.isNull(7)) JSONObject.NULL else cursor.getString(7))
                        .put("createdAt", cursor.getLong(8))
                )
            }
        }
        return arr.toString()
    }

    fun deleteDownload(id: String) {
        writableDatabase.delete("downloads", "id = ?", arrayOf(id))
    }

    fun getSettingsObject(): JSONObject {
        val raw = prefs.getString("settings_json", null)
        if (raw != null) {
            return JSONObject(raw)
        }
        return defaultSettingsObject()
    }

    fun updateSettings(patchJson: String): JSONObject {
        val current = getSettingsObject()
        val patch = JSONObject(patchJson)
        val keys = patch.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            current.put(k, patch.get(k))
        }
        prefs.edit().putString("settings_json", current.toString()).apply()
        return current
    }

    fun resetSettings(): JSONObject {
        val defaults = defaultSettingsObject()
        prefs.edit().putString("settings_json", defaults.toString()).apply()
        return defaults
    }

    private fun defaultSettingsObject(): JSONObject = JSONObject()
        .put("theme", "system")
        .put("homepage", "https://www.google.com")
        .put("startup", "homepage")
        .put("searchEngineId", "google")
        .put("customSearchEngines", JSONArray())
        .put("searchSuggestions", true)
        .put("adBlockEnabled", true)
        .put("adBlockAllowlist", JSONArray())
        .put("enabledFilterLists", JSONArray())
        .put("doNotTrack", true)
        .put("blockThirdPartyCookies", true)
        .put("httpsOnlyMode", false)
        .put("downloadDirectory", "")
        .put("fontSize", "medium")
        .put("defaultZoom", 100)
        .put(
            "permissions",
            JSONObject()
                .put("camera", "ask")
                .put("microphone", "ask")
                .put("location", "ask")
                .put("notifications", "block")
        )
}
