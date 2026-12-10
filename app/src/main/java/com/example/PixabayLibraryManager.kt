package com.example

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Mengelola pencarian & pengunduhan stok media Pixabay (hanya Gambar & Video):
 * - Gambar: `https://pixabay.com/api/` (foto, ilustrasi, vektor)
 * - Video: `https://pixabay.com/api/videos/` (klip MP4)
 * Filter orientasi Landscape (`width > height`) vs Portrait (`height > width`) diterapkan ketat.
 * File tersimpan permanen di `Documents/Lukris/Media/Images` & `Documents/Lukris/Media/Videos`.
 */
class PixabayLibraryManager(
    private val context: Context,
    private val storageHelper: MediaStorageHelper,
    private val apiKeyProvider: () -> String
) {
    private val ioLock = Any()

    companion object {
        const val PIXABAY_IMAGE_ENDPOINT = "https://pixabay.com/api/"
        const val PIXABAY_VIDEO_ENDPOINT = "https://pixabay.com/api/videos/"
        private const val USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
        private const val PREFS_NAME = "lukris_pixabay_media_v1"
        private const val PREFS_DOWNLOADS_KEY = "downloaded_entries_json"
        private const val PREFS_CUSTOM_API_KEY = "custom_pixabay_api_key"
        private const val MAX_DOWNLOAD_BYTES = 180L * 1024L * 1024L
        private const val MAX_REDIRECTS = 5
        private const val PER_PAGE_IMAGE = 20
        private const val PER_PAGE_VIDEO = 20
        private const val MAX_PIXABAY_WINDOW = 500
        private const val MAX_QUERY_CHARS = 100
        private const val MIN_VIDEO_ORIENTED_TARGET = 8
        private const val MAX_VIDEO_SCAN_PAGES = 3

        const val RELATIVE_ROOT = "Documents/Lukris/Media"
        const val MEDIA_TYPE_IMAGE = "image"
        const val MEDIA_TYPE_VIDEO = "video"
        const val ORIENTATION_ALL = "all"
        const val ORIENTATION_LANDSCAPE = "landscape"
        const val ORIENTATION_PORTRAIT = "portrait"

        fun normalizeMediaType(raw: String?): String {
            val v = (raw ?: "").trim().lowercase(Locale.US)
            return if (v == MEDIA_TYPE_VIDEO || v == "videos") MEDIA_TYPE_VIDEO else MEDIA_TYPE_IMAGE
        }

        fun normalizeOrientation(raw: String?): String {
            val v = (raw ?: "").trim().lowercase(Locale.US)
            return when {
                v == ORIENTATION_LANDSCAPE || v == "horizontal" -> ORIENTATION_LANDSCAPE
                v == ORIENTATION_PORTRAIT || v == "vertical" -> ORIENTATION_PORTRAIT
                else -> ORIENTATION_ALL
            }
        }

        fun normalizeImageSubType(raw: String?): String {
            return when ((raw ?: "").trim().lowercase(Locale.US)) {
                "photo", "illustration", "vector" -> raw!!.trim().lowercase(Locale.US)
                else -> "all"
            }
        }

        fun normalizeVideoSubType(raw: String?): String {
            return when ((raw ?: "").trim().lowercase(Locale.US)) {
                "film", "animation" -> raw!!.trim().lowercase(Locale.US)
                else -> "all"
            }
        }

        fun folderSegmentForType(mediaType: String): String {
            return if (normalizeMediaType(mediaType) == MEDIA_TYPE_VIDEO) "Videos" else "Images"
        }

        fun relativeFolderForType(mediaType: String): String {
            return "$RELATIVE_ROOT/${folderSegmentForType(mediaType)}"
        }

        fun matchesOrientation(width: Int, height: Int, orientation: String): Boolean {
            if (width <= 0 || height <= 0) return false
            return when (normalizeOrientation(orientation)) {
                ORIENTATION_LANDSCAPE -> width > height
                ORIENTATION_PORTRAIT -> height > width
                else -> true
            }
        }

        fun sanitizeApiKey(rawKey: String?): String {
            var k = (rawKey ?: "")
                .replace("\r", "")
                .replace("\n", "")
                .replace("\\\"", "\"")
                .trim()
            while ((k.startsWith("\"") && k.endsWith("\"")) ||
                (k.startsWith("'") && k.endsWith("'")) ||
                (k.startsWith("`") && k.endsWith("`"))
            ) {
                if (k.length < 2) break
                k = k.substring(1, k.length - 1).trim()
            }
            if (k.startsWith("PIXABAY_API_KEY=", ignoreCase = true)) {
                k = k.substringAfter('=').trim()
            }
            if (k.contains("key=", ignoreCase = true)) {
                val extracted = Regex("(?:^|[?&])key=([^&\\s]+)", RegexOption.IGNORE_CASE)
                    .find(k)
                    ?.groupValues
                    ?.getOrNull(1)
                    ?.trim()
                if (!extracted.isNullOrEmpty()) {
                    k = extracted
                }
            }
            // Strip any concatenated placeholder text injected when .env.example merges with BuildConfig.
            k = k.replace(Regex("your_pixabay_api_key_here", RegexOption.IGNORE_CASE), "").trim()
            while ((k.startsWith("\"") && k.endsWith("\"")) ||
                (k.startsWith("'") && k.endsWith("'")) ||
                (k.startsWith("`") && k.endsWith("`"))
            ) {
                if (k.length < 2) break
                k = k.substring(1, k.length - 1).trim()
            }
            // Recover from accidental BuildConfig value duplication (e.g. "<key><key>") during incremental builds.
            while (k.length >= 16 && k.length % 2 == 0) {
                val half = k.length / 2
                val first = k.substring(0, half)
                val second = k.substring(half)
                if (first == second) {
                    k = first
                } else {
                    break
                }
            }
            return k
        }

        fun isValidApiKey(rawKey: String?): Boolean {
            val trimmed = sanitizeApiKey(rawKey)
            if (trimmed.isEmpty()) return false
            if (trimmed.any { it.isWhitespace() }) return false
            val low = trimmed.lowercase(Locale.US)
            return !low.contains("your_pixabay_api_key_here") &&
                low != "null" &&
                low != "undefined"
        }

        fun isApiKeyErrorResponse(code: Int, responseBody: String): Boolean {
            if (code != 400 && code != 401 && code != 403) return false
            val rawTrim = responseBody.trim()
            if (rawTrim.startsWith("<!DOCTYPE", ignoreCase = true) ||
                rawTrim.startsWith("<html", ignoreCase = true)
            ) {
                return false
            }
            val cleanBody = rawTrim.replace(Regex("\\s+"), " ")
            return cleanBody.isEmpty() ||
                cleanBody.contains("Invalid or missing API key", ignoreCase = true) ||
                cleanBody.contains("API key", ignoreCase = true)
        }

        fun formatPixabayHttpError(code: Int, responseBody: String): String {
            val rawTrim = responseBody.trim()
            val isHtml = rawTrim.startsWith("<!DOCTYPE", ignoreCase = true) ||
                rawTrim.startsWith("<html", ignoreCase = true)
            val cleanBody = if (isHtml) {
                ""
            } else {
                rawTrim.replace(Regex("\\s+"), " ").take(140)
            }
            if (code == 400 || code == 401 || code == 403) {
                if (isHtml && code == 403) {
                    return "Akses Pixabay sementara diblokir firewall/Cloudflare (HTTP 403). Coba lagi sebentar."
                }
                val isKeyErr = isApiKeyErrorResponse(code, responseBody)
                return if (isKeyErr) {
                    "Kunci Pixabay ditolak oleh server Pixabay (HTTP $code${if (cleanBody.isNotEmpty()) ": $cleanBody" else ""}). Tempel API key yang aktif di kolom di bawah atau di panel Secrets."
                } else {
                    "Permintaan Pixabay ditolak (HTTP $code: $cleanBody)"
                }
            }
            if (code == 429) {
                return "Batas permintaan Pixabay tercapai (HTTP 429). Coba lagi sebentar."
            }
            return "Gagal memuat media Pixabay (HTTP $code${if (cleanBody.isNotEmpty()) ": $cleanBody" else ""})"
        }

        fun sanitizeTitleSegment(rawTitle: String, fallback: String): String {
            val clean = rawTitle.trim()
                .replace(Regex("[^a-zA-Z0-9._ -]"), "_")
                .replace(Regex("[_\\s]+"), "_")
                .trim('_', '.')
            return clean.take(40).ifEmpty { fallback }
        }

        fun buildSafePixabayId(rawId: String): String {
            val clean = rawId.trim().replace(Regex("[^a-zA-Z0-9_-]"), "")
            return if (clean.isNotEmpty()) clean.take(20) else System.currentTimeMillis().toString(36)
        }

        fun buildPixabayFileName(title: String, pixabayId: String, ext: String): String {
            val safeTitle = sanitizeTitleSegment(title, "Pixabay_Media")
            val safeId = buildSafePixabayId(pixabayId)
            val cleanExt = ext.trim().lowercase(Locale.US).ifEmpty { "jpg" }
            return "${safeTitle}__px_${safeId}.${cleanExt}"
        }

        fun extractPixabayIdFromFileName(fileName: String): String {
            val base = File(fileName).name.substringBeforeLast('.')
            val markerIdx = base.indexOf("__px_")
            return if (markerIdx >= 0) base.substring(markerIdx + 5).trim() else ""
        }

        fun isSafeHttpsRemoteUrl(urlStr: String?): Boolean {
            val raw = (urlStr ?: "").trim()
            if (raw.isEmpty()) return false
            val url = try { URL(raw) } catch (_: Exception) { return false }
            if (!url.protocol.equals("https", ignoreCase = true)) return false
            val host = (url.host ?: "").trim().lowercase(Locale.US)
            if (host.isEmpty()) return false
            if (host == "localhost" || host == "localhost.localdomain" || host.endsWith(".local")) return false
            if (host == "127.0.0.1" || host == "0.0.0.0" || host == "::1" || host == "[::1]") return false
            if (isPrivateOrReservedIpLiteral(host)) return false
            return true
        }

        private fun isPrivateOrReservedIpLiteral(host: String): Boolean {
            val cleaned = host.removePrefix("[").removeSuffix("]")
            val isIpLiteral = cleaned.matches(Regex("^\\d+\\.\\d+\\.\\d+\\.\\d+$")) || cleaned.contains(':')
            if (!isIpLiteral) return false
            return try {
                val addr = InetAddress.getByName(cleaned)
                addr.isAnyLocalAddress ||
                    addr.isLoopbackAddress ||
                    addr.isLinkLocalAddress ||
                    addr.isSiteLocalAddress ||
                    addr.isMulticastAddress
            } catch (_: Exception) {
                true
            }
        }

        data class VideoRenditions(
            val previewUrl: String,
            val downloadUrl: String,
            val width: Int,
            val height: Int,
            val thumbnailUrl: String,
            val sizeBytes: Long
        )

        fun resolveVideoRenditions(videosObj: JSONObject?, pictureId: String = ""): VideoRenditions? {
            if (videosObj == null) return null
            val downloadOrder = listOf("medium", "large", "small", "tiny")
            val previewOrder = listOf("small", "medium", "tiny", "large")

            var bestDownload: JSONObject? = null
            for (tier in downloadOrder) {
                val candidate = videosObj.optJSONObject(tier) ?: continue
                val url = candidate.optString("url", "").trim()
                val w = candidate.optInt("width", 0)
                val h = candidate.optInt("height", 0)
                if (url.isNotEmpty() && w > 0 && h > 0) {
                    bestDownload = candidate
                    break
                }
            }
            if (bestDownload == null) return null

            var bestPreview: JSONObject = bestDownload
            for (tier in previewOrder) {
                val candidate = videosObj.optJSONObject(tier) ?: continue
                val url = candidate.optString("url", "").trim()
                if (url.isNotEmpty()) {
                    bestPreview = candidate
                    break
                }
            }

            val thumb = sequenceOf(
                bestDownload.optString("thumbnail", ""),
                bestPreview.optString("thumbnail", ""),
                videosObj.optJSONObject("medium")?.optString("thumbnail", "") ?: "",
                videosObj.optJSONObject("small")?.optString("thumbnail", "") ?: "",
                videosObj.optJSONObject("tiny")?.optString("thumbnail", "") ?: "",
                if (pictureId.isNotBlank()) "https://i.vimeocdn.com/video/${pictureId}_640x360.jpg" else ""
            ).map { it.trim() }.firstOrNull { isSafeHttpsRemoteUrl(it) } ?: ""

            val dlUrl = bestDownload.optString("url", "").trim()
            val pvUrl = bestPreview.optString("url", "").trim().ifEmpty { dlUrl }
            if (!isSafeHttpsRemoteUrl(dlUrl)) return null

            return VideoRenditions(
                previewUrl = if (isSafeHttpsRemoteUrl(pvUrl)) pvUrl else dlUrl,
                downloadUrl = dlUrl,
                width = bestDownload.optInt("width", 0),
                height = bestDownload.optInt("height", 0),
                thumbnailUrl = thumb,
                sizeBytes = bestDownload.optLong("size", 0L).coerceAtLeast(0L)
            )
        }

        fun parseImageSearchResponse(
            body: String,
            orientation: String,
            page: Int,
            downloadedById: Map<String, JSONObject> = emptyMap()
        ): JSONObject {
            val normOrient = normalizeOrientation(orientation)
            val parsed = JSONObject(body)
            val totalHits = parsed.optInt("totalHits", 0)
            val hits = parsed.optJSONArray("hits") ?: JSONArray()
            val outArr = JSONArray()

            for (i in 0 until hits.length()) {
                val hit = hits.optJSONObject(i) ?: continue
                val id = hit.optString("id", "").trim()
                if (id.isEmpty()) continue
                val safeId = buildSafePixabayId(id)

                val imgW = hit.optInt("imageWidth", 0).takeIf { it > 0 }
                    ?: hit.optInt("webformatWidth", 0).takeIf { it > 0 }
                    ?: hit.optInt("previewWidth", 0)
                val imgH = hit.optInt("imageHeight", 0).takeIf { it > 0 }
                    ?: hit.optInt("webformatHeight", 0).takeIf { it > 0 }
                    ?: hit.optInt("previewHeight", 0)

                if (!matchesOrientation(imgW, imgH, normOrient)) continue

                val webUrl = hit.optString("webformatURL", "").trim()
                val largeUrl = hit.optString("largeImageURL", "").trim()
                val previewSmallUrl = hit.optString("previewURL", "").trim()
                val downloadUrl = listOf(largeUrl, webUrl, previewSmallUrl).firstOrNull { isSafeHttpsRemoteUrl(it) } ?: continue
                val thumbUrl = listOf(webUrl, previewSmallUrl, downloadUrl).firstOrNull { isSafeHttpsRemoteUrl(it) } ?: downloadUrl
                val modalPreviewUrl = listOf(largeUrl, webUrl, thumbUrl).firstOrNull { isSafeHttpsRemoteUrl(it) } ?: downloadUrl

                val tags = hit.optString("tags", "").trim()
                val user = hit.optString("user", "").trim().ifEmpty { "Pixabay Creator" }
                val title = tags.split(',').firstOrNull()?.trim()?.replaceFirstChar {
                    if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString()
                }?.ifEmpty { "Pixabay Image #$safeId" } ?: "Pixabay Image #$safeId"

                val existing = downloadedById[safeId]
                outArr.put(JSONObject().apply {
                    put("id", safeId)
                    put("pixabayId", safeId)
                    put("mediaType", MEDIA_TYPE_IMAGE)
                    put("orientation", normOrient)
                    put("title", title)
                    put("tags", tags)
                    put("user", user)
                    put("width", imgW)
                    put("height", imgH)
                    put("durationMs", 0L)
                    put("sizeBytes", hit.optLong("imageSize", 0L))
                    put("thumbUrl", thumbUrl)
                    put("previewUrl", modalPreviewUrl)
                    put("downloadUrl", downloadUrl)
                    put("imageType", hit.optString("type", "photo"))
                    put("downloaded", existing != null)
                    if (existing != null) put("mediaItem", existing)
                })
            }

            val cappedTotal = min(totalHits, MAX_PIXABAY_WINDOW)
            val hasMore = (page * PER_PAGE_IMAGE) < cappedTotal && hits.length() > 0
            return JSONObject().apply {
                put("ok", true)
                put("mediaType", MEDIA_TYPE_IMAGE)
                put("orientation", normOrient)
                put("page", page)
                put("nextPage", page + 1)
                put("totalHits", totalHits)
                put("hasMore", hasMore)
                put("results", outArr)
            }
        }

        fun parseVideoSearchPage(
            body: String,
            orientation: String,
            downloadedById: Map<String, JSONObject> = emptyMap()
        ): Triple<List<JSONObject>, Int, Int> {
            val normOrient = normalizeOrientation(orientation)
            val parsed = JSONObject(body)
            val totalHits = parsed.optInt("totalHits", 0)
            val hits = parsed.optJSONArray("hits") ?: JSONArray()
            val list = ArrayList<JSONObject>()

            for (i in 0 until hits.length()) {
                val hit = hits.optJSONObject(i) ?: continue
                val id = hit.optString("id", "").trim()
                if (id.isEmpty()) continue
                val safeId = buildSafePixabayId(id)
                val pictureId = hit.optString("picture_id", "").trim()
                val rend = resolveVideoRenditions(hit.optJSONObject("videos"), pictureId) ?: continue
                if (!matchesOrientation(rend.width, rend.height, normOrient)) continue

                val tags = hit.optString("tags", "").trim()
                val user = hit.optString("user", "").trim().ifEmpty { "Pixabay Creator" }
                val durSec = hit.optInt("duration", 0).coerceAtLeast(0)
                val title = tags.split(',').firstOrNull()?.trim()?.replaceFirstChar {
                    if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString()
                }?.ifEmpty { "Pixabay Video #$safeId" } ?: "Pixabay Video #$safeId"

                val existing = downloadedById[safeId]
                list.add(JSONObject().apply {
                    put("id", safeId)
                    put("pixabayId", safeId)
                    put("mediaType", MEDIA_TYPE_VIDEO)
                    put("orientation", normOrient)
                    put("title", title)
                    put("tags", tags)
                    put("user", user)
                    put("width", rend.width)
                    put("height", rend.height)
                    put("durationSec", durSec)
                    put("durationMs", durSec * 1000L)
                    put("sizeBytes", rend.sizeBytes)
                    put("thumbUrl", rend.thumbnailUrl)
                    put("previewUrl", rend.previewUrl)
                    put("downloadUrl", rend.downloadUrl)
                    put("videoType", hit.optString("type", "film"))
                    put("downloaded", existing != null)
                    if (existing != null) put("mediaItem", existing)
                })
            }

            return Triple(list, hits.length(), totalHits)
        }
    }

    @Suppress("DEPRECATION")
    private fun getDirectTypeDir(mediaType: String): File {
        val docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
        return File(docs, "Lukris/Media/${folderSegmentForType(mediaType)}")
    }

    fun saveCustomApiKey(rawKey: String?): JSONObject {
        val clean = sanitizeApiKey(rawKey)
        if (!isValidApiKey(clean)) {
            return JSONObject()
                .put("ok", false)
                .put("hasKey", getSavedCustomApiKey().isNotEmpty())
                .put("error", "API key Pixabay tidak valid atau kosong.")
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(PREFS_CUSTOM_API_KEY, clean)
            .apply()
        return JSONObject().put("ok", true).put("hasKey", true)
    }

    fun clearCustomApiKey(): JSONObject {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(PREFS_CUSTOM_API_KEY)
            .apply()
        return JSONObject().put("ok", true).put("hasKey", false)
    }

    fun getSavedCustomApiKey(): String {
        return try {
            val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(PREFS_CUSTOM_API_KEY, "") ?: ""
            val clean = sanitizeApiKey(raw)
            if (isValidApiKey(clean)) clean else ""
        } catch (_: Exception) {
            ""
        }
    }

    fun searchPixabayMedia(
        mediaType: String,
        query: String,
        orientation: String,
        page: Int = 1,
        subType: String = "all"
    ): JSONObject {
        val savedCustom = getSavedCustomApiKey()
        val provided = sanitizeApiKey(apiKeyProvider())
        val apiKey = if (isValidApiKey(savedCustom)) {
            savedCustom
        } else if (isValidApiKey(provided)) {
            provided
        } else {
            ""
        }
        if (apiKey.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("needsApiKey", true)
                .put("error", "API Key Pixabay belum diatur. Tempel API key Anda di bawah ini untuk menampilkan gambar & video.")
                .put("results", JSONArray())
        }

        val normType = normalizeMediaType(mediaType)
        val normOrient = normalizeOrientation(orientation)
        val maxAllowedPage = (MAX_PIXABAY_WINDOW / PER_PAGE_IMAGE).coerceAtLeast(1)
        val cleanPage = page.coerceIn(1, maxAllowedPage)
        val cleanQuery = query.trim().take(MAX_QUERY_CHARS)

        return if (normType == MEDIA_TYPE_VIDEO) {
            searchPixabayVideos(apiKey, cleanQuery, normOrient, cleanPage, normalizeVideoSubType(subType))
        } else {
            searchPixabayImages(apiKey, cleanQuery, normOrient, cleanPage, normalizeImageSubType(subType))
        }
    }

    private fun searchPixabayImages(
        apiKey: String,
        cleanQuery: String,
        normOrient: String,
        cleanPage: Int,
        imageType: String
    ): JSONObject {
        val pixOrient = when (normOrient) {
            ORIENTATION_PORTRAIT -> "vertical"
            ORIENTATION_LANDSCAPE -> "horizontal"
            else -> "all"
        }
        val params = StringBuilder()
            .append("key=").append(URLEncoder.encode(apiKey, "UTF-8"))
            .append("&image_type=").append(URLEncoder.encode(imageType, "UTF-8"))
            .append("&orientation=").append(pixOrient)
            .append("&safesearch=true")
            .append("&page=").append(cleanPage)
            .append("&per_page=").append(PER_PAGE_IMAGE)
        if (cleanQuery.isNotEmpty()) {
            params.append("&q=").append(URLEncoder.encode(cleanQuery, "UTF-8"))
        }

        val requestUrl = "$PIXABAY_IMAGE_ENDPOINT?$params"
        return try {
            val (code, body) = executeHttpGetText(requestUrl)
            if (code !in 200..299) {
                val errHint = formatPixabayHttpError(code, body)
                val isKeyErr = isApiKeyErrorResponse(code, body)
                NativeRuntimeLogStore.log("pixabay", "warn", "Pixabay image HTTP $code: ${body.trim().take(120)}", "PixabayLibrary")
                return JSONObject()
                    .put("ok", false)
                    .put("needsApiKey", isKeyErr)
                    .put("error", errHint)
                    .put("results", JSONArray())
            }

            val downloadedById = buildDownloadedLookupByPixabayId(MEDIA_TYPE_IMAGE)
            parseImageSearchResponse(body, normOrient, cleanPage, downloadedById).apply {
                put("query", cleanQuery)
                put("subType", imageType)
            }
        } catch (t: Throwable) {
            NativeRuntimeLogStore.log("pixabay", "warn", "Pixabay image search error: ${t.message}", "PixabayLibrary")
            JSONObject()
                .put("ok", false)
                .put("error", "Gagal menghubungi Pixabay Images: ${t.message ?: "Network error"}")
                .put("results", JSONArray())
        }
    }

    private fun searchPixabayVideos(
        apiKey: String,
        cleanQuery: String,
        normOrient: String,
        startPage: Int,
        videoType: String
    ): JSONObject {
        val downloadedById = buildDownloadedLookupByPixabayId(MEDIA_TYPE_VIDEO)
        val collected = ArrayList<JSONObject>()
        val seenIds = HashSet<String>()
        var currentPage = startPage
        var lastFetchedPage = startPage
        var totalHits = 0
        var lastRawCount = 0

        try {
            val maxPages = if (normOrient == ORIENTATION_ALL) 1 else MAX_VIDEO_SCAN_PAGES
            for (attempt in 0 until maxPages) {
                val params = StringBuilder()
                    .append("key=").append(URLEncoder.encode(apiKey, "UTF-8"))
                    .append("&video_type=").append(URLEncoder.encode(videoType, "UTF-8"))
                    .append("&safesearch=true")
                    .append("&page=").append(currentPage)
                    .append("&per_page=").append(PER_PAGE_VIDEO)
                if (cleanQuery.isNotEmpty()) {
                    params.append("&q=").append(URLEncoder.encode(cleanQuery, "UTF-8"))
                }

                val requestUrl = "$PIXABAY_VIDEO_ENDPOINT?$params"
                val (code, body) = executeHttpGetText(requestUrl)
                if (code !in 200..299) {
                    if (collected.isNotEmpty()) break
                    val errHint = formatPixabayHttpError(code, body)
                    val isKeyErr = isApiKeyErrorResponse(code, body)
                    NativeRuntimeLogStore.log("pixabay", "warn", "Pixabay video HTTP $code: ${body.trim().take(120)}", "PixabayLibrary")
                    return JSONObject()
                        .put("ok", false)
                        .put("needsApiKey", isKeyErr)
                        .put("error", errHint)
                        .put("results", JSONArray())
                }

                val (pageItems, rawCount, total) = parseVideoSearchPage(body, normOrient, downloadedById)
                lastFetchedPage = currentPage
                lastRawCount = rawCount
                totalHits = max(totalHits, total)

                for (item in pageItems) {
                    val id = item.optString("id")
                    if (seenIds.add(id)) {
                        collected.add(item)
                    }
                }

                val cappedTotal = min(totalHits, MAX_PIXABAY_WINDOW)
                val maxVideoPage = (MAX_PIXABAY_WINDOW / PER_PAGE_VIDEO).coerceAtLeast(1)
                val morePagesAvailable = (currentPage * PER_PAGE_VIDEO) < cappedTotal && rawCount > 0 && currentPage < maxVideoPage
                if (collected.size >= MIN_VIDEO_ORIENTED_TARGET || !morePagesAvailable) {
                    break
                }
                currentPage += 1
            }

            val outArr = JSONArray().apply { collected.forEach { put(it) } }
            val cappedTotal = min(totalHits, MAX_PIXABAY_WINDOW)
            val hasMore = (lastFetchedPage * PER_PAGE_VIDEO) < cappedTotal && lastRawCount > 0
            return JSONObject().apply {
                put("ok", true)
                put("mediaType", MEDIA_TYPE_VIDEO)
                put("orientation", normOrient)
                put("query", cleanQuery)
                put("subType", videoType)
                put("page", startPage)
                put("nextPage", lastFetchedPage + 1)
                put("totalHits", totalHits)
                put("hasMore", hasMore)
                put("results", outArr)
            }
        } catch (t: Throwable) {
            NativeRuntimeLogStore.log("pixabay", "warn", "Pixabay video search error: ${t.message}", "PixabayLibrary")
            return JSONObject()
                .put("ok", false)
                .put("error", "Gagal menghubungi Pixabay Videos: ${t.message ?: "Network error"}")
                .put("results", JSONArray())
        }
    }

    private fun executeHttpGetText(requestUrl: String): Pair<Int, String> {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(requestUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 16_000
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            code to body
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    fun downloadPixabayAsset(
        itemJson: String,
        onProgress: (Int) -> Unit = {}
    ): JSONObject {
        val item = try {
            JSONObject(itemJson)
        } catch (_: Exception) {
            return JSONObject().put("ok", false).put("error", "Data media Pixabay tidak valid")
        }

        val mediaType = normalizeMediaType(item.optString("mediaType", MEDIA_TYPE_IMAGE))
        val rawId = item.optString("pixabayId", item.optString("id", "")).trim()
        val safeId = buildSafePixabayId(rawId)
        val title = item.optString("title", if (mediaType == MEDIA_TYPE_VIDEO) "Pixabay Video" else "Pixabay Image").trim()
        val user = item.optString("user", "Pixabay Creator").trim()
        val orientation = normalizeOrientation(item.optString("orientation", ORIENTATION_LANDSCAPE))
        val remoteUrl = item.optString("downloadUrl", item.optString("previewUrl", "")).trim()

        if (rawId.isEmpty() || !isSafeHttpsRemoteUrl(remoteUrl)) {
            return JSONObject().put("ok", false).put("error", "URL unduhan Pixabay tidak valid atau tidak aman")
        }

        val mediaId = "px_${if (mediaType == MEDIA_TYPE_VIDEO) "vid" else "img"}_${safeId}"
        val folderRelPath = relativeFolderForType(mediaType)

        findExistingDownloadedItem(mediaType, safeId)?.let { existing ->
            registerMediaSourceForEntry(existing)
            onProgress(100)
            return JSONObject().apply {
                put("ok", true)
                put("alreadyDownloaded", true)
                put("mediaType", mediaType)
                put("folderPath", folderRelPath)
                put("mediaItem", existing)
            }
        }

        val tmpFile = File(context.cacheDir, "px_dl_${safeId}_${System.nanoTime()}.tmp")
        var conn: HttpURLConnection? = null
        try {
            onProgress(5)
            val pair = openFollowingSafeHttpsRedirects(remoteUrl, mediaType)
            conn = pair.first
            val finalUrl = pair.second
            val contentType = conn.contentType
            val mimePrefix = (contentType ?: "").substringBefore(';').trim().lowercase(Locale.US)
            if (mimePrefix.startsWith("text/") || mimePrefix == "application/json") {
                return JSONObject().put("ok", false).put("error", "Respons unduhan bukan file media valid")
            }

            val contentLength = conn.contentLengthLong
            if (contentLength > MAX_DOWNLOAD_BYTES) {
                return JSONObject().put("ok", false).put("error", "Ukuran media terlalu besar (>180 MB)")
            }

            var totalReadBytes = 0L
            BufferedInputStream(conn.inputStream, 32 * 1024).use { inp ->
                FileOutputStream(tmpFile).use { out ->
                    val buf = ByteArray(16 * 1024)
                    var lastPct = 5
                    while (true) {
                        val n = inp.read(buf)
                        if (n <= 0) break
                        totalReadBytes += n
                        if (totalReadBytes > MAX_DOWNLOAD_BYTES) {
                            throw IllegalStateException("File melebihi batas 180 MB")
                        }
                        out.write(buf, 0, n)
                        val pct = if (contentLength > 0L) {
                            (5 + ((totalReadBytes * 85L) / contentLength).toInt()).coerceIn(5, 90)
                        } else {
                            min(88, 10 + (totalReadBytes / (128 * 1024)).toInt() * 5)
                        }
                        if (pct >= lastPct + 4) {
                            lastPct = pct
                            onProgress(pct)
                        }
                    }
                    out.flush()
                }
            }

            if (!tmpFile.exists() || totalReadBytes <= 0L) {
                return JSONObject().put("ok", false).put("error", "File unduhan kosong")
            }

            val ext = resolveMediaExtension(mediaType, finalUrl.ifEmpty { remoteUrl }, contentType)
            val mimeType = mimeTypeForExt(mediaType, ext, contentType)
            val diskFileName = buildPixabayFileName(title, safeId, ext)
            val virtualFileName = "${mediaId}.${ext}"

            onProgress(92)

            var width = item.optInt("width", 0)
            var height = item.optInt("height", 0)
            var durationMs = if (mediaType == MEDIA_TYPE_VIDEO) item.optLong("durationMs", 5000L) else 5000L
            var thumbUrl = ""

            if (mediaType == MEDIA_TYPE_IMAGE) {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                try { BitmapFactory.decodeFile(tmpFile.absolutePath, opts) } catch (_: Throwable) {}
                if (opts.outWidth > 0 && opts.outHeight > 0) {
                    width = opts.outWidth
                    height = opts.outHeight
                }
            } else {
                val probed = probeLocalVideoAndCreateThumb(tmpFile, mediaId)
                if (probed.width > 0 && probed.height > 0) {
                    width = probed.width
                    height = probed.height
                }
                if (probed.durationMs > 0L) durationMs = probed.durationMs
                thumbUrl = probed.thumbUrl
            }

            onProgress(95)
            val savedLocation = writeTempMediaToFolder(
                tmpFile = tmpFile,
                mediaType = mediaType,
                displayFileName = diskFileName,
                mimeType = mimeType
            ) ?: return JSONObject().put("ok", false).put("error", "Gagal menyimpan ke $folderRelPath")

            val actualDisplayPath = "$folderRelPath/$diskFileName"
            val appMediaUrl = "https://${MediaStorageHelper.APP_HOST}/media/$virtualFileName"
            if (mediaType == MEDIA_TYPE_IMAGE) {
                thumbUrl = appMediaUrl
            } else if (thumbUrl.isBlank()) {
                thumbUrl = item.optString("thumbUrl", "").takeIf { isSafeHttpsRemoteUrl(it) } ?: ""
            }

            MediaStorageHelper.registerSourceEntry(
                MediaStorageHelper.SourceEntry(
                    mediaId = mediaId,
                    fileName = virtualFileName,
                    name = diskFileName,
                    sourceUri = savedLocation.sourceUri,
                    sourcePath = savedLocation.sourcePath,
                    displayPath = actualDisplayPath,
                    sizeBytes = totalReadBytes,
                    lastModified = System.currentTimeMillis(),
                    fileFingerprint = "",
                    mimeType = mimeType,
                    width = width,
                    height = height,
                    durationMs = durationMs
                )
            )

            val resolvedOrientation = when {
                width > height -> ORIENTATION_LANDSCAPE
                height > width -> ORIENTATION_PORTRAIT
                else -> orientation
            }

            val entryJson = JSONObject().apply {
                put("id", mediaId)
                put("pixabayId", safeId)
                put("mediaType", mediaType)
                put("orientation", resolvedOrientation)
                put("title", title)
                put("displayTitle", title)
                put("user", user)
                put("creator", user)
                put("folderPath", folderRelPath)
                put("displayPath", actualDisplayPath)
                put("name", diskFileName)
                put("type", mediaType)
                put("mimeType", mimeType)
                put("fileName", virtualFileName)
                put("url", appMediaUrl)
                put("thumbUrl", thumbUrl)
                put("sourceUri", savedLocation.sourceUri)
                put("sourcePath", savedLocation.sourcePath)
                put("width", width)
                put("height", height)
                put("durationMs", durationMs)
                put("sizeBytes", totalReadBytes)
                put("hasAudio", false)
                put("isGif", ext == "gif")
                put("origin", "pixabay_$mediaType")
                put("downloaded", true)
                put("downloadedAt", System.currentTimeMillis())
            }
            persistDownloadedEntry(entryJson)
            onProgress(100)
            NativeRuntimeLogStore.log(
                "pixabay",
                "ok",
                "Unduh Pixabay ($mediaType) tersimpan: $actualDisplayPath (${totalReadBytes / 1024} KB)",
                "PixabayLibrary"
            )
            return JSONObject().apply {
                put("ok", true)
                put("alreadyDownloaded", false)
                put("mediaType", mediaType)
                put("folderPath", folderRelPath)
                put("mediaItem", entryJson)
            }
        } catch (t: Throwable) {
            NativeRuntimeLogStore.log("pixabay", "error", "Gagal unduh Pixabay: ${t.message}", "PixabayLibrary")
            return JSONObject()
                .put("ok", false)
                .put("error", "Gagal mengunduh media: ${t.message ?: "Download failed"}")
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
            try { tmpFile.delete() } catch (_: Exception) {}
        }
    }

    fun listDownloadedPixabayMedia(): JSONObject {
        val persisted = loadPersistedEntriesMap()
        val images = ArrayList<JSONObject>()
        val videos = ArrayList<JSONObject>()
        val validPersisted = LinkedHashMap<String, JSONObject>()

        for ((key, item) in persisted) {
            if (!verifyDownloadedEntryExists(item)) continue
            validPersisted[key] = item
            registerMediaSourceForEntry(item)
            if (normalizeMediaType(item.optString("mediaType", item.optString("type"))) == MEDIA_TYPE_VIDEO) {
                videos.add(item)
            } else {
                images.add(item)
            }
        }
        if (validPersisted.size != persisted.size) {
            savePersistedEntriesMap(validPersisted)
        }

        val imgArr = JSONArray().apply {
            images.sortedByDescending { it.optLong("downloadedAt", 0L) }.forEach { put(it) }
        }
        val vidArr = JSONArray().apply {
            videos.sortedByDescending { it.optLong("downloadedAt", 0L) }.forEach { put(it) }
        }

        return JSONObject().apply {
            put("ok", true)
            put("imageFolder", relativeFolderForType(MEDIA_TYPE_IMAGE))
            put("videoFolder", relativeFolderForType(MEDIA_TYPE_VIDEO))
            put("images", imgArr)
            put("videos", vidArr)
        }
    }

    fun deleteDownloadedPixabayMedia(mediaId: String): JSONObject {
        val cleanId = mediaId.trim()
        if (cleanId.isEmpty()) return JSONObject().put("ok", false)
        synchronized(ioLock) {
            val map = loadPersistedEntriesMap()
            val entry = map.remove(cleanId) ?: return JSONObject().put("ok", false)
            savePersistedEntriesMap(map)
            val sUri = entry.optString("sourceUri", "").trim()
            if (sUri.isNotEmpty()) {
                try { context.contentResolver.delete(Uri.parse(sUri), null, null) } catch (_: Exception) {}
            }
            val sPath = entry.optString("sourcePath", "").trim()
            if (sPath.isNotEmpty()) {
                try { File(sPath).delete() } catch (_: Exception) {}
            }
        }
        return JSONObject().put("ok", true)
    }

    private fun openFollowingSafeHttpsRedirects(
        startUrl: String,
        mediaType: String
    ): Pair<HttpURLConnection, String> {
        var currentUrl = startUrl
        for (hop in 0..MAX_REDIRECTS) {
            if (!isSafeHttpsRemoteUrl(currentUrl)) {
                throw IllegalStateException("URL redirect tidak diizinkan")
            }
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = 14_000
                readTimeout = 30_000
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty(
                    "Accept",
                    if (mediaType == MEDIA_TYPE_VIDEO) "video/*, */*;q=0.8" else "image/*, */*;q=0.8"
                )
            }
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")?.trim()
                conn.disconnect()
                if (loc.isNullOrEmpty()) throw IllegalStateException("Redirect URL kosong")
                currentUrl = URL(URL(currentUrl), loc).toString()
                continue
            }
            if (code !in 200..299) {
                conn.disconnect()
                throw IllegalStateException("HTTP $code")
            }
            return conn to currentUrl
        }
        throw IllegalStateException("Terlalu banyak redirect")
    }

    private fun resolveMediaExtension(mediaType: String, urlStr: String, contentType: String?): String {
        val mime = (contentType ?: "").substringBefore(';').trim().lowercase(Locale.US)
        if (mediaType == MEDIA_TYPE_VIDEO) {
            when (mime) {
                "video/mp4" -> return "mp4"
                "video/webm" -> return "webm"
                "video/quicktime" -> return "mov"
            }
            val ext = urlStr.substringBefore('?').substringBefore('#').substringAfterLast('.', "").lowercase(Locale.US)
            if (ext in setOf("mp4", "mov", "webm", "m4v")) return ext
            return "mp4"
        } else {
            when (mime) {
                "image/jpeg", "image/jpg" -> return "jpg"
                "image/png" -> return "png"
                "image/webp" -> return "webp"
                "image/gif" -> return "gif"
            }
            val ext = urlStr.substringBefore('?').substringBefore('#').substringAfterLast('.', "").lowercase(Locale.US)
            if (ext in setOf("jpg", "jpeg", "png", "webp", "gif")) return if (ext == "jpeg") "jpg" else ext
            val fromMime = if (mime.isNotEmpty()) {
                try { MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.lowercase(Locale.US) } catch (_: Throwable) { null }
            } else null
            if (!fromMime.isNullOrBlank() && fromMime in setOf("jpg", "jpeg", "png", "webp", "gif")) {
                return if (fromMime == "jpeg") "jpg" else fromMime
            }
            return "jpg"
        }
    }

    private fun mimeTypeForExt(mediaType: String, ext: String, fallbackContentType: String?): String {
        val clean = ext.trim().lowercase(Locale.US)
        return if (mediaType == MEDIA_TYPE_VIDEO) {
            when (clean) {
                "webm" -> "video/webm"
                "mov" -> "video/quicktime"
                else -> "video/mp4"
            }
        } else {
            when (clean) {
                "png" -> "image/png"
                "webp" -> "image/webp"
                "gif" -> "image/gif"
                else -> (fallbackContentType ?: "").substringBefore(';').trim().ifEmpty { "image/jpeg" }
            }
        }
    }

    private data class ProbedVideoInfo(
        val width: Int,
        val height: Int,
        val durationMs: Long,
        val thumbUrl: String
    )

    private fun probeLocalVideoAndCreateThumb(videoFile: File, mediaId: String): ProbedVideoInfo {
        val retriever = MediaMetadataRetriever()
        var width = 0
        var height = 0
        var durationMs = 0L
        var thumbUrl = ""
        try {
            retriever.setDataSource(videoFile.absolutePath)
            width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            val rot = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            if (rot == 90 || rot == 270) {
                val tmp = width; width = height; height = tmp
            }
            durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            val targetUs = if (durationMs > 800L) 350_000L else 0L
            val bmp = try {
                retriever.getFrameAtTime(targetUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    ?: retriever.frameAtTime
            } catch (_: Throwable) { null }
            if (bmp != null) {
                val thumbName = "thumb_${mediaId}.jpg"
                val thumbFile = File(storageHelper.thumbsDir, thumbName)
                try {
                    saveScaledThumbnail(bmp, thumbFile)
                    thumbUrl = "https://${MediaStorageHelper.APP_HOST}/thumbs/$thumbName"
                } catch (_: Exception) {
                } finally {
                    try { bmp.recycle() } catch (_: Exception) {}
                }
            }
        } catch (_: Throwable) {
        } finally {
            try { retriever.release() } catch (_: Exception) {}
        }
        return ProbedVideoInfo(width, height, durationMs, thumbUrl)
    }

    private fun saveScaledThumbnail(src: Bitmap, outFile: File) {
        outFile.parentFile?.mkdirs()
        val maxDim = 480
        val w = src.width.coerceAtLeast(1)
        val h = src.height.coerceAtLeast(1)
        val scale = min(1f, maxDim.toFloat() / max(w, h).toFloat())
        val targetW = (w * scale).roundToInt().coerceAtLeast(2)
        val targetH = (h * scale).roundToInt().coerceAtLeast(2)
        val scaled = if (scale < 0.99f) Bitmap.createScaledBitmap(src, targetW, targetH, true) else src
        try {
            FileOutputStream(outFile).use { fos ->
                scaled.compress(Bitmap.CompressFormat.JPEG, 84, fos)
                fos.flush()
            }
        } finally {
            if (scaled !== src) {
                try { scaled.recycle() } catch (_: Exception) {}
            }
        }
    }

    private data class SavedFileLocation(
        val sourceUri: String,
        val sourcePath: String
    )

    private fun writeTempMediaToFolder(
        tmpFile: File,
        mediaType: String,
        displayFileName: String,
        mimeType: String
    ): SavedFileLocation? {
        val relFolder = relativeFolderForType(mediaType)
        val directDir = getDirectTypeDir(mediaType)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val resolver = context.contentResolver
                val collection = MediaStore.Files.getContentUri("external")

                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, displayFileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relFolder)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = resolver.insert(collection, values)
                if (uri != null) {
                    resolver.openOutputStream(uri, "wt")?.use { out ->
                        tmpFile.inputStream().use { inp -> inp.copyTo(out, 32 * 1024) }
                        out.flush()
                    }
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)

                    val directCandidate = File(directDir, displayFileName)
                    val sPath = if (directCandidate.exists() && directCandidate.isFile && directCandidate.canRead()) {
                        directCandidate.absolutePath
                    } else ""
                    return SavedFileLocation(sourceUri = uri.toString(), sourcePath = sPath)
                }
            } catch (e: Exception) {
                NativeRuntimeLogStore.log("pixabay", "warn", "MediaStore write $relFolder fallback ke File: ${e.message}", "PixabayLibrary")
            }
        }

        return try {
            directDir.mkdirs()
            val outFile = File(directDir, displayFileName)
            tmpFile.inputStream().use { inp ->
                FileOutputStream(outFile).use { out ->
                    inp.copyTo(out, 32 * 1024)
                    out.flush()
                }
            }
            if (!outFile.exists() || outFile.length() <= 0L) return null
            try {
                MediaScannerConnection.scanFile(context, arrayOf(outFile.absolutePath), arrayOf(mimeType), null)
            } catch (_: Exception) {}
            SavedFileLocation(sourceUri = Uri.fromFile(outFile).toString(), sourcePath = outFile.absolutePath)
        } catch (_: Exception) {
            null
        }
    }

    private fun findExistingDownloadedItem(mediaType: String, safePixabayId: String): JSONObject? {
        val byId = buildDownloadedLookupByPixabayId(mediaType)
        return byId[safePixabayId]
    }

    private fun buildDownloadedLookupByPixabayId(mediaType: String): Map<String, JSONObject> {
        val normType = normalizeMediaType(mediaType)
        val out = LinkedHashMap<String, JSONObject>()
        val persisted = loadPersistedEntriesMap()
        for (item in persisted.values) {
            if (normalizeMediaType(item.optString("mediaType", item.optString("type"))) != normType) continue
            if (!verifyDownloadedEntryExists(item)) continue
            registerMediaSourceForEntry(item)
            val pxId = item.optString("pixabayId", "").trim()
            if (pxId.isNotEmpty()) out[pxId] = item
        }
        return out
    }

    private fun registerMediaSourceForEntry(entry: JSONObject) {
        val mediaId = entry.optString("id", "").trim()
        val fileName = entry.optString("fileName", "").trim()
        val sUri = entry.optString("sourceUri", "").trim()
        val sPath = entry.optString("sourcePath", "").trim()
        if (mediaId.isEmpty() || fileName.isEmpty() || (sUri.isEmpty() && sPath.isEmpty())) return
        MediaStorageHelper.registerSourceEntry(
            MediaStorageHelper.SourceEntry(
                mediaId = mediaId,
                fileName = fileName,
                name = entry.optString("name", fileName),
                sourceUri = sUri,
                sourcePath = sPath,
                displayPath = entry.optString("displayPath", sPath),
                sizeBytes = entry.optLong("sizeBytes", 0L),
                lastModified = entry.optLong("downloadedAt", System.currentTimeMillis()),
                fileFingerprint = "",
                mimeType = entry.optString("mimeType", ""),
                width = entry.optInt("width", 0),
                height = entry.optInt("height", 0),
                durationMs = entry.optLong("durationMs", 0L)
            )
        )
    }

    private fun verifyDownloadedEntryExists(entry: JSONObject): Boolean {
        val sPath = entry.optString("sourcePath", "").trim()
        if (sPath.isNotEmpty()) {
            val f = File(sPath)
            if (f.exists() && f.isFile && f.length() > 0L) return true
        }
        val sUri = entry.optString("sourceUri", "").trim()
        if (sUri.isNotEmpty()) {
            try {
                context.contentResolver.openFileDescriptor(Uri.parse(sUri), "r")?.use { pfd ->
                    return pfd.statSize > 0L || pfd.statSize == -1L
                }
            } catch (_: Exception) {}
        }
        return false
    }

    private fun persistDownloadedEntry(entry: JSONObject) {
        val id = entry.optString("id", "").trim()
        if (id.isEmpty()) return
        synchronized(ioLock) {
            val map = loadPersistedEntriesMap()
            map[id] = entry
            savePersistedEntriesMap(map)
        }
    }

    private fun loadPersistedEntriesMap(): LinkedHashMap<String, JSONObject> {
        val out = LinkedHashMap<String, JSONObject>()
        try {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val raw = prefs.getString(PREFS_DOWNLOADS_KEY, "[]") ?: "[]"
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isNotEmpty()) out[id] = obj
            }
        } catch (_: Exception) {}
        return out
    }

    private fun savePersistedEntriesMap(map: Map<String, JSONObject>) {
        try {
            val arr = JSONArray().apply { map.values.forEach { put(it) } }
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(PREFS_DOWNLOADS_KEY, arr.toString())
                .apply()
        } catch (_: Exception) {}
    }
}
