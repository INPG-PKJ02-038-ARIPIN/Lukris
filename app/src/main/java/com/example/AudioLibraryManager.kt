package com.example

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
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
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import kotlin.math.min

/**
 * Mengelola pencarian Openverse Audio API, pengunduhan wajib sebelum putar ke:
 * - Documents/Lukris/Audio/Musik
 * - Documents/Lukris/Audio/Effect
 * serta pemindaian daftar file audio terunduh berdasarkan kategori.
 */
class AudioLibraryManager(
    private val context: Context,
    private val storageHelper: MediaStorageHelper
) {
    private val ioLock = Any()

    companion object {
        private const val OPENVERSE_AUDIO_ENDPOINT = "https://api.openverse.org/v1/audio/"
        private const val LOTSOFSOUNDS_ORIGIN = "https://api.lotsofsounds.com"
        private const val LOTSOFSOUNDS_SAMPLE_ENDPOINT = "$LOTSOFSOUNDS_ORIGIN/api/v1/sounds/sample"
        private const val USER_AGENT = "LUKRIS-Studio/1.0 (Android; AudioClient)"
        private const val PREFS_NAME = "lukris_openverse_audio_v1"
        private const val PREFS_DOWNLOADS_KEY = "downloaded_entries_json"
        private const val MAX_DOWNLOAD_BYTES = 80L * 1024L * 1024L
        private const val MAX_REDIRECTS = 5

        const val RELATIVE_ROOT = "Documents/Lukris/Audio"
        const val CATEGORY_MUSIK = "musik"
        const val CATEGORY_EFFECT = "effect"

        fun normalizeCategory(raw: String?): String {
            val c = (raw ?: "").trim().lowercase(Locale.US)
            return when {
                c == CATEGORY_EFFECT || c == "sfx" || c == "sound_effect" || c == "sound" -> CATEGORY_EFFECT
                else -> CATEGORY_MUSIK
            }
        }

        fun folderSegmentForCategory(category: String): String {
            return if (normalizeCategory(category) == CATEGORY_EFFECT) "Effect" else "Musik"
        }

        fun relativeFolderForCategory(category: String): String {
            return "$RELATIVE_ROOT/${folderSegmentForCategory(category)}"
        }

        fun openverseCategoryParam(category: String): String {
            return if (normalizeCategory(category) == CATEGORY_EFFECT) "sound_effect" else "music"
        }

        fun sanitizeTitleSegment(rawTitle: String): String {
            val clean = rawTitle.trim()
                .replace(Regex("[^a-zA-Z0-9._ -]"), "_")
                .replace(Regex("[_\\s]+"), "_")
                .trim('_', '.')
            return clean.take(44).ifEmpty { "Lukris_Audio" }
        }

        fun resolveAudioExtension(audioUrl: String, contentType: String?): String {
            val mime = (contentType ?: "").substringBefore(';').trim().lowercase(Locale.US)
            when (mime) {
                "audio/mpeg", "audio/mp3" -> return "mp3"
                "audio/ogg", "application/ogg" -> return "ogg"
                "audio/wav", "audio/x-wav", "audio/wave" -> return "wav"
                "audio/flac", "audio/x-flac" -> return "flac"
                "audio/mp4", "audio/aac", "audio/x-m4a", "audio/m4a" -> return "m4a"
                "audio/opus" -> return "opus"
            }
            val cleanUrl = audioUrl.substringBefore('?').substringBefore('#')
            val ext = cleanUrl.substringAfterLast('.', "").lowercase(Locale.US)
            if (ext in setOf("mp3", "ogg", "wav", "flac", "m4a", "aac", "opus")) return ext
            if (mime.isNotEmpty()) {
                val fromMime = try {
                    MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.lowercase(Locale.US)
                } catch (_: Throwable) {
                    null
                }
                if (!fromMime.isNullOrBlank() && fromMime in setOf("mp3", "ogg", "wav", "flac", "m4a", "aac", "opus")) {
                    return fromMime
                }
            }
            return "mp3"
        }

        fun buildSafeShortId(openverseId: String): String {
            val clean = openverseId.trim().replace(Regex("[^a-zA-Z0-9_-]"), "")
            return if (clean.isNotEmpty()) clean.take(18) else System.currentTimeMillis().toString(36)
        }

        fun buildAudioFileName(title: String, openverseId: String, ext: String): String {
            val safeTitle = sanitizeTitleSegment(title)
            val shortId = buildSafeShortId(openverseId)
            val cleanExt = ext.trim().lowercase(Locale.US).ifEmpty { "mp3" }
            return "${safeTitle}__ov_${shortId}.${cleanExt}"
        }

        fun extractOpenverseIdFromFileName(fileName: String): String {
            val base = File(fileName).name.substringBeforeLast('.')
            val markerIdx = base.indexOf("__ov_")
            return if (markerIdx >= 0) base.substring(markerIdx + 5).trim() else ""
        }

        fun isLocalAppAssetUrl(url: String?): Boolean {
            val u = (url ?: "").trim().lowercase(Locale.US)
            return u.startsWith("https://${MediaStorageHelper.APP_HOST}/") ||
                u.startsWith("http://${MediaStorageHelper.APP_HOST}/") ||
                u.startsWith("file://") ||
                u.startsWith("content://") ||
                u.startsWith("blob:")
        }
    }

    @Suppress("DEPRECATION")
    private fun getDirectCategoryDir(category: String): File {
        val docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
        return File(docs, "Lukris/Audio/${folderSegmentForCategory(category)}")
    }

    /**
     * Memastikan folder `Documents/Lukris/Audio/Musik` atau `Documents/Lukris/Audio/Effect`
     * dibuat terlebih dahulu saat pengunduhan dilakukan.
     */
    fun ensureCategoryFolderExists(category: String): Boolean {
        val norm = normalizeCategory(category)
        val dir = getDirectCategoryDir(norm)
        if (dir.exists() && dir.isDirectory) return true
        return try {
            dir.mkdirs() || (dir.exists() && dir.isDirectory)
        } catch (_: Exception) {
            false
        }
    }

    fun searchOpenverseAudio(
        query: String,
        category: String,
        page: Int = 1,
        licenseFilter: String = "all"
    ): JSONObject {
        val normCat = normalizeCategory(category)
        val cleanPage = page.coerceAtLeast(1)
        val cleanQuery = query.trim()

        if (normCat == CATEGORY_EFFECT) {
            if (cleanPage == 1) {
                val lotsRes = searchLotsOfSoundsEffects(cleanQuery)
                if (lotsRes.optBoolean("ok", false) && (lotsRes.optJSONArray("results")?.length() ?: 0) > 0) {
                    return lotsRes
                }
            }
            // Fallback or additional pages for Effect: Freesound catalog without broken category=sound_effect
            return searchOpenverseCatalog(
                cleanQuery = cleanQuery,
                normCat = CATEGORY_EFFECT,
                cleanPage = cleanPage,
                licenseFilter = licenseFilter,
                forceSource = "freesound"
            )
        }

        return searchOpenverseCatalog(
            cleanQuery = cleanQuery,
            normCat = CATEGORY_MUSIK,
            cleanPage = cleanPage,
            licenseFilter = licenseFilter,
            forceSource = null
        )
    }

    private fun searchLotsOfSoundsEffects(cleanQuery: String): JSONObject {
        val params = StringBuilder("limit=20")
        if (cleanQuery.isNotEmpty()) {
            params.append("&q=").append(URLEncoder.encode(cleanQuery, "UTF-8"))
        }
        val requestUrl = "$LOTSOFSOUNDS_SAMPLE_ENDPOINT?$params"
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(requestUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 14_000
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "Gagal memuat efek suara (HTTP $code)")
                    .put("results", JSONArray())
            }

            val parsed = JSONObject(body)
            val rawData = parsed.optJSONArray("data") ?: JSONArray()
            val downloadedById = buildDownloadedLookupByOpenverseId(CATEGORY_EFFECT)
            val outArr = JSONArray()

            for (i in 0 until rawData.length()) {
                val item = rawData.optJSONObject(i) ?: continue
                val rawStreamUrl = item.optString("stream_url", "").trim()
                if (rawStreamUrl.isEmpty()) continue
                val fullStreamUrl = if (rawStreamUrl.startsWith("http://") || rawStreamUrl.startsWith("https://")) {
                    rawStreamUrl
                } else {
                    "$LOTSOFSOUNDS_ORIGIN${if (rawStreamUrl.startsWith("/")) "" else "/"}$rawStreamUrl"
                }
                val sfxId = item.optString("id", "").trim().ifEmpty { "sfx_$i" }
                val title = item.optString("name", "").trim().ifEmpty { "Sound Effect" }
                val durSec = item.optDouble("duration", 0.0)
                val durMs = if (durSec.isFinite() && durSec > 0.0) (durSec * 1000.0).toLong() else 0L
                val tagsArr = item.optJSONArray("tags")
                val tagText = buildString {
                    if (tagsArr != null) {
                        val limit = min(3, tagsArr.length())
                        for (t in 0 until limit) {
                            val tName = tagsArr.optString(t, "").trim()
                            if (tName.isNotEmpty()) {
                                if (isNotEmpty()) append(" · ")
                                append(tName)
                            }
                        }
                    }
                }.ifEmpty { item.optString("description", "").trim().take(48) }

                val existing = downloadedById[buildSafeShortId(sfxId)]
                outArr.put(JSONObject().apply {
                    put("id", sfxId)
                    put("title", title)
                    put("creator", "Lots of Sounds")
                    put("license", "CC0")
                    put("licenseUrl", "")
                    put("url", fullStreamUrl)
                    put("foreignUrl", "")
                    put("durationMs", durMs)
                    put("filetype", "mp3")
                    put("category", CATEGORY_EFFECT)
                    put("tagsText", tagText)
                    put("needsStreamResolve", true)
                    put("downloaded", existing != null)
                    if (existing != null) {
                        put("mediaItem", existing)
                    }
                })
            }

            JSONObject().apply {
                put("ok", true)
                put("category", CATEGORY_EFFECT)
                put("query", cleanQuery)
                put("page", 1)
                put("pageCount", 2)
                put("resultCount", outArr.length())
                put("hasMore", outArr.length() > 0)
                put("results", outArr)
            }
        } catch (t: Throwable) {
            NativeRuntimeLogStore.log("audio", "warn", "LotsOfSounds search error: ${t.message}", "AudioLibrary")
            JSONObject()
                .put("ok", false)
                .put("error", "Tidak dapat memuat efek suara: ${t.message ?: "Network error"}")
                .put("results", JSONArray())
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    private fun searchOpenverseCatalog(
        cleanQuery: String,
        normCat: String,
        cleanPage: Int,
        licenseFilter: String,
        forceSource: String?
    ): JSONObject {
        val params = StringBuilder()
            .append("page=").append(cleanPage)
            .append("&page_size=20")

        if (cleanQuery.isNotEmpty()) {
            params.append("&q=").append(URLEncoder.encode(cleanQuery, "UTF-8"))
        }
        if (!forceSource.isNullOrBlank()) {
            params.append("&source=").append(URLEncoder.encode(forceSource, "UTF-8"))
        } else {
            params.append("&category=").append(URLEncoder.encode(openverseCategoryParam(normCat), "UTF-8"))
        }

        val lic = licenseFilter.trim().lowercase(Locale.US)
        if (lic == "cc0") {
            params.append("&license=cc0")
        } else if (lic == "commercial") {
            params.append("&license_type=commercial")
        }

        val requestUrl = "$OPENVERSE_AUDIO_ENDPOINT?$params"
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(requestUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 14_000
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                val msg = when (code) {
                    429 -> "Terlalu banyak permintaan ke server audio, coba beberapa detik lagi"
                    else -> "Gagal memuat daftar audio (HTTP $code)"
                }
                return JSONObject()
                    .put("ok", false)
                    .put("error", msg)
                    .put("results", JSONArray())
            }

            val parsed = JSONObject(body)
            val rawResults = parsed.optJSONArray("results") ?: JSONArray()
            val downloadedByOvId = buildDownloadedLookupByOpenverseId(normCat)
            val outArr = JSONArray()

            for (i in 0 until rawResults.length()) {
                val item = rawResults.optJSONObject(i) ?: continue
                val audioUrl = item.optString("url", "").trim()
                if (audioUrl.isEmpty()) continue
                val ovId = item.optString("id", "").trim().ifEmpty { "aud_${cleanPage}_$i" }
                val title = item.optString("title", "").trim().ifEmpty {
                    if (normCat == CATEGORY_EFFECT) "Sound Effect" else "Musik"
                }
                val creator = item.optString("creator", "").trim().ifEmpty { "Audio Creator" }
                val license = item.optString("license", "").trim().uppercase(Locale.US).ifEmpty { "CC" }
                val licenseVer = item.optString("license_version", "").trim()
                val licenseLabel = if (licenseVer.isNotEmpty() && license != "CC0") "$license $licenseVer" else license
                val durMs = item.optLong("duration", 0L).coerceAtLeast(0L)
                val filetype = item.optString("filetype", "").trim().lowercase(Locale.US)
                val tagsArr = item.optJSONArray("tags")
                val tagText = buildString {
                    if (tagsArr != null) {
                        val limit = min(3, tagsArr.length())
                        for (t in 0 until limit) {
                            val tName = tagsArr.optJSONObject(t)?.optString("name", "")?.trim() ?: ""
                            if (tName.isNotEmpty()) {
                                if (isNotEmpty()) append(" · ")
                                append(tName)
                            }
                        }
                    }
                }

                val existing = downloadedByOvId[buildSafeShortId(ovId)]
                outArr.put(JSONObject().apply {
                    put("id", ovId)
                    put("title", title)
                    put("creator", creator)
                    put("license", licenseLabel)
                    put("licenseUrl", item.optString("license_url", ""))
                    put("url", audioUrl)
                    put("foreignUrl", item.optString("foreign_landing_url", ""))
                    put("durationMs", durMs)
                    put("filetype", filetype)
                    put("category", normCat)
                    put("tagsText", tagText)
                    put("downloaded", existing != null)
                    if (existing != null) {
                        put("mediaItem", existing)
                    }
                })
            }

            val pageCount = parsed.optInt("page_count", 1)
            val totalCount = parsed.optInt("result_count", outArr.length())
            JSONObject().apply {
                put("ok", true)
                put("category", normCat)
                put("query", cleanQuery)
                put("page", cleanPage)
                put("pageCount", pageCount)
                put("resultCount", totalCount)
                put("hasMore", cleanPage < pageCount && outArr.length() > 0)
                put("results", outArr)
            }
        } catch (t: Throwable) {
            NativeRuntimeLogStore.log("audio", "warn", "Audio search error: ${t.message}", "AudioLibrary")
            JSONObject()
                .put("ok", false)
                .put("error", "Tidak dapat terhubung ke server audio: ${t.message ?: "Network error"}")
                .put("results", JSONArray())
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    fun downloadTrackToCategoryFolder(
        trackJson: String,
        rawCategory: String,
        onProgress: (Int) -> Unit
    ): JSONObject {
        val track = try {
            JSONObject(trackJson)
        } catch (_: Throwable) {
            return JSONObject().put("ok", false).put("error", "Metadata track tidak valid")
        }

        val normCat = normalizeCategory(rawCategory.ifBlank { track.optString("category", CATEGORY_MUSIK) })
        val folderRelPath = relativeFolderForCategory(normCat)
        val ovId = track.optString("id", "").trim()
        val rawOpenverseId = track.optString("openverseId", "").trim()
        val rawShortId = track.optString("shortId", "").trim()
        val shortId = rawShortId.ifEmpty { buildSafeShortId(rawOpenverseId.ifEmpty { ovId }) }
        val mediaId = "ov_${normCat}_${shortId}"
        val title = track.optString("title", "Audio").trim().ifEmpty { "Lukris_Audio" }
        val creator = track.optString("creator", "Audio Creator").trim()
        val license = track.optString("license", "CC").trim()
        val remoteUrl = track.optString("url", "").trim()

        // Ensure target folder Documents/Lukris/Audio/Musik or Effect is created
        ensureCategoryFolderExists(normCat)

        // If caller passed a local downloaded entry (e.g. from Terdownload tab), return immediately without network I/O
        if (isLocalAppAssetUrl(remoteUrl)) {
            if (verifyDownloadedEntryExists(track)) {
                registerMediaSourceForEntry(track)
                onProgress(100)
                return JSONObject().apply {
                    put("ok", true)
                    put("alreadyDownloaded", true)
                    put("category", normCat)
                    put("folderPath", folderRelPath)
                    put("mediaItem", track)
                }
            }
        }

        // Check if already downloaded locally (matching either shortId, openverseId, or raw id)
        val cachedItem = findExistingDownloadedItem(normCat, shortId)
            ?: if (rawOpenverseId.isNotEmpty()) findExistingDownloadedItem(normCat, buildSafeShortId(rawOpenverseId)) else null
            ?: findExistingDownloadedItem(normCat, buildSafeShortId(ovId))
        cachedItem?.let { cached ->
            onProgress(100)
            return JSONObject().apply {
                put("ok", true)
                put("alreadyDownloaded", true)
                put("category", normCat)
                put("folderPath", folderRelPath)
                put("mediaItem", cached)
            }
        }

        if (remoteUrl.isEmpty() || isLocalAppAssetUrl(remoteUrl)) {
            return JSONObject().put("ok", false).put("error", "File audio lokal tidak ditemukan di $folderRelPath")
        }

        val resJson = synchronized(ioLock) {
            downloadTrackLocked(
                track = track,
                normCat = normCat,
                folderRelPath = folderRelPath,
                ovId = ovId,
                shortId = shortId,
                mediaId = mediaId,
                title = title,
                creator = creator,
                license = license,
                remoteUrl = remoteUrl,
                onProgress = onProgress
            )
        }
        return resJson
    }

    private fun downloadTrackLocked(
        track: JSONObject,
        normCat: String,
        folderRelPath: String,
        ovId: String,
        shortId: String,
        mediaId: String,
        title: String,
        creator: String,
        license: String,
        remoteUrl: String,
        onProgress: (Int) -> Unit
    ): JSONObject {
        // Re-check inside lock in case concurrent tap happened
        findExistingDownloadedItem(normCat, shortId)?.let { cached ->
            onProgress(100)
            return JSONObject().apply {
                put("ok", true)
                put("alreadyDownloaded", true)
                put("category", normCat)
                put("folderPath", folderRelPath)
                put("mediaItem", cached)
            }
        }

        ensureCategoryFolderExists(normCat)
        val tmpFile = File(context.cacheDir, "ov_dl_${shortId}_${System.currentTimeMillis()}.tmp")
        var conn: HttpURLConnection? = null
        try {
            onProgress(5)
            var pair = openFollowingRedirects(remoteUrl)
            conn = pair.first
            var finalUrl = pair.second
            var resolvedContentType = conn.contentType

            // Lots of Sounds `/stream` endpoint returns JSON `{ data: { stream_url: "https://files.lotsofsounds.com/..." } }`
            if ((resolvedContentType ?: "").contains("application/json", ignoreCase = true) ||
                track.optBoolean("needsStreamResolve", false)
            ) {
                val jsonBody = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                conn.disconnect()
                conn = null
                val streamObj = JSONObject(jsonBody)
                val nestedUrl = streamObj.optJSONObject("data")?.optString("stream_url", "")?.trim()
                    ?: streamObj.optString("stream_url", "").trim()
                if (nestedUrl.isEmpty()) {
                    return JSONObject().put("ok", false).put("error", "Tautan stream efek suara tidak tersedia")
                }
                pair = openFollowingRedirects(nestedUrl)
                conn = pair.first
                finalUrl = pair.second
                resolvedContentType = conn.contentType
            }

            if ((resolvedContentType ?: "").contains("text/html", ignoreCase = true) ||
                (resolvedContentType ?: "").contains("application/json", ignoreCase = true)
            ) {
                return JSONObject().put("ok", false).put("error", "Respons unduhan bukan file audio valid")
            }

            val contentLength = conn.contentLengthLong
            if (contentLength > MAX_DOWNLOAD_BYTES) {
                return JSONObject().put("ok", false).put("error", "Ukuran audio terlalu besar (>80 MB)")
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
                            throw IllegalStateException("File melebihi batas 80 MB")
                        }
                        out.write(buf, 0, n)
                        val pct = if (contentLength > 0L) {
                            (5 + ((totalReadBytes * 85L) / contentLength).toInt()).coerceIn(5, 90)
                        } else {
                            min(88, 10 + (totalReadBytes / (64 * 1024)).toInt() * 6)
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
                return JSONObject().put("ok", false).put("error", "File audio unduhan kosong")
            }

            val ext = resolveAudioExtension(finalUrl.ifEmpty { remoteUrl }, resolvedContentType)
            val mimeType = mimeTypeForExt(ext, resolvedContentType)
            val diskFileName = buildAudioFileName(title, ovId, ext)
            val virtualFileName = "${mediaId}.${ext}"

            onProgress(93)
            val savedLocation = writeTempAudioToCategoryFolder(
                tmpFile = tmpFile,
                category = normCat,
                displayFileName = diskFileName,
                mimeType = mimeType
            ) ?: return JSONObject().put("ok", false).put("error", "Gagal menyimpan ke $folderRelPath")

            val probedDurMs = probeAudioDurationMs(savedLocation.sourcePath, savedLocation.sourceUri)
                .takeIf { it > 0L }
                ?: track.optLong("durationMs", 0L).coerceAtLeast(1000L)

            val actualDisplayPath = "$folderRelPath/$diskFileName"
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
                    mimeType = mimeType
                )
            )

            val entryJson = JSONObject().apply {
                put("id", mediaId)
                put("openverseId", ovId)
                put("shortId", shortId)
                put("title", title)
                put("creator", creator)
                put("license", license)
                put("category", normCat)
                put("folderPath", folderRelPath)
                put("displayPath", actualDisplayPath)
                put("name", diskFileName)
                put("displayTitle", title)
                put("type", "audio")
                put("mimeType", mimeType)
                put("fileName", virtualFileName)
                put("url", "https://${MediaStorageHelper.APP_HOST}/media/$virtualFileName")
                put("thumbUrl", "")
                put("sourceUri", savedLocation.sourceUri)
                put("sourcePath", savedLocation.sourcePath)
                put("width", 0)
                put("height", 0)
                put("durationMs", probedDurMs)
                put("sizeBytes", totalReadBytes)
                put("hasAudio", true)
                put("isGif", false)
                put("downloaded", true)
                put("downloadedAt", System.currentTimeMillis())
            }
            persistDownloadedEntry(entryJson)
            onProgress(100)
            NativeRuntimeLogStore.log(
                "audio",
                "ok",
                "Unduh audio ($normCat) tersimpan: $actualDisplayPath (${totalReadBytes / 1024} KB)",
                "AudioLibrary"
            )
            return JSONObject().apply {
                put("ok", true)
                put("alreadyDownloaded", false)
                put("category", normCat)
                put("folderPath", folderRelPath)
                put("mediaItem", entryJson)
            }
        } catch (t: Throwable) {
            NativeRuntimeLogStore.log("audio", "error", "Gagal unduh audio: ${t.message}", "AudioLibrary")
            return JSONObject()
                .put("ok", false)
                .put("error", "Gagal mengunduh audio: ${t.message ?: "Download failed"}")
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
            try { tmpFile.delete() } catch (_: Exception) {}
        }
    }

    fun listDownloadedAudioByCategory(): JSONObject {
        val persisted = loadPersistedEntriesMap()
        val musikItems = LinkedHashMap<String, JSONObject>()
        val effectItems = LinkedHashMap<String, JSONObject>()

        // 1. Verify persisted entries still exist on device
        val validPersisted = LinkedHashMap<String, JSONObject>()
        for ((key, item) in persisted) {
            if (!verifyDownloadedEntryExists(item)) continue
            validPersisted[key] = item
            registerMediaSourceForEntry(item)
            val cat = normalizeCategory(item.optString("category", CATEGORY_MUSIK))
            val dedupeKey = item.optString("sourceUri").ifBlank { item.optString("sourcePath") }.ifBlank { key }
            if (cat == CATEGORY_EFFECT) effectItems[dedupeKey] = item else musikItems[dedupeKey] = item
        }
        if (validPersisted.size != persisted.size) {
            savePersistedEntriesMap(validPersisted)
        }

        // 2. Scan actual folders (Documents/Lukris/Audio/Musik & Documents/Lukris/Audio/Effect)
        scanCategoryFolder(CATEGORY_MUSIK, musikItems)
        scanCategoryFolder(CATEGORY_EFFECT, effectItems)

        val musikArr = JSONArray().apply {
            musikItems.values
                .sortedByDescending { it.optLong("downloadedAt", 0L) }
                .forEach { put(it) }
        }
        val effectArr = JSONArray().apply {
            effectItems.values
                .sortedByDescending { it.optLong("downloadedAt", 0L) }
                .forEach { put(it) }
        }

        return JSONObject().apply {
            put("ok", true)
            put("musikFolder", relativeFolderForCategory(CATEGORY_MUSIK))
            put("effectFolder", relativeFolderForCategory(CATEGORY_EFFECT))
            put("musik", musikArr)
            put("effect", effectArr)
        }
    }

    fun deleteDownloadedAudio(mediaId: String, category: String): JSONObject {
        val cleanId = mediaId.trim()
        if (cleanId.isEmpty()) return JSONObject().put("ok", false)
        synchronized(ioLock) {
            val map = loadPersistedEntriesMap()
            val entry = map.remove(cleanId)
            if (entry != null) {
                savePersistedEntriesMap(map)
                val sUri = entry.optString("sourceUri", "").trim()
                if (sUri.isNotEmpty()) {
                    try { context.contentResolver.delete(Uri.parse(sUri), null, null) } catch (_: Exception) {}
                }
                val sPath = entry.optString("sourcePath", "").trim()
                if (sPath.isNotEmpty()) {
                    try { File(sPath).delete() } catch (_: Exception) {}
                }
            } else {
                val normCat = normalizeCategory(category)
                val direct = getDirectCategoryDir(normCat)
                direct.listFiles()?.forEach { f ->
                    if (f.isFile && (f.name == cleanId || cleanId.endsWith(f.nameWithoutExtension))) {
                        try { f.delete() } catch (_: Exception) {}
                    }
                }
            }
        }
        return JSONObject().put("ok", true)
    }

    private data class SavedFileLocation(
        val sourceUri: String,
        val sourcePath: String
    )

    private fun writeTempAudioToCategoryFolder(
        tmpFile: File,
        category: String,
        displayFileName: String,
        mimeType: String
    ): SavedFileLocation? {
        val relFolder = relativeFolderForCategory(category)
        val directDir = getDirectCategoryDir(category)

        // Prefer MediaStore.Files on Android 10+ (guarantees Documents/Lukris/Audio/<Cat> creation without storage permission prompts)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val resolver = context.contentResolver
                val collection = MediaStore.Files.getContentUri("external")

                // Remove stale duplicate with identical display name inside target category folder if present
                try {
                    queryMediaStoreAudioInFolder(category)
                        .filter { it.displayName.equals(displayFileName, ignoreCase = true) }
                        .forEach { existing ->
                            try { resolver.delete(existing.uri, null, null) } catch (_: Exception) {}
                        }
                } catch (_: Exception) {}

                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, displayFileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relFolder)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = resolver.insert(collection, values)
                if (uri != null) {
                    resolver.openOutputStream(uri, "wt")?.use { out ->
                        tmpFile.inputStream().use { inp ->
                            inp.copyTo(out, 32 * 1024)
                        }
                        out.flush()
                    }
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)

                    val directCandidate = File(directDir, displayFileName)
                    val sPath = if (directCandidate.exists() && directCandidate.isFile && directCandidate.canRead()) {
                        directCandidate.absolutePath
                    } else {
                        ""
                    }
                    return SavedFileLocation(sourceUri = uri.toString(), sourcePath = sPath)
                }
            } catch (e: Exception) {
                NativeRuntimeLogStore.log("audio", "warn", "MediaStore write $relFolder fallback ke File: ${e.message}", "AudioLibrary")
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
            SavedFileLocation(
                sourceUri = Uri.fromFile(outFile).toString(),
                sourcePath = outFile.absolutePath
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun openFollowingRedirects(startUrl: String): Pair<HttpURLConnection, String> {
        var currentUrl = startUrl
        for (hop in 0..MAX_REDIRECTS) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = 12_000
                readTimeout = 25_000
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept", "audio/*, */*;q=0.8")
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

    private fun findExistingDownloadedItem(category: String, shortId: String): JSONObject? {
        val byId = buildDownloadedLookupByOpenverseId(category)
        byId[shortId]?.let { return it }
        return null
    }

    private fun buildDownloadedLookupByOpenverseId(category: String): Map<String, JSONObject> {
        val out = LinkedHashMap<String, JSONObject>()
        val normCat = normalizeCategory(category)
        val persisted = loadPersistedEntriesMap()
        for (item in persisted.values) {
            if (normalizeCategory(item.optString("category", CATEGORY_MUSIK)) != normCat) continue
            if (!verifyDownloadedEntryExists(item)) continue
            registerMediaSourceForEntry(item)
            val sId = item.optString("shortId", "").ifBlank {
                buildSafeShortId(item.optString("openverseId", ""))
            }
            if (sId.isNotEmpty()) out[sId] = item
        }

        // Also match raw files on disk by __ov_<shortId>
        val diskMap = LinkedHashMap<String, JSONObject>()
        scanCategoryFolder(normCat, diskMap)
        for (item in diskMap.values) {
            val sId = item.optString("shortId", "")
            if (sId.isNotEmpty() && !out.containsKey(sId)) {
                out[sId] = item
            }
        }
        return out
    }

    private data class ScannedMediaStoreRow(
        val uri: Uri,
        val displayName: String,
        val sizeBytes: Long,
        val mimeType: String,
        val dateModifiedSec: Long
    )

    private fun queryMediaStoreAudioInFolder(category: String): List<ScannedMediaStoreRow> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return emptyList()
        val relFolder = relativeFolderForCategory(category)
        val out = ArrayList<ScannedMediaStoreRow>()
        val collection = MediaStore.Files.getContentUri("external")
        val projection = arrayOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.DATE_MODIFIED,
            MediaStore.MediaColumns.RELATIVE_PATH
        )
        try {
            context.contentResolver.query(
                collection,
                projection,
                "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                arrayOf("$relFolder%"),
                "${MediaStore.MediaColumns.DATE_MODIFIED} DESC"
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(MediaStore.MediaColumns._ID)
                val nameIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
                val mimeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
                val modIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED)
                val relIdx = cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
                while (cursor.moveToNext()) {
                    val rowRel = if (relIdx >= 0) (cursor.getString(relIdx) ?: "") else ""
                    if (!rowRel.trimEnd('/').equals(relFolder, ignoreCase = true)) continue
                    val rowId = if (idIdx >= 0) cursor.getLong(idIdx) else continue
                    val name = if (nameIdx >= 0) (cursor.getString(nameIdx) ?: "") else ""
                    if (name.isBlank() || name.startsWith(".trashed")) continue
                    val size = if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L
                    if (size <= 0L) continue
                    val mime = if (mimeIdx >= 0) (cursor.getString(mimeIdx) ?: "") else ""
                    val mod = if (modIdx >= 0) cursor.getLong(modIdx) else 0L
                    out.add(
                        ScannedMediaStoreRow(
                            uri = ContentUris.withAppendedId(collection, rowId),
                            displayName = name,
                            sizeBytes = size,
                            mimeType = mime.ifBlank { mimeTypeForExt(name.substringAfterLast('.', "mp3"), null) },
                            dateModifiedSec = mod
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return out
    }

    private fun scanCategoryFolder(category: String, dest: MutableMap<String, JSONObject>) {
        val normCat = normalizeCategory(category)
        val relFolder = relativeFolderForCategory(normCat)
        val directDir = getDirectCategoryDir(normCat)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            for (row in queryMediaStoreAudioInFolder(normCat)) {
                val uriStr = row.uri.toString()
                if (dest.containsKey(uriStr)) continue
                val directCandidate = File(directDir, row.displayName)
                val sPath = if (directCandidate.exists() && directCandidate.isFile && directCandidate.canRead()) {
                    directCandidate.absolutePath
                } else ""
                if (sPath.isNotEmpty() && dest.containsKey(sPath)) continue

                val ovShortId = extractOpenverseIdFromFileName(row.displayName)
                val mediaId = if (ovShortId.isNotEmpty()) {
                    "ov_${normCat}_${ovShortId}"
                } else {
                    "local_${normCat}_${row.displayName.hashCode().toUInt().toString(16)}"
                }
                val ext = row.displayName.substringAfterLast('.', "mp3").lowercase(Locale.US)
                val virtualName = "${mediaId}.${ext}"
                val durMs = probeAudioDurationMs(sPath, uriStr).coerceAtLeast(1000L)
                val displayTitle = cleanDisplayTitleFromFileName(row.displayName)

                val item = JSONObject().apply {
                    put("id", mediaId)
                    put("openverseId", ovShortId)
                    put("shortId", ovShortId)
                    put("title", displayTitle)
                    put("displayTitle", displayTitle)
                    put("creator", "Tersimpan di $relFolder")
                    put("license", "LOCAL")
                    put("category", normCat)
                    put("folderPath", relFolder)
                    put("displayPath", "$relFolder/${row.displayName}")
                    put("name", row.displayName)
                    put("type", "audio")
                    put("mimeType", row.mimeType)
                    put("fileName", virtualName)
                    put("url", "https://${MediaStorageHelper.APP_HOST}/media/$virtualName")
                    put("thumbUrl", "")
                    put("sourceUri", uriStr)
                    put("sourcePath", sPath)
                    put("width", 0)
                    put("height", 0)
                    put("durationMs", durMs)
                    put("sizeBytes", row.sizeBytes)
                    put("hasAudio", true)
                    put("isGif", false)
                    put("downloaded", true)
                    put("downloadedAt", row.dateModifiedSec * 1000L)
                }
                registerMediaSourceForEntry(item)
                dest[uriStr] = item
            }
        }

        if (directDir.exists() && directDir.isDirectory) {
            directDir.listFiles()?.forEach { f ->
                if (!f.isFile || f.length() <= 0L || f.name.startsWith(".")) return@forEach
                val ext = f.extension.lowercase(Locale.US)
                if (ext !in setOf("mp3", "wav", "ogg", "m4a", "aac", "flac", "opus")) return@forEach
                val abs = f.absolutePath
                val alreadyMatched = dest.values.any {
                    it.optString("sourcePath") == abs || it.optString("name").equals(f.name, ignoreCase = true)
                }
                if (alreadyMatched) return@forEach

                val ovShortId = extractOpenverseIdFromFileName(f.name)
                val mediaId = if (ovShortId.isNotEmpty()) {
                    "ov_${normCat}_${ovShortId}"
                } else {
                    "local_${normCat}_${f.name.hashCode().toUInt().toString(16)}"
                }
                val virtualName = "${mediaId}.${ext}"
                val mime = mimeTypeForExt(ext, null)
                val durMs = probeAudioDurationMs(abs, "").coerceAtLeast(1000L)
                val displayTitle = cleanDisplayTitleFromFileName(f.name)

                val item = JSONObject().apply {
                    put("id", mediaId)
                    put("openverseId", ovShortId)
                    put("shortId", ovShortId)
                    put("title", displayTitle)
                    put("displayTitle", displayTitle)
                    put("creator", "Tersimpan di $relFolder")
                    put("license", "LOCAL")
                    put("category", normCat)
                    put("folderPath", relFolder)
                    put("displayPath", "$relFolder/${f.name}")
                    put("name", f.name)
                    put("type", "audio")
                    put("mimeType", mime)
                    put("fileName", virtualName)
                    put("url", "https://${MediaStorageHelper.APP_HOST}/media/$virtualName")
                    put("thumbUrl", "")
                    put("sourceUri", Uri.fromFile(f).toString())
                    put("sourcePath", abs)
                    put("width", 0)
                    put("height", 0)
                    put("durationMs", durMs)
                    put("sizeBytes", f.length())
                    put("hasAudio", true)
                    put("isGif", false)
                    put("downloaded", true)
                    put("downloadedAt", f.lastModified())
                }
                registerMediaSourceForEntry(item)
                dest[abs] = item
            }
        }
    }

    private fun registerMediaSourceForEntry(item: JSONObject) {
        val mediaId = item.optString("id", "").trim()
        val fileName = item.optString("fileName", "").trim()
        val displayName = item.optString("name", "").trim()
        val sUri = item.optString("sourceUri", "").trim()
        val sPath = item.optString("sourcePath", "").trim()
        if (mediaId.isEmpty() || (sUri.isEmpty() && sPath.isEmpty())) return
        MediaStorageHelper.registerSourceEntry(
            MediaStorageHelper.SourceEntry(
                mediaId = mediaId,
                fileName = fileName,
                name = displayName,
                sourceUri = sUri,
                sourcePath = sPath,
                displayPath = item.optString("displayPath", ""),
                sizeBytes = item.optLong("sizeBytes", 0L),
                lastModified = item.optLong("downloadedAt", 0L),
                fileFingerprint = "",
                mimeType = item.optString("mimeType", "audio/mpeg")
            )
        )
    }

    private fun verifyDownloadedEntryExists(item: JSONObject): Boolean {
        val sPath = item.optString("sourcePath", "").trim()
        if (sPath.isNotEmpty()) {
            val f = File(sPath)
            if (f.exists() && f.isFile && f.length() > 0L) return true
        }
        val sUri = item.optString("sourceUri", "").trim()
        if (sUri.isNotEmpty()) {
            try {
                context.contentResolver.openFileDescriptor(Uri.parse(sUri), "r")?.use { pfd ->
                    return pfd.statSize != 0L
                }
            } catch (_: Exception) {}
        }
        return false
    }

    private fun probeAudioDurationMs(sourcePath: String, sourceUri: String): Long {
        val mmr = MediaMetadataRetriever()
        return try {
            if (sourcePath.isNotEmpty() && File(sourcePath).exists()) {
                mmr.setDataSource(sourcePath)
            } else if (sourceUri.isNotEmpty()) {
                mmr.setDataSource(context, Uri.parse(sourceUri))
            } else {
                return 0L
            }
            mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        } catch (_: Throwable) {
            0L
        } finally {
            try { mmr.release() } catch (_: Exception) {}
        }
    }

    private fun cleanDisplayTitleFromFileName(fileName: String): String {
        val base = File(fileName).name.substringBeforeLast('.')
        val stripped = base.substringBefore("__ov_").replace('_', ' ').trim()
        return stripped.ifEmpty { base }
    }

    private fun mimeTypeForExt(ext: String, contentType: String?): String {
        val cleanCt = (contentType ?: "").substringBefore(';').trim().lowercase(Locale.US)
        if (cleanCt.startsWith("audio/")) return cleanCt
        return when (ext.lowercase(Locale.US)) {
            "mp3" -> "audio/mpeg"
            "ogg", "opus" -> "audio/ogg"
            "wav" -> "audio/wav"
            "flac" -> "audio/flac"
            "m4a", "aac" -> "audio/mp4"
            else -> "audio/mpeg"
        }
    }

    private fun loadPersistedEntriesMap(): LinkedHashMap<String, JSONObject> {
        val out = LinkedHashMap<String, JSONObject>()
        try {
            val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(PREFS_DOWNLOADS_KEY, null) ?: return out
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isNotEmpty()) out[id] = obj
            }
        } catch (_: Exception) {}
        return out
    }

    private fun persistDownloadedEntry(entry: JSONObject) {
        val id = entry.optString("id", "").trim()
        if (id.isEmpty()) return
        val map = loadPersistedEntriesMap()
        map[id] = entry
        savePersistedEntriesMap(map)
    }

    private fun savePersistedEntriesMap(map: Map<String, JSONObject>) {
        try {
            val arr = JSONArray()
            for (v in map.values) arr.put(v)
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(PREFS_DOWNLOADS_KEY, arr.toString())
                .apply()
        } catch (_: Exception) {}
    }
}
