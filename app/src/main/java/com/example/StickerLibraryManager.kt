package com.example

import android.content.Context
import android.graphics.BitmapFactory
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale

/**
 * Mengelola katalog stiker gerak:
 * 1) Google Noto Animated Emoji API (`noto-emoji-animation/data/api.json` + `fonts.gstatic.com` 512.webp/512.gif)
 * 2) Openverse Images GIF Search (`api.openverse.org/v1/images/?extension=gif`)
 * serta pengunduhan lokal ke `mediaDir` agar bebas CORS/tainted canvas saat preview & export MP4.
 */
class StickerLibraryManager(
    private val context: Context,
    private val storageHelper: MediaStorageHelper
) {
    private val dlLock = Any()

    @Volatile
    private var cachedNotoPayload: JSONObject? = null

    companion object {
        const val NOTO_API_URL = "https://googlefonts.github.io/noto-emoji-animation/data/api.json"
        const val NOTO_CDN_BASE = "https://fonts.gstatic.com/s/e/notoemoji/latest"
        const val OPENVERSE_IMAGES_ENDPOINT = "https://api.openverse.org/v1/images/"
        private const val USER_AGENT = "LUKRIS-Studio/1.0 (Android; StickerClient)"
        private const val NOTO_CACHE_FILE = "lukris_noto_animated_api_v1.json"
        private const val NOTO_CACHE_TTL_MS = 24L * 60L * 60L * 1000L
        private const val MAX_STICKER_BYTES = 25L * 1024L * 1024L
        private const val MAX_REDIRECTS = 5

        fun normalizeNotoCodepoint(raw: String?): String {
            return (raw ?: "").trim()
                .lowercase(Locale.US)
                .replace('-', '_')
                .replace(Regex("\\s+"), "_")
                .replace(Regex("[^a-f0-9_]"), "")
                .trim('_')
        }

        fun codepointToEmoji(codepoint: String): String {
            val clean = normalizeNotoCodepoint(codepoint)
            if (clean.isEmpty()) return ""
            val sb = StringBuilder()
            for (part in clean.split('_')) {
                if (part.isEmpty()) continue
                val cp = part.toIntOrNull(16) ?: continue
                if (cp in 0..0x10FFFF) {
                    try {
                        sb.append(Character.toChars(cp))
                    } catch (_: Throwable) {}
                }
            }
            return sb.toString()
        }

        fun formatLabelFromTagsOrName(name: String, tagsArr: JSONArray?): String {
            val trimmed = name.trim()
            if (trimmed.isNotEmpty() && !trimmed.startsWith("u", ignoreCase = true)) {
                return trimmed.replace('_', ' ').split(' ')
                    .filter { it.isNotBlank() }
                    .joinToString(" ") { w ->
                        w.replaceFirstChar { c -> c.titlecase(Locale.US) }
                    }
            }
            if (tagsArr != null && tagsArr.length() > 0) {
                val first = tagsArr.optString(0, "").replace(':', ' ').trim()
                if (first.isNotEmpty()) {
                    return first.split(' ')
                        .filter { it.isNotBlank() }
                        .joinToString(" ") { w ->
                            w.replaceFirstChar { c -> c.titlecase(Locale.US) }
                        }
                }
            }
            return "Emoji Gerak"
        }

        fun sanitizeStickerId(raw: String): String {
            val clean = raw.trim().replace(Regex("[^a-zA-Z0-9_-]"), "_")
            return clean.take(40).ifEmpty { System.currentTimeMillis().toString(36) }
        }

        fun detectImageFormatFromBytes(buf: ByteArray, len: Int): Pair<String, String>? {
            if (len < 6) return null
            // GIF87a / GIF89a
            if (buf[0] == 0x47.toByte() && buf[1] == 0x49.toByte() && buf[2] == 0x46.toByte() && buf[3] == 0x38.toByte()) {
                return "gif" to "image/gif"
            }
            // RIFF....WEBP
            if (len >= 12 &&
                buf[0] == 0x52.toByte() && buf[1] == 0x49.toByte() && buf[2] == 0x46.toByte() && buf[3] == 0x46.toByte() &&
                buf[8] == 0x57.toByte() && buf[9] == 0x45.toByte() && buf[10] == 0x42.toByte() && buf[11] == 0x50.toByte()
            ) {
                return "webp" to "image/webp"
            }
            // PNG
            if (len >= 8 &&
                buf[0] == 0x89.toByte() && buf[1] == 0x50.toByte() && buf[2] == 0x4E.toByte() && buf[3] == 0x47.toByte()
            ) {
                return "png" to "image/png"
            }
            // JPEG
            if (buf[0] == 0xFF.toByte() && buf[1] == 0xD8.toByte() && buf[2] == 0xFF.toByte()) {
                return "jpg" to "image/jpeg"
            }
            return null
        }

        fun parseNotoIndexJson(rawJson: String): JSONObject {
            val root = try { JSONObject(rawJson) } catch (_: Exception) {
                return JSONObject().put("ok", false).put("error", "Format katalog emoji tidak valid").put("items", JSONArray())
            }
            val icons = root.optJSONArray("icons") ?: JSONArray()
            data class RawIcon(val obj: JSONObject, val popularity: Double, val idx: Int)

            val parsedList = ArrayList<RawIcon>(icons.length())
            val categoriesSet = LinkedHashSet<String>()

            for (i in 0 until icons.length()) {
                val icon = icons.optJSONObject(i) ?: continue
                val cp = normalizeNotoCodepoint(icon.optString("codepoint", ""))
                if (cp.isEmpty()) continue
                val catsArr = icon.optJSONArray("categories")
                val catList = ArrayList<String>()
                if (catsArr != null) {
                    for (c in 0 until catsArr.length()) {
                        val cStr = catsArr.optString(c, "").trim()
                        if (cStr.isNotEmpty()) {
                            catList.add(cStr)
                            categoriesSet.add(cStr)
                        }
                    }
                }
                val primaryCat = catList.firstOrNull() ?: "other"
                val tagsArr = icon.optJSONArray("tags")
                val tagsList = ArrayList<String>()
                if (tagsArr != null) {
                    for (t in 0 until tagsArr.length()) {
                        val tStr = tagsArr.optString(t, "").trim()
                        if (tStr.isNotEmpty()) tagsList.add(tStr)
                    }
                }
                val rawName = icon.optString("name", "")
                val label = formatLabelFromTagsOrName(rawName, tagsArr)
                val emojiChar = codepointToEmoji(cp)
                val pop = icon.optDouble("popularity", 0.0).takeIf { !it.isNaN() } ?: 0.0

                val itemObj = JSONObject().apply {
                    put("id", "noto_$cp")
                    put("source", "noto")
                    put("codepoint", cp)
                    put("name", label)
                    put("emoji", emojiChar)
                    put("category", primaryCat)
                    put("categories", JSONArray(catList))
                    put("tags", tagsList.joinToString(" "))
                    put("popularity", pop)
                    put("webpUrl", "$NOTO_CDN_BASE/$cp/512.webp")
                    put("gifUrl", "$NOTO_CDN_BASE/$cp/512.gif")
                    put("width", 512)
                    put("height", 512)
                }
                parsedList.add(RawIcon(itemObj, pop, i))
            }

            // Sort most popular emojis first so the panel showcases top emojis immediately
            parsedList.sortWith { a, b ->
                val cmp = b.popularity.compareTo(a.popularity)
                if (cmp != 0) cmp else a.idx.compareTo(b.idx)
            }

            val itemsArr = JSONArray()
            for (r in parsedList) itemsArr.put(r.obj)

            return JSONObject().apply {
                put("ok", true)
                put("count", itemsArr.length())
                put("categories", JSONArray(categoriesSet.toList()))
                put("items", itemsArr)
            }
        }

        fun parseOpenverseImagesJson(rawJson: String, page: Int): JSONObject {
            val root = try { JSONObject(rawJson) } catch (_: Exception) {
                return JSONObject().put("ok", false).put("error", "Respons API GIF tidak valid").put("results", JSONArray())
            }
            val rawResults = root.optJSONArray("results") ?: JSONArray()
            val pageCount = root.optInt("page_count", 1)
            val items = JSONArray()

            for (i in 0 until rawResults.length()) {
                val r = rawResults.optJSONObject(i) ?: continue
                val id = r.optString("id", "").trim()
                val url = r.optString("url", "").trim()
                if (id.isEmpty() || url.isEmpty()) continue
                val rawThumb = r.optString("thumbnail", "").trim()
                val safeThumb = when {
                    rawThumb.startsWith("https://", ignoreCase = true) -> rawThumb
                    rawThumb.startsWith("http://api.openverse.org/", ignoreCase = true) ->
                        "https://" + rawThumb.removePrefix("http://")
                    rawThumb.isNotEmpty() -> rawThumb
                    else -> "${OPENVERSE_IMAGES_ENDPOINT}${URLEncoder.encode(id, "UTF-8")}/thumb/"
                }
                val rawTitle = r.optString("title", "").trim().ifEmpty { "Stiker GIF" }
                val creator = r.optString("creator", "").trim().ifEmpty { "Creator" }
                val license = r.optString("license", "cc0").trim().uppercase(Locale.US)
                val w = r.optInt("width", 512).coerceAtLeast(64)
                val h = r.optInt("height", 512).coerceAtLeast(64)

                items.put(JSONObject().apply {
                    put("id", "ov_${sanitizeStickerId(id)}")
                    put("rawId", id)
                    put("source", "openverse")
                    put("name", rawTitle)
                    put("creator", creator)
                    put("license", license)
                    put("url", url)
                    put("gifUrl", url)
                    put("thumbnail", safeThumb)
                    put("width", w)
                    put("height", h)
                })
            }

            return JSONObject().apply {
                put("ok", true)
                put("page", page.coerceAtLeast(1))
                put("pageCount", pageCount)
                put("hasMore", page < pageCount && items.length() > 0)
                put("results", items)
            }
        }
    }

    fun fetchNotoAnimatedIndex(forceRefresh: Boolean = false): JSONObject {
        if (!forceRefresh) {
            cachedNotoPayload?.let { cached ->
                if (cached.optBoolean("ok", false) && (cached.optJSONArray("items")?.length() ?: 0) > 0) {
                    return cached
                }
            }
        }

        val diskCache = File(context.cacheDir, NOTO_CACHE_FILE)
        if (!forceRefresh && diskCache.exists() && diskCache.isFile) {
            val ageMs = System.currentTimeMillis() - diskCache.lastModified()
            if (ageMs in 0..NOTO_CACHE_TTL_MS && diskCache.length() > 1024L) {
                try {
                    val parsed = parseNotoIndexJson(diskCache.readText(Charsets.UTF_8))
                    if (parsed.optBoolean("ok", false) && (parsed.optJSONArray("items")?.length() ?: 0) > 0) {
                        cachedNotoPayload = parsed
                        return parsed
                    }
                } catch (_: Exception) {}
            }
        }

        try {
            val raw = httpGetString(NOTO_API_URL)
            val parsed = parseNotoIndexJson(raw)
            if (parsed.optBoolean("ok", false) && (parsed.optJSONArray("items")?.length() ?: 0) > 0) {
                try {
                    diskCache.writeText(raw, Charsets.UTF_8)
                } catch (_: Exception) {}
                cachedNotoPayload = parsed
                return parsed
            }
        } catch (e: Exception) {
            // Fall back to stale disk cache if offline
            if (diskCache.exists() && diskCache.isFile && diskCache.length() > 1024L) {
                try {
                    val staleParsed = parseNotoIndexJson(diskCache.readText(Charsets.UTF_8))
                    if (staleParsed.optBoolean("ok", false) && (staleParsed.optJSONArray("items")?.length() ?: 0) > 0) {
                        cachedNotoPayload = staleParsed
                        return staleParsed
                    }
                } catch (_: Exception) {}
            }
            return JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "Gagal memuat emoji gerak")
                .put("items", JSONArray())
        }

        return JSONObject()
            .put("ok", false)
            .put("error", "Katalog emoji gerak kosong")
            .put("items", JSONArray())
    }

    fun searchOpenverseGifStickers(query: String, page: Int = 1): JSONObject {
        val cleanPage = page.coerceAtLeast(1)
        val cleanQ = query.trim().ifEmpty { "sticker" }
        val encodedQ = try {
            URLEncoder.encode(cleanQ, "UTF-8")
        } catch (_: Exception) {
            "sticker"
        }
        val endpoint = "$OPENVERSE_IMAGES_ENDPOINT?q=$encodedQ&extension=gif&page=$cleanPage&page_size=20"
        return try {
            val raw = httpGetString(endpoint)
            parseOpenverseImagesJson(raw, cleanPage)
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "Gagal mencari stiker GIF")
                .put("results", JSONArray())
        }
    }

    fun downloadStickerAsset(stickerJson: String): JSONObject {
        val obj = try { JSONObject(stickerJson) } catch (_: Exception) {
            return JSONObject().put("ok", false).put("error", "Data stiker tidak valid")
        }
        val rawId = obj.optString("id", "").trim()
        val safeId = sanitizeStickerId(rawId)
        val name = obj.optString("name", "Sticker Gerak").trim().ifEmpty { "Sticker Gerak" }
        val source = obj.optString("source", "noto").trim().lowercase(Locale.US)
        val fallbackW = obj.optInt("width", 512).coerceIn(64, 2048)
        val fallbackH = obj.optInt("height", 512).coerceIn(64, 2048)

        val candidates = LinkedHashSet<String>()
        listOf(
            obj.optString("webpUrl", ""),
            obj.optString("url", ""),
            obj.optString("gifUrl", ""),
            obj.optString("thumbnail", "")
        ).forEach { candidate ->
            val u = candidate.trim()
            if (u.startsWith("http://", ignoreCase = true) || u.startsWith("https://", ignoreCase = true)) {
                candidates.add(u)
            }
        }
        if (candidates.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "URL stiker tidak ditemukan")
        }

        synchronized(dlLock) {
            return downloadStickerLocked(safeId, name, source, candidates.toList(), fallbackW, fallbackH)
        }
    }

    private fun downloadStickerLocked(
        safeId: String,
        name: String,
        source: String,
        candidates: List<String>,
        fallbackW: Int,
        fallbackH: Int
    ): JSONObject {
        storageHelper.mediaDir.mkdirs()

        // Reuse already downloaded sticker file in mediaDir if valid
        val existingExts = listOf("webp", "gif", "png", "jpg")
        for (ext in existingExts) {
            val fileName = "stk_${safeId}.$ext"
            val existing = File(storageHelper.mediaDir, fileName)
            if (existing.exists() && existing.isFile && existing.length() > 128L) {
                val sniff = sniffFileFormat(existing)
                if (sniff != null) {
                    return buildStickerSuccessJson(safeId, name, source, existing, sniff.second, fallbackW, fallbackH)
                }
            }
        }

        var lastError = "Gagal mengunduh stiker"
        for (urlStr in candidates) {
            val tmpFile = File(storageHelper.mediaDir, "stk_${safeId}.tmp")
            var conn: HttpURLConnection? = null
            try {
                conn = openFollowingRedirects(urlStr)
                val code = conn.responseCode
                if (code !in 200..299) {
                    lastError = "HTTP $code"
                    continue
                }
                val contentLen = conn.contentLengthLong
                if (contentLen > MAX_STICKER_BYTES) {
                    lastError = "Ukuran stiker terlalu besar"
                    continue
                }

                val headerBuf = ByteArray(16)
                var headerRead = 0
                var totalRead = 0L

                BufferedInputStream(conn.inputStream, 16 * 1024).use { inp ->
                    FileOutputStream(tmpFile).use { out ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val n = inp.read(buf)
                            if (n <= 0) break
                            if (headerRead < headerBuf.size) {
                                val copyLen = minOf(n, headerBuf.size - headerRead)
                                System.arraycopy(buf, 0, headerBuf, headerRead, copyLen)
                                headerRead += copyLen
                            }
                            totalRead += n
                            if (totalRead > MAX_STICKER_BYTES) {
                                throw IllegalStateException("Ukuran stiker melebihi batas")
                            }
                            out.write(buf, 0, n)
                        }
                        out.flush()
                    }
                }

                val detected = detectImageFormatFromBytes(headerBuf, headerRead)
                if (detected == null || totalRead < 128L) {
                    try { tmpFile.delete() } catch (_: Exception) {}
                    lastError = "Format stiker tidak didukung"
                    continue
                }

                val (ext, mime) = detected
                val finalName = "stk_${safeId}.$ext"
                val finalFile = File(storageHelper.mediaDir, finalName)
                if (finalFile.exists()) {
                    try { finalFile.delete() } catch (_: Exception) {}
                }
                val moved = tmpFile.renameTo(finalFile)
                val targetFile = if (moved) {
                    finalFile
                } else {
                    tmpFile.copyTo(finalFile, overwrite = true)
                    try { tmpFile.delete() } catch (_: Exception) {}
                    finalFile
                }

                return buildStickerSuccessJson(safeId, name, source, targetFile, mime, fallbackW, fallbackH)
            } catch (e: Exception) {
                try { tmpFile.delete() } catch (_: Exception) {}
                lastError = e.message ?: "Gagal mengunduh stiker"
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }

        return JSONObject()
            .put("ok", false)
            .put("error", lastError)
    }

    private fun sniffFileFormat(file: File): Pair<String, String>? {
        return try {
            val buf = ByteArray(16)
            val n = FileInputStream(file).use { it.read(buf) }
            detectImageFormatFromBytes(buf, n)
        } catch (_: Exception) {
            null
        }
    }

    private fun buildStickerSuccessJson(
        safeId: String,
        name: String,
        source: String,
        file: File,
        mimeType: String,
        fallbackW: Int,
        fallbackH: Int
    ): JSONObject {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        try {
            BitmapFactory.decodeFile(file.absolutePath, opts)
        } catch (_: Throwable) {}
        val w = if (opts.outWidth > 0) opts.outWidth else fallbackW
        val h = if (opts.outHeight > 0) opts.outHeight else fallbackH
        val appUrl = "https://${MediaStorageHelper.APP_HOST}/media/${file.name}"

        val mediaItem = JSONObject().apply {
            put("id", "stk_${safeId}")
            put("name", name)
            put("type", "image")
            put("mimeType", mimeType)
            put("fileName", file.name)
            put("url", appUrl)
            put("thumbUrl", appUrl)
            put("width", w)
            put("height", h)
            put("durationMs", 3000)
            put("sizeBytes", file.length())
            put("isGif", mimeType == "image/gif" || mimeType == "image/webp")
            put("isAnimatedSticker", true)
            put("stickerSource", source)
            put("origin", "sticker_$source")
        }

        return JSONObject()
            .put("ok", true)
            .put("mediaItem", mediaItem)
    }

    private fun httpGetString(urlStr: String): String {
        var conn: HttpURLConnection? = null
        try {
            conn = openFollowingRedirects(urlStr)
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                throw IllegalStateException("HTTP $code")
            }
            return body
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    private fun openFollowingRedirects(startUrl: String): HttpURLConnection {
        var current = startUrl
        for (i in 0 until MAX_REDIRECTS) {
            val url = URL(current)
            val conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 25_000
                instanceFollowRedirects = false
                requestMethod = "GET"
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept", "application/json,image/webp,image/gif,image/*,*/*")
            }
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc.isNullOrBlank()) {
                    throw IllegalStateException("Redirect kosong ($code)")
                }
                current = URL(url, loc).toString()
                continue
            }
            return conn
        }
        throw IllegalStateException("Terlalu banyak redirect")
    }
}
