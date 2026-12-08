package com.example

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.MimeTypeMap
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.FileDescriptor
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class MediaStorageHelper(private val context: Context) {

    val mediaDir: File = File(context.filesDir, "media").apply { mkdirs() }
    val thumbsDir: File = File(context.cacheDir, "thumbs").apply { mkdirs() }
    val exportsDir: File = File(context.filesDir, "exports").apply { mkdirs() }
    val fontsDir: File = File(context.filesDir, "fonts").apply { mkdirs() }

    init {
        initRegistry(context)
    }

    data class SourceEntry(
        val mediaId: String,
        val fileName: String,
        val name: String,
        val sourceUri: String,
        val sourcePath: String,
        val displayPath: String,
        val sizeBytes: Long,
        val lastModified: Long,
        val fileFingerprint: String,
        val mimeType: String,
        val proxyFileName: String = "",
        val width: Int = 0,
        val height: Int = 0,
        val durationMs: Long = 0L
    ) {
        fun toJson(): JSONObject = JSONObject().apply {
            put("mediaId", mediaId)
            put("fileName", fileName)
            put("name", name)
            put("sourceUri", sourceUri)
            put("sourcePath", sourcePath)
            put("displayPath", displayPath)
            put("sizeBytes", sizeBytes)
            put("lastModified", lastModified)
            put("fileFingerprint", fileFingerprint)
            put("mimeType", mimeType)
            if (proxyFileName.isNotEmpty()) put("proxyFileName", proxyFileName)
            if (width > 0) put("width", width)
            if (height > 0) put("height", height)
            if (durationMs > 0L) put("durationMs", durationMs)
        }

        companion object {
            fun fromJson(obj: JSONObject): SourceEntry? {
                val id = obj.optString("mediaId", obj.optString("id", "")).trim()
                val fn = obj.optString("fileName", "").trim()
                val sUri = obj.optString("sourceUri", "").trim()
                val sPath = obj.optString("sourcePath", "").trim()
                if (id.isEmpty() && fn.isEmpty()) return null
                if (sUri.isEmpty() && sPath.isEmpty()) return null
                return SourceEntry(
                    mediaId = id,
                    fileName = fn,
                    name = obj.optString("name", ""),
                    sourceUri = sUri,
                    sourcePath = sPath,
                    displayPath = obj.optString("displayPath", sPath),
                    sizeBytes = obj.optLong("sizeBytes", 0L),
                    lastModified = obj.optLong("lastModified", 0L),
                    fileFingerprint = obj.optString("fileFingerprint", ""),
                    mimeType = obj.optString("mimeType", ""),
                    proxyFileName = obj.optString("proxyFileName", "").trim(),
                    width = obj.optInt("width", 0),
                    height = obj.optInt("height", 0),
                    durationMs = obj.optLong("durationMs", 0L)
                )
            }
        }
    }

    class ResolvedMediaHandle(
        val key: String,
        val file: File?,
        val pfd: ParcelFileDescriptor?,
        val lengthBytes: Long,
        val isProxy: Boolean = false
    ) : Closeable {
        val displayName: String get() = file?.name ?: key.substringAfterLast('/')

        fun setDataSource(extractor: MediaExtractor) {
            if (file != null) {
                extractor.setDataSource(file.absolutePath)
            } else if (pfd != null) {
                val fd = pfd.fileDescriptor
                if (lengthBytes > 0L) {
                    extractor.setDataSource(fd, 0L, lengthBytes)
                } else {
                    extractor.setDataSource(fd)
                }
            }
        }

        fun setDataSource(retriever: MediaMetadataRetriever) {
            if (file != null) {
                retriever.setDataSource(file.absolutePath)
            } else if (pfd != null) {
                retriever.setDataSource(pfd.fileDescriptor)
            }
        }

        fun decodeBitmap(opts: BitmapFactory.Options): Bitmap? {
            return if (file != null) {
                BitmapFactory.decodeFile(file.absolutePath, opts)
            } else if (pfd != null) {
                val fd: FileDescriptor = pfd.fileDescriptor
                try {
                    FileInputStream(fd).channel.position(0L)
                } catch (_: Exception) {}
                BitmapFactory.decodeFileDescriptor(fd, null, opts)
            } else null
        }

        fun readExifRotation(): Float {
            return try {
                val exif = if (file != null) {
                    ExifInterface(file.absolutePath)
                } else if (pfd != null) {
                    val fd = pfd.fileDescriptor
                    try { FileInputStream(fd).channel.position(0L) } catch (_: Exception) {}
                    ExifInterface(fd)
                } else return 0f
                when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } catch (_: Throwable) {
                0f
            }
        }

        override fun close() {
            try {
                pfd?.close()
            } catch (_: Exception) {}
        }
    }

    companion object {
        const val APP_HOST = "appassets.androidplatform.net"
        const val BASE_URL = "https://$APP_HOST/index.html"
        private const val SOURCE_PREFS = "lukris_media_sources_v1"
        private const val SOURCE_PREFS_KEY = "entries_json"
        private const val FINGERPRINT_CHUNK_BYTES = 16 * 1024

        private val STANDARD_FPS = intArrayOf(12, 15, 24, 25, 30, 48, 50, 60, 72, 90, 120, 144, 240)

        @Volatile
        private var appContext: Context? = null
        private val registryLock = Any()
        private val entriesById = ConcurrentHashMap<String, SourceEntry>()
        private val entriesByFileName = ConcurrentHashMap<String, SourceEntry>()
        @Volatile
        private var registryLoaded = false

        fun initRegistry(ctx: Context) {
            val app = ctx.applicationContext ?: ctx
            appContext = app
            if (registryLoaded) return
            synchronized(registryLock) {
                if (registryLoaded) return
                try {
                    val prefs = app.getSharedPreferences(SOURCE_PREFS, Context.MODE_PRIVATE)
                    val raw = prefs.getString(SOURCE_PREFS_KEY, null)
                    if (!raw.isNullOrBlank()) {
                        val arr = JSONArray(raw)
                        for (i in 0 until arr.length()) {
                            val e = SourceEntry.fromJson(arr.optJSONObject(i) ?: continue) ?: continue
                            if (e.mediaId.isNotEmpty()) entriesById[e.mediaId] = e
                            if (e.fileName.isNotEmpty()) entriesByFileName[File(e.fileName).name] = e
                        }
                    }
                } catch (_: Exception) {}
                registryLoaded = true
            }
        }

        private fun persistRegistryLocked() {
            val ctx = appContext ?: return
            try {
                val unique = LinkedHashMap<String, SourceEntry>()
                for (e in entriesById.values) unique[e.mediaId.ifBlank { e.fileName }] = e
                for (e in entriesByFileName.values) unique.putIfAbsent(e.mediaId.ifBlank { e.fileName }, e)
                val arr = JSONArray()
                for (e in unique.values) arr.put(e.toJson())
                ctx.getSharedPreferences(SOURCE_PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putString(SOURCE_PREFS_KEY, arr.toString())
                    .apply()
            } catch (_: Exception) {}
        }

        fun registerSourceEntry(entry: SourceEntry) {
            synchronized(registryLock) {
                val prev = entriesById[entry.mediaId] ?: entriesByFileName[File(entry.fileName).name]
                val finalEntry = if (entry.proxyFileName.isBlank() && prev?.proxyFileName?.isNotBlank() == true) {
                    entry.copy(proxyFileName = prev.proxyFileName)
                } else entry
                if (finalEntry.mediaId.isNotEmpty()) entriesById[finalEntry.mediaId] = finalEntry
                if (finalEntry.fileName.isNotEmpty()) entriesByFileName[File(finalEntry.fileName).name] = finalEntry
                persistRegistryLocked()
            }
        }

        fun updateProxyFileForMedia(mediaId: String, proxyFileName: String) {
            val cleanProxy = File(proxyFileName.trim()).name
            if (mediaId.isBlank() || cleanProxy.isBlank()) return
            synchronized(registryLock) {
                val existing = entriesById[mediaId.trim()] ?: entriesByFileName.values.firstOrNull { it.mediaId == mediaId.trim() }
                if (existing != null) {
                    val updated = existing.copy(proxyFileName = cleanProxy)
                    if (updated.mediaId.isNotEmpty()) entriesById[updated.mediaId] = updated
                    if (updated.fileName.isNotEmpty()) entriesByFileName[File(updated.fileName).name] = updated
                    persistRegistryLocked()
                }
            }
        }

        fun findSourceEntry(mediaId: String, fileName: String): SourceEntry? {
            if (mediaId.isNotBlank()) {
                entriesById[mediaId.trim()]?.let { return it }
            }
            if (fileName.isNotBlank()) {
                val clean = File(fileName).name
                entriesByFileName[clean]?.let { return it }
            }
            return null
        }

        fun registerSourcesFromJsonArray(arr: JSONArray) {
            synchronized(registryLock) {
                var changed = false
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id", obj.optString("mediaId", "")).trim()
                    val fn = obj.optString("fileName", "").trim().ifEmpty {
                        val u = obj.optString("url", obj.optString("mediaUrl", ""))
                        if (u.contains("/media/")) File(u.substringBefore('?')).name else ""
                    }
                    val sUri = obj.optString("sourceUri", "").trim()
                    val sPath = obj.optString("sourcePath", "").trim()
                    if (sUri.isEmpty() && sPath.isEmpty()) continue
                    if (id.isEmpty() && fn.isEmpty()) continue
                    val prev = entriesById[id] ?: entriesByFileName[File(fn).name]
                    val incomingProxy = obj.optString("proxyFileName", "").trim().ifBlank { prev?.proxyFileName ?: "" }
                    val entry = SourceEntry(
                        mediaId = id,
                        fileName = fn,
                        name = obj.optString("name", ""),
                        sourceUri = sUri,
                        sourcePath = sPath,
                        displayPath = obj.optString("displayPath", sPath),
                        sizeBytes = obj.optLong("sizeBytes", 0L),
                        lastModified = obj.optLong("lastModified", 0L),
                        fileFingerprint = obj.optString("fileFingerprint", ""),
                        mimeType = obj.optString("mimeType", ""),
                        proxyFileName = incomingProxy,
                        width = obj.optInt("width", prev?.width ?: 0),
                        height = obj.optInt("height", prev?.height ?: 0),
                        durationMs = obj.optLong("durationMs", prev?.durationMs ?: 0L)
                    )
                    if (entry.mediaId.isNotEmpty()) entriesById[entry.mediaId] = entry
                    if (entry.fileName.isNotEmpty()) entriesByFileName[File(entry.fileName).name] = entry
                    changed = true
                }
                if (changed) persistRegistryLocked()
            }
        }

        private fun checkEntryAvailabilityInternal(
            ctx: Context,
            entry: SourceEntry
        ): Pair<Boolean, String> {
            // Check direct sourcePath existence if parent directory is readable (catches rename/move/delete immediately)
            if (entry.sourcePath.isNotBlank()) {
                val f = File(entry.sourcePath)
                val parent = f.parentFile
                if (parent != null && parent.exists() && parent.canRead()) {
                    if (!f.exists() || !f.isFile || f.length() <= 0L) {
                        return false to "renamed_or_moved"
                    }
                }
            }

            if (entry.sourceUri.isNotBlank()) {
                val uri = try { Uri.parse(entry.sourceUri) } catch (_: Exception) { null }
                if (uri != null) {
                    var queriedName: String? = null
                    var queriedSize: Long? = null
                    try {
                        ctx.contentResolver.query(
                            uri,
                            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                            null,
                            null,
                            null
                        )?.use { c ->
                            if (c.moveToFirst()) {
                                val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                                val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
                                if (nIdx >= 0) queriedName = c.getString(nIdx)
                                if (sIdx >= 0 && !c.isNull(sIdx)) queriedSize = c.getLong(sIdx)
                            } else {
                                return false to "deleted"
                            }
                        }
                    } catch (_: SecurityException) {
                        if (entry.fileName.isNotBlank()) {
                            val localCopy = File(File(ctx.filesDir, "media"), File(entry.fileName).name)
                            if (localCopy.exists() && localCopy.isFile && localCopy.length() > 0L) {
                                return true to "ok"
                            }
                        }
                        return false to "permission_lost"
                    } catch (_: Exception) {}

                    if (!queriedName.isNullOrBlank() && entry.name.isNotBlank() &&
                        !queriedName.equals(entry.name, ignoreCase = false)
                    ) {
                        return false to "renamed"
                    }
                    if (queriedSize != null && queriedSize!! <= 0L && entry.sizeBytes > 0L) {
                        return false to "empty_or_deleted"
                    }
                    try {
                        val pfd = ctx.contentResolver.openFileDescriptor(uri, "r")
                        if (pfd != null) {
                            val statSize = pfd.statSize
                            pfd.close()
                            if (statSize == 0L && entry.sizeBytes > 0L) {
                                return false to "deleted"
                            }
                            return true to "ok"
                        }
                    } catch (_: Exception) {}
                }
            }

            if (entry.sourcePath.isNotBlank()) {
                val f = File(entry.sourcePath)
                if (f.exists() && f.isFile && f.canRead() && f.length() > 0L) {
                    return true to "ok"
                }
            }

            // Fallback to local persisted copy (saved when provider rejected persistable URI permission)
            if (entry.fileName.isNotBlank()) {
                val localCopy = File(File(ctx.filesDir, "media"), File(entry.fileName).name)
                if (localCopy.exists() && localCopy.isFile && localCopy.length() > 0L) {
                    return true to "ok"
                }
            }

            return false to "missing"
        }

        private fun resolveProxyFileForMedia(
            mediaDir: File,
            mediaId: String,
            entry: SourceEntry?
        ): File? {
            val candNames = LinkedHashSet<String>(3)
            if (mediaId.isNotBlank()) candNames.add(VideoProxyWorker.proxyFileNameForId(mediaId))
            if (entry != null) {
                if (entry.proxyFileName.isNotBlank()) candNames.add(File(entry.proxyFileName).name)
                if (entry.mediaId.isNotBlank()) candNames.add(VideoProxyWorker.proxyFileNameForId(entry.mediaId))
            }
            for (pName in candNames) {
                if (pName.isBlank()) continue
                val f = File(mediaDir, pName)
                if (f.exists() && f.isFile && f.length() > 1024L) return f
            }
            return null
        }

        /**
         * Fast, zero-IPC lookup returning the same stable source key as [openResolvedMedia]
         * without querying ContentResolver or opening a ParcelFileDescriptor on the GL thread.
         */
        fun peekResolvedMediaKey(
            mediaDir: File,
            fileName: String,
            mediaId: String = "",
            allowProxyFallback: Boolean = true,
            preferProxy: Boolean = false
        ): String? {
            val entry = findSourceEntry(mediaId, fileName)
            if (preferProxy) {
                resolveProxyFileForMedia(mediaDir, mediaId, entry)?.let { return it.name }
            }
            if (entry != null) {
                if (entry.sourceUri.isNotBlank()) {
                    return "${entry.mediaId}_${entry.sourceUri.hashCode()}"
                }
                if (entry.sourcePath.isNotBlank()) {
                    val f = File(entry.sourcePath)
                    if (f.exists() && f.isFile && f.length() > 0L) {
                        return "${entry.mediaId}_${f.absolutePath.hashCode()}"
                    }
                }
                val candidateName = entry.fileName.ifBlank { fileName }
                if (candidateName.isNotBlank()) {
                    val localCopy = File(mediaDir, File(candidateName).name)
                    if (localCopy.exists() && localCopy.isFile && localCopy.length() > 0L) {
                        return "${entry.mediaId}_local_${localCopy.name}"
                    }
                }
                if (allowProxyFallback) {
                    resolveProxyFileForMedia(mediaDir, mediaId, entry)?.let { return it.name }
                }
            }
            if (fileName.isNotBlank()) {
                val direct = File(mediaDir, File(fileName).name)
                if (direct.exists() && direct.isFile && direct.length() > 0L) {
                    return direct.name
                }
            }
            if (allowProxyFallback) {
                resolveProxyFileForMedia(mediaDir, mediaId, entry)?.let { return it.name }
            }
            return null
        }

        fun openResolvedMedia(
            mediaDir: File,
            fileName: String,
            mediaId: String = "",
            allowProxyFallback: Boolean = false,
            preferProxy: Boolean = false
        ): ResolvedMediaHandle? {
            val entry = findSourceEntry(mediaId, fileName)
            if (preferProxy) {
                resolveProxyFileForMedia(mediaDir, mediaId, entry)?.let { proxy ->
                    return ResolvedMediaHandle(
                        key = proxy.name,
                        file = proxy,
                        pfd = null,
                        lengthBytes = proxy.length(),
                        isProxy = true
                    )
                }
            }
            val ctx = appContext
            if (entry != null) {
                if (ctx != null) {
                    // Verify name/path wasn't renamed or removed before opening
                    if (entry.sourcePath.isNotBlank()) {
                        val f = File(entry.sourcePath)
                        val parent = f.parentFile
                        if (parent != null && parent.exists() && parent.canRead() && (!f.exists() || !f.isFile || f.length() <= 0L)) {
                            return null
                        }
                    }
                    if (entry.sourceUri.isNotBlank()) {
                        val uri = try { Uri.parse(entry.sourceUri) } catch (_: Exception) { null }
                        if (uri != null) {
                            try {
                                var renamedOut = false
                                ctx.contentResolver.query(
                                    uri,
                                    arrayOf(OpenableColumns.DISPLAY_NAME),
                                    null,
                                    null,
                                    null
                                )?.use { c ->
                                    if (c.moveToFirst()) {
                                        val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                                        val curName = if (idx >= 0) c.getString(idx) else null
                                        if (!curName.isNullOrBlank() && entry.name.isNotBlank() &&
                                            !curName.equals(entry.name, ignoreCase = false)
                                        ) {
                                            renamedOut = true
                                        }
                                    }
                                }
                                if (renamedOut) return null
                            } catch (_: Exception) {}

                            try {
                                val pfd = ctx.contentResolver.openFileDescriptor(uri, "r")
                                if (pfd != null) {
                                    val len = pfd.statSize.takeIf { it > 0L } ?: entry.sizeBytes
                                    return ResolvedMediaHandle(
                                        key = "${entry.mediaId}_${entry.sourceUri.hashCode()}",
                                        file = null,
                                        pfd = pfd,
                                        lengthBytes = len,
                                        isProxy = false
                                    )
                                }
                            } catch (_: Exception) {}
                        }
                    }
                }
                if (entry.sourcePath.isNotBlank()) {
                    val f = File(entry.sourcePath)
                    if (f.exists() && f.isFile && f.canRead() && f.length() > 0L) {
                        return ResolvedMediaHandle(
                            key = "${entry.mediaId}_${f.absolutePath.hashCode()}",
                            file = f,
                            pfd = null,
                            lengthBytes = f.length(),
                            isProxy = false
                        )
                    }
                }
                // If provider permission expired after reboot/next day, use local fallback copy if one was saved
                val candidateName = entry.fileName.ifBlank { fileName }
                if (candidateName.isNotBlank()) {
                    val localCopy = File(mediaDir, File(candidateName).name)
                    if (localCopy.exists() && localCopy.isFile && localCopy.length() > 0L) {
                        return ResolvedMediaHandle(
                            key = "${entry.mediaId}_local_${localCopy.name}",
                            file = localCopy,
                            pfd = null,
                            lengthBytes = localCopy.length(),
                            isProxy = localCopy.name.startsWith("proxy_")
                        )
                    }
                }
                if (allowProxyFallback && (entry.mediaId.isNotBlank() || mediaId.isNotBlank())) {
                    val pid = entry.mediaId.ifBlank { mediaId }
                    val proxy = File(mediaDir, VideoProxyWorker.proxyFileNameForId(pid))
                    if (proxy.exists() && proxy.isFile && proxy.length() > 0L) {
                        return ResolvedMediaHandle(
                            key = proxy.name,
                            file = proxy,
                            pfd = null,
                            lengthBytes = proxy.length(),
                            isProxy = true
                        )
                    }
                }
                // External user-referenced file is missing
                return null
            }

            // App-generated internal media (e.g. voiceover/TTS) or explicit proxy
            if (fileName.isNotBlank()) {
                val clean = File(fileName).name
                val f = File(mediaDir, clean)
                if (f.exists() && f.isFile && f.length() > 0L) {
                    return ResolvedMediaHandle(
                        key = f.name,
                        file = f,
                        pfd = null,
                        lengthBytes = f.length(),
                        isProxy = f.name.startsWith("proxy_")
                    )
                }
            }
            if (allowProxyFallback && mediaId.isNotBlank()) {
                val proxy = File(mediaDir, VideoProxyWorker.proxyFileNameForId(mediaId))
                if (proxy.exists() && proxy.isFile && proxy.length() > 0L) {
                    return ResolvedMediaHandle(
                        key = proxy.name,
                        file = proxy,
                        pfd = null,
                        lengthBytes = proxy.length(),
                        isProxy = true
                    )
                }
            }
            return null
        }

        fun normalizeVideoFps(rawFps: Double): Int {
            if (!rawFps.isFinite() || rawFps <= 0.5) return 0
            val clamped = rawFps.coerceIn(1.0, 240.0)
            for (std in STANDARD_FPS) {
                if (abs(clamped - std.toDouble()) <= 0.45) {
                    return std
                }
            }
            return clamped.roundToInt().coerceIn(1, 240)
        }
    }

    data class PickProbeResult(
        val id: String,
        val name: String,
        val type: String,
        val sizeBytes: Long
    )

    private data class UriMeta(
        val displayName: String,
        val sizeBytes: Long,
        val lastModified: Long,
        val mimeType: String,
        val sourcePath: String,
        val displayPath: String
    )

    private fun takeReadPermissionQuietly(uri: Uri): Boolean {
        try {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: Exception) {}
        return try {
            val uriStr = uri.toString()
            context.contentResolver.persistedUriPermissions.any { p ->
                p.isReadPermission && (p.uri == uri || p.uri.toString() == uriStr)
            }
        } catch (_: Exception) {
            false
        }
    }

    @Suppress("DEPRECATION")
    private fun queryUriMeta(uri: Uri): UriMeta {
        val resolver = context.contentResolver
        val rawMime = try { resolver.getType(uri) } catch (_: Exception) { null } ?: "application/octet-stream"
        var displayName = uri.lastPathSegment?.substringAfterLast('/')?.substringAfterLast(':')
            ?.takeIf { it.isNotBlank() } ?: "media_${System.currentTimeMillis()}"
        var fileSize = 0L
        var lastMod = 0L

        try {
            resolver.query(
                uri,
                arrayOf(
                    OpenableColumns.DISPLAY_NAME,
                    OpenableColumns.SIZE,
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED
                ),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    val modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
                    if (nameIdx >= 0) cursor.getString(nameIdx)?.takeIf { it.isNotBlank() }?.let { displayName = it }
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) fileSize = cursor.getLong(sizeIdx)
                    if (modIdx >= 0 && !cursor.isNull(modIdx)) lastMod = cursor.getLong(modIdx)
                }
            }
        } catch (_: Exception) {
            try {
                resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
                    ?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                            if (nameIdx >= 0) cursor.getString(nameIdx)?.takeIf { it.isNotBlank() }?.let { displayName = it }
                            if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) fileSize = cursor.getLong(sizeIdx)
                        }
                    }
            } catch (_: Exception) {}
        }

        if (fileSize <= 0L) {
            try {
                resolver.openFileDescriptor(uri, "r")?.use { pfd ->
                    if (pfd.statSize > 0L) fileSize = pfd.statSize
                }
            } catch (_: Exception) {}
        }

        val (sourcePath, displayPath) = resolveFriendlyPaths(uri, displayName)
        return UriMeta(
            displayName = displayName,
            sizeBytes = fileSize,
            lastModified = lastMod,
            mimeType = rawMime,
            sourcePath = sourcePath,
            displayPath = displayPath
        )
    }

    @Suppress("DEPRECATION")
    private fun resolveFriendlyPaths(uri: Uri, displayName: String): Pair<String, String> {
        val docId = try {
            if (DocumentsContract.isDocumentUri(context, uri)) DocumentsContract.getDocumentId(uri) else ""
        } catch (_: Exception) { "" }

        if (docId.startsWith("primary:")) {
            val rel = docId.removePrefix("primary:").trimStart('/')
            val abs = "${Environment.getExternalStorageDirectory().absolutePath}/$rel"
            return abs to "Internal/$rel"
        }
        if (docId.contains(':') && !docId.startsWith("msf:") && !docId.startsWith("raw:")) {
            val rel = docId.substringAfter(':').trimStart('/')
            val vol = docId.substringBefore(':')
            return "" to "$vol/$rel"
        }
        if (docId.startsWith("raw:")) {
            val raw = docId.removePrefix("raw:")
            val extRoot = Environment.getExternalStorageDirectory().absolutePath
            val friendly = if (raw.startsWith(extRoot)) "Internal/" + raw.removePrefix(extRoot).trimStart('/') else raw
            return raw to friendly
        }
        if (uri.scheme == "file") {
            val p = uri.path ?: ""
            return p to p
        }
        return "" to "Penyimpanan HP/$displayName"
    }

    private fun computeFingerprintFromUri(uri: Uri, knownSize: Long): Pair<String, Long> {
        return try {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                val actualSize = pfd.statSize.takeIf { it > 0L } ?: knownSize
                val fp = computeFingerprintFromFd(pfd.fileDescriptor, actualSize)
                fp to actualSize
            } ?: ("" to knownSize)
        } catch (_: Exception) {
            "" to knownSize
        }
    }

    private fun computeFingerprintFromFile(file: File): String {
        return try {
            FileInputStream(file).use { fis ->
                computeFingerprintFromChannel(fis.channel, file.length())
            }
        } catch (_: Exception) {
            ""
        }
    }

    private fun computeFingerprintFromFd(fd: FileDescriptor, totalSize: Long): String {
        val fis = FileInputStream(fd)
        return computeFingerprintFromChannel(fis.channel, totalSize)
    }

    private fun computeFingerprintFromChannel(ch: java.nio.channels.FileChannel, totalSize: Long): String {
        val md = MessageDigest.getInstance("SHA-256")
        val sizeBytes = ByteBuffer.allocate(8).putLong(totalSize).array()
        md.update(sizeBytes)
        if (totalSize <= 0L) {
            val d = md.digest()
            return "v1:0:${d.take(16).joinToString("") { "%02x".format(it) }}"
        }

        val chunkBuf = ByteArray(FINGERPRINT_CHUNK_BYTES)
        fun readSlice(offset: Long, len: Int) {
            if (len <= 0) return
            ch.position(offset)
            val bb = ByteBuffer.wrap(chunkBuf, 0, len)
            while (bb.hasRemaining()) {
                val n = ch.read(bb)
                if (n <= 0) break
            }
            val readLen = bb.position()
            if (readLen > 0) md.update(chunkBuf, 0, readLen)
        }

        val firstLen = min(FINGERPRINT_CHUNK_BYTES.toLong(), totalSize).toInt()
        readSlice(0L, firstLen)

        if (totalSize > FINGERPRINT_CHUNK_BYTES * 3L) {
            val midOffset = ((totalSize - FINGERPRINT_CHUNK_BYTES) / 2L).coerceAtLeast(0L)
            readSlice(midOffset, FINGERPRINT_CHUNK_BYTES)
        }
        if (totalSize > FINGERPRINT_CHUNK_BYTES.toLong()) {
            val tailLen = min(FINGERPRINT_CHUNK_BYTES.toLong(), totalSize - firstLen).toInt()
            val tailOffset = (totalSize - tailLen).coerceAtLeast(firstLen.toLong())
            readSlice(tailOffset, tailLen)
        }

        val digest = md.digest()
        val hex = digest.take(16).joinToString("") { "%02x".format(it) }
        return "v1:$totalSize:$hex"
    }

    fun probeUriQuick(uri: Uri, forcedCategory: String? = null): PickProbeResult {
        val meta = queryUriMeta(uri)
        val ext = meta.displayName.substringAfterLast('.', "").lowercase()
        val mediaCategory = when {
            forcedCategory != null -> forcedCategory
            meta.mimeType == "model/gltf-binary" || meta.mimeType == "model/gltf+json" || ext in setOf("glb", "gltf") -> "model3d"
            meta.mimeType.startsWith("video/") || ext in setOf("mp4", "mov", "webm", "mkv", "3gp") -> "video"
            meta.mimeType.startsWith("audio/") || ext in setOf("mp3", "wav", "aac", "m4a", "ogg", "flac", "opus") -> "audio"
            else -> "image"
        }
        val id = UUID.randomUUID().toString().replace("-", "").take(12)
        return PickProbeResult(id = id, name = meta.displayName, type = mediaCategory, sizeBytes = meta.sizeBytes)
    }

    /**
     * Impor gaya CapCut (tanpa duplikasi file & tanpa mengubah file asli):
     * Mereferensikan URI/path file di folder target langsung + merekam fingerprint untuk deteksi rename/move.
     */
    @JvmOverloads
    fun importUri(
        uri: Uri,
        forcedCategory: String? = null,
        preAssignedId: String? = null,
        onChunkProgress: ((copiedBytes: Long, totalBytes: Long) -> Unit)? = null
    ): JSONObject? {
        return referenceUri(
            uri = uri,
            forcedCategory = forcedCategory,
            preAssignedId = preAssignedId,
            registerImmediately = true,
            onProgress = onChunkProgress
        )
    }

    fun referenceUri(
        uri: Uri,
        forcedCategory: String? = null,
        preAssignedId: String? = null,
        registerImmediately: Boolean = true,
        onProgress: ((doneBytes: Long, totalBytes: Long) -> Unit)? = null,
        onStageProgress: ((pct: Int, stage: String) -> Unit)? = null,
        onFailureReason: ((reason: String) -> Unit)? = null
    ): JSONObject? {
        val t0 = System.currentTimeMillis()
        onStageProgress?.invoke(5, "importing")
        val hasPersistedPermission = takeReadPermissionQuietly(uri)

        val meta = queryUriMeta(uri)
        val displayName = meta.displayName
        val rawMime = meta.mimeType
        val id = preAssignedId?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString().replace("-", "").take(12)

        val extFromName = displayName.substringAfterLast('.', "").lowercase()
        val extFromMime = MimeTypeMap.getSingleton().getExtensionFromMimeType(rawMime)?.lowercase()
        val ext = when {
            extFromName.isNotEmpty() && extFromName.length <= 5 -> extFromName
            !extFromMime.isNullOrEmpty() -> extFromMime
            rawMime == "model/gltf-binary" -> "glb"
            rawMime == "model/gltf+json" -> "gltf"
            rawMime.startsWith("video/") -> "mp4"
            rawMime.startsWith("audio/") -> "mp3"
            forcedCategory == "model3d" -> "glb"
            else -> "png"
        }

        val mediaCategory = when {
            forcedCategory != null -> forcedCategory
            rawMime == "model/gltf-binary" || rawMime == "model/gltf+json" || ext in setOf("glb", "gltf") -> "model3d"
            rawMime.startsWith("video/") || ext in setOf("mp4", "mov", "webm", "mkv", "3gp") -> "video"
            rawMime.startsWith("audio/") || ext in setOf("mp3", "wav", "aac", "m4a", "ogg", "flac", "opus") -> "audio"
            else -> "image"
        }

        // Verifikasi file bisa dibuka secara read-only langsung di folder target tanpa disalin
        var openErrorReason: String? = null
        val (fingerprint, measuredSize) = try {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                val actualSize = pfd.statSize.takeIf { it > 0L } ?: meta.sizeBytes
                val fp = computeFingerprintFromFd(pfd.fileDescriptor, actualSize)
                fp to actualSize
            } ?: run {
                openErrorReason = "File tidak dapat dibuka oleh sistem ($displayName)"
                "" to meta.sizeBytes
            }
        } catch (e: SecurityException) {
            openErrorReason = "Izin akses file ditolak ($displayName)"
            "" to meta.sizeBytes
        } catch (e: Exception) {
            openErrorReason = e.message?.takeIf { it.isNotBlank() } ?: "Gagal membuka URI file ($displayName)"
            "" to meta.sizeBytes
        }

        if (measuredSize <= 0L && fingerprint.isEmpty()) {
            val canOpen = try {
                context.contentResolver.openFileDescriptor(uri, "r")?.use { true } ?: false
            } catch (e: SecurityException) {
                openErrorReason = "Izin akses file ditolak ($displayName)"
                false
            } catch (e: Exception) {
                openErrorReason = openErrorReason ?: e.message ?: "File tidak dapat diakses ($displayName)"
                false
            }
            if (!canOpen) {
                val reason = openErrorReason ?: "File tidak dapat dibaca ($displayName)"
                NativeRuntimeLogStore.log("import", "error", "Gagal membaca referensi file $displayName: $reason", "MediaStorageHelper")
                onFailureReason?.invoke(reason)
                return null
            }
        }
        val fileSize = max(meta.sizeBytes, measuredSize)
        onProgress?.invoke(fileSize, fileSize)
        onStageProgress?.invoke(25, "importing")

        val targetFileName = "${id}.${ext}"
        // Guard against next-day stuck playback when Android Photo Picker / non-SAF provider grants temporary URI access
        val hasReadableDirectPath = meta.sourcePath.isNotBlank() && try {
            val f = File(meta.sourcePath)
            f.exists() && f.isFile && f.canRead() && f.length() > 0L
        } catch (_: Exception) { false }
        if (!hasPersistedPermission && !hasReadableDirectPath) {
            val fallbackFile = File(mediaDir, targetFileName)
            if (!fallbackFile.exists() || fallbackFile.length() <= 0L) {
                try {
                    context.contentResolver.openInputStream(uri)?.use { input ->
                        FileOutputStream(fallbackFile).use { output ->
                            val buf = ByteArray(128 * 1024)
                            while (true) {
                                val read = input.read(buf)
                                if (read <= 0) break
                                output.write(buf, 0, read)
                            }
                            output.flush()
                        }
                    }
                    NativeRuntimeLogStore.log(
                        "import",
                        "info",
                        "Menyimpan salinan lokal $targetFileName karena izin URI tidak persisten",
                        "MediaStorageHelper"
                    )
                } catch (_: Exception) {
                    try { if (fallbackFile.exists()) fallbackFile.delete() } catch (_: Exception) {}
                }
            }
        }
        var width = 0
        var height = 0
        var durationMs = 0L
        var thumbUrl = ""
        var videoFps = 0
        var hasAudio = mediaCategory == "audio"

        if (mediaCategory == "video") {
            onStageProgress?.invoke(45, "importing")
            val retriever = MediaMetadataRetriever()
            var retrieverFailedError: String? = null
            try {
                retriever.setDataSource(context, uri)
                width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
                height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
                val rot = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
                if (rot == 90 || rot == 270) {
                    val tmp = width
                    width = height
                    height = tmp
                }
                durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L

                val (probedFps, probedAudio) = probeVideoFpsAndAudioFromUri(uri, retriever, durationMs)
                videoFps = probedFps
                hasAudio = probedAudio

                onStageProgress?.invoke(72, "importing")
                val frameBitmap = extractRepresentativeVideoFrame(retriever, durationMs.coerceAtLeast(1000L))
                if (frameBitmap != null) {
                    val thumbName = "thumb_${id}.jpg"
                    val thumbFile = File(thumbsDir, thumbName)
                    try {
                        saveScaledThumbnail(frameBitmap, thumbFile)
                        thumbUrl = "https://$APP_HOST/thumbs/$thumbName"
                    } catch (_: Exception) {
                    } finally {
                        try { frameBitmap.recycle() } catch (_: Exception) {}
                    }
                }
            } catch (t: Throwable) {
                retrieverFailedError = t.message?.takeIf { it.isNotBlank() } ?: t.javaClass.simpleName
                NativeRuntimeLogStore.log("import", "warn", "Retriever gagal untuk $displayName ($retrieverFailedError), mencoba MediaExtractor", "MediaStorageHelper")
            } finally {
                try { retriever.release() } catch (_: Exception) {}
            }

            if (width <= 0 || height <= 0 || retrieverFailedError != null) {
                val extractor = android.media.MediaExtractor()
                var foundVideoTrack = false
                try {
                    extractor.setDataSource(context, uri, null)
                    for (i in 0 until extractor.trackCount) {
                        val fmt = extractor.getTrackFormat(i)
                        val trackMime = fmt.getString(android.media.MediaFormat.KEY_MIME) ?: continue
                        if (trackMime.startsWith("video/")) {
                            foundVideoTrack = true
                            if (width <= 0 && fmt.containsKey(android.media.MediaFormat.KEY_WIDTH)) {
                                width = fmt.getInteger(android.media.MediaFormat.KEY_WIDTH)
                            }
                            if (height <= 0 && fmt.containsKey(android.media.MediaFormat.KEY_HEIGHT)) {
                                height = fmt.getInteger(android.media.MediaFormat.KEY_HEIGHT)
                            }
                            if (durationMs <= 0L && fmt.containsKey(android.media.MediaFormat.KEY_DURATION)) {
                                val durUs = try { fmt.getLong(android.media.MediaFormat.KEY_DURATION) } catch (_: Exception) { 0L }
                                if (durUs > 0L) durationMs = durUs / 1000L
                            }
                        } else if (trackMime.startsWith("audio/")) {
                            hasAudio = true
                        }
                    }
                    if (!foundVideoTrack && width <= 0) {
                        val reason = "Tidak ada track video valid di $displayName"
                        NativeRuntimeLogStore.log("import", "error", reason, "MediaStorageHelper")
                        onFailureReason?.invoke(reason)
                        return null
                    }
                } catch (e: Throwable) {
                    if (width <= 0 || height <= 0) {
                        val reason = "Video tidak dapat dibaca (${retrieverFailedError ?: e.message ?: displayName})"
                        NativeRuntimeLogStore.log("import", "error", reason, "MediaStorageHelper")
                        onFailureReason?.invoke(reason)
                        return null
                    }
                } finally {
                    try { extractor.release() } catch (_: Exception) {}
                }
            }
            if (width <= 0) width = 1280
            if (height <= 0) height = 720
            if (durationMs <= 0L) durationMs = 3000L
            onStageProgress?.invoke(95, "importing")
        } else if (mediaCategory == "audio") {
            onStageProgress?.invoke(50, "importing")
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, uri)
                durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 5000L
            } catch (_: Throwable) {
                durationMs = 5000L
            } finally {
                try { retriever.release() } catch (_: Exception) {}
            }
            onStageProgress?.invoke(95, "importing")
        } else if (mediaCategory == "model3d") {
            onStageProgress?.invoke(75, "importing")
            width = 400
            height = 400
            durationMs = 5000L
            hasAudio = false
            onStageProgress?.invoke(95, "importing")
        } else {
            try {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                    BitmapFactory.decodeFileDescriptor(pfd.fileDescriptor, null, opts)
                }
                val validBounds = opts.outWidth > 0 && opts.outHeight > 0
                width = opts.outWidth.coerceAtLeast(1)
                height = opts.outHeight.coerceAtLeast(1)

                val exifRot = try {
                    context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                        val exif = ExifInterface(pfd.fileDescriptor)
                        when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                            else -> 0f
                        }
                    } ?: 0f
                } catch (_: Throwable) { 0f }

                if (exifRot == 90f || exifRot == 270f) {
                    val tmp = width
                    width = height
                    height = tmp
                }

                if (validBounds) {
                    val sampleOpts = BitmapFactory.Options().apply {
                        inSampleSize = calculateInSampleSize(opts.outWidth.coerceAtLeast(1), opts.outHeight.coerceAtLeast(1), 320, 320)
                    }
                    context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                        BitmapFactory.decodeFileDescriptor(pfd.fileDescriptor, null, sampleOpts)
                    }?.let { rawBmp ->
                        val bmp = if (exifRot != 0f) {
                            val m = Matrix().apply { postRotate(exifRot) }
                            Bitmap.createBitmap(rawBmp, 0, 0, rawBmp.width, rawBmp.height, m, true).also {
                                if (it !== rawBmp) rawBmp.recycle()
                            }
                        } else rawBmp
                        val thumbName = "thumb_${id}.jpg"
                        val thumbFile = File(thumbsDir, thumbName)
                        saveScaledThumbnail(bmp, thumbFile)
                        bmp.recycle()
                        thumbUrl = "https://$APP_HOST/thumbs/$thumbName"
                    }
                } else {
                    width = 1280
                    height = 720
                }
            } catch (t: Throwable) {
                if (width <= 0) width = 1280
                if (height <= 0) height = 720
                NativeRuntimeLogStore.log("import", "warn", "Fallback dimensi gambar $displayName: ${t.message}", "MediaStorageHelper")
            }
            durationMs = 5000L
        }

        if (registerImmediately) {
            registerSourceEntry(
                SourceEntry(
                    mediaId = id,
                    fileName = targetFileName,
                    name = displayName,
                    sourceUri = uri.toString(),
                    sourcePath = meta.sourcePath,
                    displayPath = meta.displayPath,
                    sizeBytes = fileSize,
                    lastModified = meta.lastModified,
                    fileFingerprint = fingerprint,
                    mimeType = rawMime,
                    width = width,
                    height = height,
                    durationMs = durationMs
                )
            )
        }

        val elapsed = (System.currentTimeMillis() - t0).coerceAtLeast(1L)
        NativeRuntimeLogStore.log(
            "import",
            "ok",
            "Referensi langsung (tanpa duplikasi): $displayName ($mediaCategory, ${width}x${height}, ${fileSize / 1024} KB) dalam ${elapsed} ms",
            "MediaStorageHelper"
        )

        val mediaUrl = "https://$APP_HOST/media/$targetFileName"
        return JSONObject().apply {
            put("id", id)
            put("name", displayName)
            put("type", mediaCategory)
            put("mimeType", rawMime)
            put("fileName", targetFileName)
            put("url", mediaUrl)
            put("thumbUrl", thumbUrl)
            put("sourceUri", uri.toString())
            put("sourcePath", meta.sourcePath)
            put("displayPath", meta.displayPath)
            put("sizeBytes", fileSize)
            put("lastModified", meta.lastModified)
            put("fileFingerprint", fingerprint)
            put("width", width)
            put("height", height)
            put("durationMs", durationMs)
            put("isGif", ext == "gif" || rawMime == "image/gif")
            put("hasAudio", hasAudio)
            if (mediaCategory == "video" && videoFps > 0) {
                put("fps", videoFps)
            }
        }
    }

    fun checkMediaAvailabilityJson(mediaListJson: String): JSONObject {
        val arr = try { JSONArray(mediaListJson) } catch (_: Exception) { JSONArray() }
        val resultsArr = JSONArray()
        val missingIds = JSONArray()

        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val id = item.optString("id", "").trim()
            if (id.isEmpty()) continue
            val origin = item.optString("origin", "")
            val url = item.optString("url", "")
            // Generated internal audio/TTS or built-in procedural assets
            if (origin == "generated" || url.startsWith("data:") || url.startsWith("blob:")) {
                resultsArr.put(JSONObject().put("id", id).put("found", true).put("reason", "internal"))
                continue
            }

            val fileName = item.optString("fileName", "").trim().ifEmpty {
                if (url.contains("/media/")) File(url.substringBefore('?')).name else ""
            }
            val sUri = item.optString("sourceUri", "").trim()
            val sPath = item.optString("sourcePath", "").trim()

            if (sUri.isNotEmpty() || sPath.isNotEmpty()) {
                val entry = SourceEntry(
                    mediaId = id,
                    fileName = fileName,
                    name = item.optString("name", ""),
                    sourceUri = sUri,
                    sourcePath = sPath,
                    displayPath = item.optString("displayPath", sPath),
                    sizeBytes = item.optLong("sizeBytes", 0L),
                    lastModified = item.optLong("lastModified", 0L),
                    fileFingerprint = item.optString("fileFingerprint", ""),
                    mimeType = item.optString("mimeType", "")
                )
                val (found, reason) = checkEntryAvailabilityInternal(context, entry)
                resultsArr.put(JSONObject().put("id", id).put("found", found).put("reason", reason))
                if (!found) missingIds.put(id)
            } else {
                // Legacy app-local file check if no external URI/path was stored
                val localFile = if (fileName.isNotEmpty()) File(mediaDir, File(fileName).name) else null
                val found = localFile != null && localFile.exists() && localFile.isFile && localFile.length() > 0L
                val reason = if (found) "local_ok" else "missing"
                resultsArr.put(JSONObject().put("id", id).put("found", found).put("reason", reason))
                if (!found) missingIds.put(id)
            }
        }

        return JSONObject().apply {
            put("results", resultsArr)
            put("missingIds", missingIds)
            put("missingCount", missingIds.length())
        }
    }

    fun probeAndCompareRelocatedUri(uri: Uri, expectedJson: String): JSONObject {
        val expected = try { JSONObject(expectedJson) } catch (_: Exception) { JSONObject() }
        val expectedId = expected.optString("id", "").trim()
        val expectedType = expected.optString("type", "").trim().ifBlank { null }
        val expectedName = expected.optString("name", "").trim()
        val expectedSize = expected.optLong("sizeBytes", 0L)
        val expectedFp = expected.optString("fileFingerprint", "").trim()
        val expectedW = expected.optInt("width", 0)
        val expectedH = expected.optInt("height", 0)
        val expectedDur = expected.optLong("durationMs", 0L)

        val candidate = referenceUri(
            uri = uri,
            forcedCategory = expectedType,
            preAssignedId = expectedId.ifBlank { null },
            registerImmediately = false
        ) ?: return JSONObject()
            .put("ok", false)
            .put("error", "File yang dipilih tidak dapat dibaca")

        val candName = candidate.optString("name", "").trim()
        val candSize = candidate.optLong("sizeBytes", 0L)
        val candFp = candidate.optString("fileFingerprint", "").trim()
        val candW = candidate.optInt("width", 0)
        val candH = candidate.optInt("height", 0)
        val candDur = candidate.optLong("durationMs", 0L)

        val fpMatch = expectedFp.isNotEmpty() && candFp.isNotEmpty() && expectedFp == candFp
        val sizeMatch = expectedSize > 0L && candSize > 0L && expectedSize == candSize
        val nameMatch = expectedName.isNotEmpty() && candName.equals(expectedName, ignoreCase = false)
        val dimMatch = expectedW > 0 && expectedH > 0 && candW == expectedW && candH == expectedH
        val durMatch = expectedDur > 0L && candDur > 0L && abs(expectedDur - candDur) <= 350L

        val reasons = JSONArray()
        val matchStatus: String
        val isSameFile: Boolean
        val matchLabel: String

        when {
            fpMatch && sizeMatch && nameMatch -> {
                matchStatus = "exact"
                isSameFile = true
                matchLabel = "File Teridentifikasi SAMA (Cocok 100%)"
                reasons.put("Sidik jari isi file & ukuran identik dengan file asli")
                reasons.put("Nama file sama: $candName")
            }
            fpMatch && sizeMatch -> {
                matchStatus = "same_content_renamed"
                isSameFile = true
                matchLabel = "File Teridentifikasi SAMA (Nama Berubah)"
                reasons.put("Sidik jari isi file & ukuran identik meskipun nama berubah ($expectedName → $candName)")
            }
            expectedFp.isEmpty() && nameMatch && sizeMatch && (expectedType != "video" || durMatch) -> {
                matchStatus = "likely_match"
                isSameFile = true
                matchLabel = "File Cocok dengan Referensi Asli"
                reasons.put("Nama file & ukuran sama ($candName)")
            }
            else -> {
                matchStatus = "mismatch"
                isSameFile = false
                matchLabel = "File TIDAK SAMA dengan File Asli"
                if (expectedFp.isNotEmpty() && candFp.isNotEmpty() && expectedFp != candFp) {
                    reasons.put("Sidik jari isi file berbeda")
                }
                if (expectedName.isNotEmpty() && !nameMatch) {
                    reasons.put("Nama berbeda ($expectedName vs $candName)")
                }
                if (expectedSize > 0L && candSize > 0L && !sizeMatch) {
                    reasons.put("Ukuran berbeda (${formatBytesReadable(expectedSize)} vs ${formatBytesReadable(candSize)})")
                }
                if (expectedW > 0 && expectedH > 0 && !dimMatch && expectedType != "audio") {
                    reasons.put("Resolusi berbeda (${expectedW}×${expectedH} vs ${candW}×${candH})")
                }
                if (expectedDur > 0L && candDur > 0L && !durMatch && expectedType != "image") {
                    reasons.put("Durasi berbeda (${expectedDur / 1000}d vs ${candDur / 1000}d)")
                }
            }
        }

        return JSONObject().apply {
            put("ok", true)
            put("targetMediaId", expectedId)
            put("matchStatus", matchStatus)
            put("isSameFile", isSameFile)
            put("matchLabel", matchLabel)
            put("reasons", reasons)
            put("expected", expected)
            put("candidate", candidate)
        }
    }

    fun confirmRelocatedMediaJson(itemJson: String): Boolean {
        val obj = try { JSONObject(itemJson) } catch (_: Exception) { return false }
        val entry = SourceEntry.fromJson(obj) ?: return false
        if (entry.sourceUri.isNotBlank()) {
            try { takeReadPermissionQuietly(Uri.parse(entry.sourceUri)) } catch (_: Exception) {}
        }
        registerSourceEntry(entry)
        return true
    }

    private fun formatBytesReadable(bytes: Long): String {
        if (bytes < 1024L) return "$bytes B"
        val kb = bytes / 1024.0
        if (kb < 1024.0) return String.format("%.1f KB", kb)
        val mb = kb / 1024.0
        if (mb < 1024.0) return String.format("%.1f MB", mb)
        return String.format("%.2f GB", mb / 1024.0)
    }

    private fun readFormatDouble(fmt: MediaFormat, key: String): Double? {
        if (!fmt.containsKey(key)) return null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                return fmt.getNumber(key)?.toDouble()
            } catch (_: Exception) {}
        }
        return try {
            fmt.getFloat(key).toDouble()
        } catch (_: ClassCastException) {
            try {
                fmt.getInteger(key).toDouble()
            } catch (_: Exception) {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun probeVideoFpsAndAudioFromUri(
        uri: Uri,
        retriever: MediaMetadataRetriever,
        durationMs: Long
    ): Pair<Int, Boolean> {
        var detectedAudio = false
        var rawFps = 0.0
        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(context, uri, null)
            var videoTrack = -1
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("audio/")) {
                    detectedAudio = true
                } else if (mime.startsWith("video/") && videoTrack < 0) {
                    videoTrack = i
                    val headerFps = readFormatDouble(fmt, MediaFormat.KEY_FRAME_RATE)
                    if (headerFps != null && headerFps.isFinite() && headerFps > 0.5) {
                        rawFps = headerFps
                    }
                }
            }

            if (rawFps <= 0.5) {
                val capFps = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CAPTURE_FRAMERATE)
                    ?.toDoubleOrNull()
                if (capFps != null && capFps.isFinite() && capFps > 0.5) {
                    rawFps = capFps
                }
            }

            if (rawFps <= 0.5 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && durationMs > 200L) {
                val frameCnt = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)
                    ?.toDoubleOrNull()
                if (frameCnt != null && frameCnt >= 2.0) {
                    rawFps = frameCnt / (durationMs.toDouble() / 1000.0)
                }
            }

            if (rawFps <= 0.5 && videoTrack >= 0) {
                extractor.selectTrack(videoTrack)
                val timestamps = ArrayList<Long>(28)
                for (n in 0 until 28) {
                    val t = extractor.sampleTime
                    if (t < 0L) break
                    timestamps.add(t)
                    if (!extractor.advance()) break
                }
                if (timestamps.size >= 4) {
                    timestamps.sort()
                    val deltas = ArrayList<Long>(timestamps.size - 1)
                    for (k in 1 until timestamps.size) {
                        val d = timestamps[k] - timestamps[k - 1]
                        if (d in 2_000L..500_000L) deltas.add(d)
                    }
                    if (deltas.isNotEmpty()) {
                        deltas.sort()
                        val medianUs = deltas[deltas.size / 2]
                        if (medianUs > 0L) rawFps = 1_000_000.0 / medianUs.toDouble()
                    }
                }
            }
        } catch (_: Throwable) {
        } finally {
            try { extractor.release() } catch (_: Exception) {}
        }

        if (!detectedAudio) {
            val mmrAudio = try {
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)
            } catch (_: Exception) { null }
            if (mmrAudio.equals("yes", ignoreCase = true) || mmrAudio == "1") {
                detectedAudio = true
            }
        }

        return normalizeVideoFps(rawFps) to detectedAudio
    }

    private fun isBitmapMostlyBlack(bmp: Bitmap): Boolean {
        val w = bmp.width
        val h = bmp.height
        if (w <= 0 || h <= 0) return true
        val stepX = (w / 8).coerceAtLeast(1)
        val stepY = (h / 8).coerceAtLeast(1)
        var sumLuma = 0.0
        var maxPeak = 0
        var count = 0
        var y = stepY / 2
        while (y < h) {
            var x = stepX / 2
            while (x < w) {
                val px = bmp.getPixel(x, y)
                val r = (px shr 16) and 0xFF
                val g = (px shr 8) and 0xFF
                val b = px and 0xFF
                val luma = 0.299 * r + 0.587 * g + 0.114 * b
                sumLuma += luma
                val peak = maxOf(r, g, b)
                if (peak > maxPeak) maxPeak = peak
                count++
                x += stepX
            }
            y += stepY
        }
        if (count == 0) return true
        return (sumLuma / count) < 16.0 && maxPeak < 36
    }

    private fun extractRepresentativeVideoFrame(retriever: MediaMetadataRetriever, durationMs: Long): Bitmap? {
        val durUs = (durationMs.coerceAtLeast(100L) * 1000L)
        val probesUs = listOf(
            0L,
            minOf(1_200_000L, (durUs * 0.22).toLong()).coerceAtLeast(250_000L),
            minOf(3_500_000L, (durUs * 0.45).toLong()).coerceAtLeast(500_000L)
        ).distinct()
        var fallbackBmp: Bitmap? = null
        for (probeUs in probesUs) {
            val candidate = try {
                retriever.getFrameAtTime(probeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            } catch (_: Exception) { null } ?: continue
            if (!isBitmapMostlyBlack(candidate)) {
                fallbackBmp?.let { try { it.recycle() } catch (_: Exception) {} }
                return candidate
            }
            if (fallbackBmp == null) fallbackBmp = candidate
            else try { candidate.recycle() } catch (_: Exception) {}
        }
        if (fallbackBmp != null) return fallbackBmp
        return try { retriever.getFrameAtTime(-1L) } catch (_: Exception) { null }
    }

    fun extractVideoFilmstrip(fileName: String, proxyFileName: String?, maxFrames: Int = 6): JSONObject {
        val mediaIdHint = File(fileName).name.substringBeforeLast('.')
        val handle = openResolvedMedia(mediaDir, fileName, mediaIdHint, allowProxyFallback = false)
            ?: proxyFileName?.takeIf { it.isNotBlank() }?.let {
                openResolvedMedia(mediaDir, it, mediaIdHint, allowProxyFallback = false)
            }
            ?: return JSONObject().put("ok", false).put("error", "file_not_found")

        val count = maxFrames.coerceIn(3, 8)
        val retriever = MediaMetadataRetriever()
        val tiles = JSONArray()
        try {
            handle.setDataSource(retriever)
            val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L
            val durUs = (durationMs.coerceAtLeast(200L) * 1000L)
            for (i in 0 until count) {
                val baseTimeUs = ((durUs * (i + 0.5)) / count).toLong().coerceIn(0L, (durUs - 50_000L).coerceAtLeast(0L))
                var bmp = try {
                    retriever.getFrameAtTime(baseTimeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                } catch (_: Exception) { null }
                if (i == 0 && (bmp == null || isBitmapMostlyBlack(bmp))) {
                    val altUs = minOf(750_000L, (durUs * 0.14).toLong()).coerceAtLeast(180_000L)
                    val altBmp = try {
                        retriever.getFrameAtTime(altUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    } catch (_: Exception) { null }
                    if (altBmp != null) {
                        if (!isBitmapMostlyBlack(altBmp) || bmp == null) {
                            bmp?.let { try { it.recycle() } catch (_: Exception) {} }
                            bmp = altBmp
                        } else {
                            try { altBmp.recycle() } catch (_: Exception) {}
                        }
                    }
                }
                if (bmp != null) {
                    try {
                        val scale = minOf(112f / bmp.width.coerceAtLeast(1), 68f / bmp.height.coerceAtLeast(1), 1f)
                        val tw = (bmp.width * scale).toInt().coerceAtLeast(24)
                        val th = (bmp.height * scale).toInt().coerceAtLeast(18)
                        val scaled = if (tw != bmp.width || th != bmp.height) {
                            Bitmap.createScaledBitmap(bmp, tw, th, true)
                        } else bmp
                        val baos = ByteArrayOutputStream()
                        scaled.compress(Bitmap.CompressFormat.JPEG, 72, baos)
                        if (scaled !== bmp) {
                            try { scaled.recycle() } catch (_: Exception) {}
                        }
                        val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                        tiles.put("data:image/jpeg;base64,$b64")
                    } catch (_: Exception) {
                    } finally {
                        try { bmp.recycle() } catch (_: Exception) {}
                    }
                }
            }
        } catch (t: Throwable) {
            return JSONObject().put("ok", false).put("error", t.message ?: "filmstrip_failed")
        } finally {
            try { retriever.release() } catch (_: Exception) {}
            handle.close()
        }
        return JSONObject()
            .put("ok", tiles.length() > 0)
            .put("tiles", tiles)
    }

    private fun saveScaledThumbnail(src: Bitmap, outFile: File) {
        if (src.width <= 0 || src.height <= 0) return
        outFile.parentFile?.mkdirs()
        val maxDim = 240
        val scale = minOf(maxDim.toFloat() / src.width, maxDim.toFloat() / src.height, 1f)
        val targetW = (src.width * scale).toInt().coerceAtLeast(1)
        val targetH = (src.height * scale).toInt().coerceAtLeast(1)
        val scaled = if (targetW != src.width || targetH != src.height) {
            Bitmap.createScaledBitmap(src, targetW, targetH, true)
        } else {
            src
        }
        FileOutputStream(outFile).use { fos ->
            scaled.compress(Bitmap.CompressFormat.JPEG, 76, fos)
        }
        if (scaled !== src) scaled.recycle()
    }

    private fun calculateInSampleSize(w: Int, h: Int, reqW: Int, reqH: Int): Int {
        var inSampleSize = 1
        if (h > reqH || w > reqW) {
            val halfH = h / 2
            val halfW = w / 2
            while ((halfH / inSampleSize) >= reqH && (halfW / inSampleSize) >= reqW) {
                inSampleSize *= 2
            }
        }
        return inSampleSize
    }

    fun findExactReusableProxy(
        excludeMediaId: String = "",
        name: String = "",
        sourceUri: String = "",
        sourcePath: String = "",
        displayPath: String = "",
        sizeBytes: Long = 0L,
        lastModified: Long = 0L,
        fileFingerprint: String = "",
        width: Int = 0,
        height: Int = 0,
        durationMs: Long = 0L
    ): String? {
        if (sizeBytes <= 0L) return null
        val normName = name.trim().lowercase()
        val normUri = sourceUri.trim()
        val normPath = sourcePath.trim().replace('\\', '/').trimEnd('/').lowercase()
        val normDisplay = displayPath.trim().replace('\\', '/').trimEnd('/').lowercase()
        val normFp = fileFingerprint.trim().lowercase()

        val snapshot = synchronized(registryLock) {
            val all = LinkedHashMap<String, SourceEntry>()
            for (e in entriesById.values) all[e.mediaId.ifBlank { e.fileName }] = e
            for (e in entriesByFileName.values) all.putIfAbsent(e.mediaId.ifBlank { e.fileName }, e)
            all.values.toList()
        }

        for (entry in snapshot) {
            if (excludeMediaId.isNotBlank() && entry.mediaId == excludeMediaId) continue
            if (entry.sizeBytes <= 0L || entry.sizeBytes != sizeBytes) continue
            if (normName.isNotEmpty() && entry.name.isNotBlank() && entry.name.trim().lowercase() != normName) continue
            val entryFp = entry.fileFingerprint.trim().lowercase()
            if (normFp.isNotEmpty() && entryFp.isNotEmpty() && entryFp != normFp) continue
            if (lastModified > 0L && entry.lastModified > 0L && entry.lastModified != lastModified) continue
            if (width > 0 && height > 0 && entry.width > 0 && entry.height > 0 && (entry.width != width || entry.height != height)) continue
            if (durationMs > 0L && entry.durationMs > 0L && kotlin.math.abs(entry.durationMs - durationMs) > 250L) continue

            val entryUri = entry.sourceUri.trim()
            val entryPath = entry.sourcePath.trim().replace('\\', '/').trimEnd('/').lowercase()
            val entryDisplay = entry.displayPath.trim().replace('\\', '/').trimEnd('/').lowercase()

            if (normUri.isNotEmpty() && entryUri.isNotEmpty() && normUri != entryUri) continue
            if (normPath.isNotEmpty() && entryPath.isNotEmpty() && normPath != entryPath) continue
            if (normDisplay.isNotEmpty() && entryDisplay.isNotEmpty() && normDisplay != entryDisplay) continue

            val hasCanonicalMatch =
                (normUri.isNotEmpty() && entryUri == normUri) ||
                (normPath.isNotEmpty() && entryPath == normPath) ||
                (normDisplay.isNotEmpty() && entryDisplay == normDisplay) ||
                (normFp.isNotEmpty() && entryFp == normFp)
            if (!hasCanonicalMatch) continue

            val candProxy = entry.proxyFileName.ifBlank {
                if (entry.mediaId.isNotBlank()) VideoProxyWorker.proxyFileNameForId(entry.mediaId) else ""
            }
            if (candProxy.isBlank()) continue
            val proxyFile = File(mediaDir, File(candProxy).name)
            if (proxyFile.exists() && proxyFile.isFile && proxyFile.length() > 1024L) {
                return proxyFile.name
            }
        }
        return null
    }

    fun deleteMediaFile(fileName: String) {
        val safeName = File(fileName).name
        val id = safeName.substringBeforeLast('.')
        val ownProxyName = "proxy_${id}.mp4"
        var ownEntry: SourceEntry? = null
        var proxyStillShared = false
        synchronized(registryLock) {
            ownEntry = entriesById[id] ?: entriesByFileName[safeName]
            entriesByFileName.remove(safeName)
            entriesById.remove(id)
            val removedProxy = ownEntry?.proxyFileName?.takeIf { it.isNotBlank() } ?: ownProxyName
            for (e in entriesById.values) {
                val eProxy = e.proxyFileName.ifBlank { VideoProxyWorker.proxyFileNameForId(e.mediaId) }
                if (eProxy == removedProxy || eProxy == ownProxyName) {
                    proxyStillShared = true
                    break
                }
            }
            persistRegistryLocked()
        }
        // Only remove app cache/internal generated files; NEVER delete user's original file!
        File(mediaDir, safeName).delete()
        File(thumbsDir, "thumb_${id}.jpg").delete()
        File(mediaDir, "thumb_${id}.jpg").delete()
        if (!proxyStillShared) {
            File(mediaDir, ownProxyName).delete()
            File(mediaDir, "${ownProxyName}.tmp").delete()
        }
    }

    private fun dirSize(dir: File?): Long {
        if (dir == null || !dir.exists()) return 0L
        var total = 0L
        val children = dir.listFiles() ?: return 0L
        for (f in children) {
            total += if (f.isDirectory) dirSize(f) else f.length()
        }
        return total
    }

    private fun deleteDirContents(dir: File?, skipRootNames: Set<String> = emptySet()): Pair<Int, Long> {
        if (dir == null || !dir.exists() || !dir.isDirectory) return 0 to 0L
        var count = 0
        var bytes = 0L
        val children = dir.listFiles() ?: return 0 to 0L
        for (f in children) {
            if (skipRootNames.contains(f.name)) continue
            if (f.isDirectory) {
                val (c, b) = deleteDirContents(f)
                count += c
                bytes += b
                try {
                    if (f.listFiles()?.isEmpty() == true) f.delete()
                } catch (_: Exception) {}
            } else {
                val len = f.length()
                try {
                    if (f.delete()) {
                        count++
                        bytes += len
                    }
                } catch (_: Exception) {}
            }
        }
        return count to bytes
    }

    fun getStorageStatsJson(): JSONObject {
        var mediaCount = 0
        var mediaBytes = 0L
        var proxyCount = 0
        var proxyBytes = 0L
        val localIds = HashSet<String>()
        mediaDir.listFiles()?.forEach { f ->
            if (f.isFile) {
                val name = f.name
                when {
                    name.startsWith("proxy_") && !name.endsWith(".tmp") -> {
                        proxyCount++
                        proxyBytes += f.length()
                    }
                    !name.startsWith("thumb_") && !name.endsWith(".tmp") -> {
                        mediaCount++
                        localIds.add(name.substringBeforeLast('.'))
                    }
                }
                mediaBytes += f.length()
            }
        }
        val externalOnlyCount = entriesById.keys.count { !localIds.contains(it) }
        var exportCount = 0
        var exportBytes = 0L
        exportsDir.listFiles()?.forEach { f ->
            if (f.isFile) {
                exportCount++
                exportBytes += f.length()
            }
        }
        val appCacheBytes = dirSize(context.cacheDir) + dirSize(context.codeCacheDir)
        return JSONObject().apply {
            put("mediaCount", mediaCount + externalOnlyCount)
            put("mediaBytes", mediaBytes)
            put("proxyCount", proxyCount)
            put("proxyBytes", proxyBytes)
            put("exportCount", exportCount)
            put("exportBytes", exportBytes)
            put("appCacheBytes", appCacheBytes)
            put("cacheBytes", exportBytes + appCacheBytes)
            put("totalBytes", mediaBytes + exportBytes + appCacheBytes)
        }
    }

    fun clearTempCache(usedFileNames: Set<String>?, cleanOrphanMedia: Boolean): JSONObject {
        var deletedCount = 0
        var freedBytes = 0L

        val (cacheDel, cacheBytes) = deleteDirContents(context.cacheDir, setOf("WebView", "thumbs"))
        deletedCount += cacheDel
        freedBytes += cacheBytes

        val (codeDel, codeBytes) = deleteDirContents(context.codeCacheDir)
        deletedCount += codeDel
        freedBytes += codeBytes

        val now = System.currentTimeMillis()
        exportsDir.listFiles()?.forEach { f ->
            if (f.isFile && (now - f.lastModified() > 15_000L)) {
                val len = f.length()
                if (f.delete()) {
                    deletedCount++
                    freedBytes += len
                }
            }
        }

        if (cleanOrphanMedia && usedFileNames != null) {
            val orphanRes = cleanupUnusedFiles(usedFileNames)
            deletedCount += orphanRes.optInt("deletedCount", 0)
            freedBytes += orphanRes.optLong("freedBytes", 0L)
        }

        return JSONObject().apply {
            put("deletedCount", deletedCount)
            put("freedBytes", freedBytes)
        }
    }

    fun cleanupUnusedFiles(usedFileNames: Set<String>): JSONObject {
        val keptIds = usedFileNames.mapTo(HashSet()) { File(it).name.substringBeforeLast('.') }
        var deletedCount = 0
        var freedBytes = 0L
        val now = System.currentTimeMillis()

        mediaDir.listFiles()?.forEach { f ->
            if (!f.isFile) return@forEach
            val name = f.name
            val keep = when {
                name.endsWith(".tmp") -> (now - f.lastModified()) <= 60_000L
                name.startsWith("thumb_") && name.endsWith(".jpg") -> {
                    val thumbId = name.removePrefix("thumb_").removeSuffix(".jpg")
                    keptIds.contains(thumbId)
                }
                name.startsWith("proxy_") && name.endsWith(".mp4") -> {
                    val proxyId = name.removePrefix("proxy_").removeSuffix(".mp4")
                    keptIds.contains(proxyId) || usedFileNames.contains(name)
                }
                else -> usedFileNames.contains(name)
            }
            if (!keep) {
                val len = f.length()
                if (f.delete()) {
                    deletedCount++
                    freedBytes += len
                }
            }
        }

        thumbsDir.listFiles()?.forEach { f ->
            if (!f.isFile) return@forEach
            val thumbId = f.name.removePrefix("thumb_").removeSuffix(".jpg")
            if (!keptIds.contains(thumbId) && (now - f.lastModified() > 60_000L)) {
                val len = f.length()
                if (f.delete()) {
                    deletedCount++
                    freedBytes += len
                }
            }
        }

        exportsDir.listFiles()?.forEach { f ->
            if (f.isFile && (now - f.lastModified() > 120_000L)) {
                val len = f.length()
                if (f.delete()) {
                    deletedCount++
                    freedBytes += len
                }
            }
        }

        return JSONObject().apply {
            put("deletedCount", deletedCount)
            put("freedBytes", freedBytes)
        }
    }

    fun importFontUri(uri: Uri): JSONObject? {
        val resolver = context.contentResolver
        var displayName = "CustomFont_${System.currentTimeMillis()}.ttf"
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) cursor.getString(idx)?.let { displayName = it }
            }
        }
        val ext = displayName.substringAfterLast('.', "ttf").lowercase()
        val safeExt = if (ext in setOf("ttf", "otf", "woff", "woff2")) ext else "ttf"
        val id = UUID.randomUUID().toString().replace("-", "").take(10)
        val fileName = "${id}.${safeExt}"
        val outFile = File(fontsDir, fileName)
        resolver.openInputStream(uri)?.use { inp ->
            FileOutputStream(outFile).use { out ->
                val chunkBuf = ByteArray(64 * 1024)
                var copiedSinceYield = 0L
                while (true) {
                    val n = inp.read(chunkBuf)
                    if (n <= 0) break
                    out.write(chunkBuf, 0, n)
                    copiedSinceYield += n
                    if (copiedSinceYield >= 512 * 1024) {
                        copiedSinceYield = 0L
                        Thread.yield()
                    }
                }
                out.flush()
            }
        } ?: return null

        val familyName = displayName.substringBeforeLast('.').replace(Regex("[^a-zA-Z0-9 _-]"), "").trim()
            .ifEmpty { "Font_$id" }
        return JSONObject().apply {
            put("id", id)
            put("name", familyName)
            put("fileName", fileName)
            put("url", "https://$APP_HOST/userfonts/$fileName")
        }
    }

    fun interceptRequest(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url ?: return null
        if (url.host != APP_HOST) return null
        val path = (url.path ?: "/").trimStart('/')

        if (path.startsWith("thumbs/")) {
            val fileName = path.removePrefix("thumbs/").substringBefore('?')
            val file = File(thumbsDir, File(fileName).name)
            if (file.exists() && file.isFile) {
                return serveFileWithRange(file, request.requestHeaders, "public, max-age=3600")
            }
            return notFoundResponse()
        }

        if (path.startsWith("media/")) {
            val fileName = path.removePrefix("media/").substringBefore('?')
            val cleanName = File(fileName).name
            val idHint = cleanName.substringBeforeLast('.')
            val handle = openResolvedMedia(mediaDir, cleanName, idHint, allowProxyFallback = false)
                ?: return notFoundResponse()
            return if (handle.file != null) {
                handle.close()
                serveFileWithRange(handle.file, request.requestHeaders, "no-cache")
            } else if (handle.pfd != null) {
                servePfdWithRange(handle.pfd, cleanName, handle.lengthBytes, request.requestHeaders, "no-cache")
            } else {
                handle.close()
                notFoundResponse()
            }
        }

        if (path.startsWith("userfonts/")) {
            val fileName = path.removePrefix("userfonts/").substringBefore('?')
            val file = File(fontsDir, File(fileName).name)
            if (file.exists() && file.isFile) {
                return serveFileWithRange(file, request.requestHeaders, "public, max-age=3600")
            }
            return notFoundResponse()
        }

        if (path.startsWith("exports/")) {
            val fileName = path.removePrefix("exports/").substringBefore('?')
            val file = File(exportsDir, File(fileName).name)
            if (file.exists() && file.isFile) {
                return serveFileWithRange(file, request.requestHeaders, "no-cache")
            }
            return notFoundResponse()
        }

        if (path == "img/filter_landscape" || path == "img/filter_landscape.jpg") {
            return try {
                val headers = mapOf(
                    "Access-Control-Allow-Origin" to "*",
                    "Cache-Control" to "max-age=86400"
                )
                WebResourceResponse(
                    "image/jpeg",
                    null,
                    200,
                    "OK",
                    headers,
                    context.resources.openRawResource(R.drawable.img_filter_landscape)
                )
            } catch (_: Exception) {
                notFoundResponse()
            }
        }

        val assetPath = if (path.isEmpty()) "www/index.html" else "www/$path"
        return try {
            val stream = BufferedInputStream(context.assets.open(assetPath), 16 * 1024)
            val mime = guessMimeType(assetPath)
            val isVendorImmutable = assetPath.startsWith("www/vendor/", ignoreCase = true)
            val cacheHeader = if (isVendorImmutable) {
                "public, max-age=86400"
            } else {
                "no-cache, no-store, must-revalidate"
            }
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Cache-Control" to cacheHeader
            )
            WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
        } catch (_: Exception) {
            null
        }
    }

    private fun servePfdWithRange(
        pfd: ParcelFileDescriptor,
        fileNameForMime: String,
        knownTotalSize: Long,
        requestHeaders: Map<String, String>,
        cacheControl: String = "no-cache"
    ): WebResourceResponse {
        val totalSize = pfd.statSize.takeIf { it > 0L } ?: knownTotalSize
        val mime = guessMimeType(fileNameForMime)
        val rangeHeader = requestHeaders.entries
            .firstOrNull { it.key.equals("Range", ignoreCase = true) }
            ?.value

        if (rangeHeader != null && rangeHeader.startsWith("bytes=") && totalSize > 0) {
            val rangeSpec = rangeHeader.removePrefix("bytes=").split(',')[0].trim()
            val parts = rangeSpec.split('-')
            val startRaw = parts.getOrNull(0)?.trim()?.toLongOrNull()
            val endRaw = parts.getOrNull(1)?.trim()?.toLongOrNull()
            val start: Long
            val end: Long
            if (startRaw == null && endRaw != null) {
                start = (totalSize - endRaw).coerceAtLeast(0L)
                end = totalSize - 1
            } else {
                start = (startRaw ?: 0L).coerceAtLeast(0L)
                if (start >= totalSize) {
                    try { pfd.close() } catch (_: Exception) {}
                    val headers = mapOf(
                        "Accept-Ranges" to "bytes",
                        "Content-Range" to "bytes */$totalSize",
                        "Access-Control-Allow-Origin" to "*"
                    )
                    return WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        416,
                        "Range Not Satisfiable",
                        headers,
                        ByteArrayInputStream(ByteArray(0))
                    )
                }
                end = (endRaw ?: (totalSize - 1)).coerceIn(start, totalSize - 1)
            }
            val length = (end - start + 1).coerceAtLeast(0L)
            val fis = FileInputStream(pfd.fileDescriptor)
            if (start > 0L) {
                try {
                    fis.channel.position(start)
                } catch (_: Exception) {
                    var skipped = 0L
                    while (skipped < start) {
                        val s = fis.skip(start - skipped)
                        if (s <= 0) break
                        skipped += s
                    }
                }
            }
            val bounded = BufferedInputStream(BoundedInputStream(fis, length, pfd), 64 * 1024)
            val headers = mapOf(
                "Accept-Ranges" to "bytes",
                "Content-Range" to "bytes $start-$end/$totalSize",
                "Content-Length" to length.toString(),
                "Cache-Control" to cacheControl,
                "Access-Control-Allow-Origin" to "*"
            )
            return WebResourceResponse(mime, null, 206, "Partial Content", headers, bounded)
        }

        val fis = BufferedInputStream(PfdClosingInputStream(pfd), 64 * 1024)
        val headers = LinkedHashMap<String, String>().apply {
            put("Accept-Ranges", "bytes")
            if (totalSize > 0L) put("Content-Length", totalSize.toString())
            put("Cache-Control", cacheControl)
            put("Access-Control-Allow-Origin", "*")
        }
        return WebResourceResponse(mime, null, 200, "OK", headers, fis)
    }

    private fun serveFileWithRange(
        file: File,
        requestHeaders: Map<String, String>,
        cacheControl: String = "public, max-age=3600"
    ): WebResourceResponse {
        val totalSize = file.length()
        val mime = guessMimeType(file.name)
        val rangeHeader = requestHeaders.entries
            .firstOrNull { it.key.equals("Range", ignoreCase = true) }
            ?.value

        if (rangeHeader != null && rangeHeader.startsWith("bytes=") && totalSize > 0) {
            val rangeSpec = rangeHeader.removePrefix("bytes=").split(',')[0].trim()
            val parts = rangeSpec.split('-')
            val startRaw = parts.getOrNull(0)?.trim()?.toLongOrNull()
            val endRaw = parts.getOrNull(1)?.trim()?.toLongOrNull()
            val start: Long
            val end: Long
            if (startRaw == null && endRaw != null) {
                start = (totalSize - endRaw).coerceAtLeast(0L)
                end = totalSize - 1
            } else {
                start = (startRaw ?: 0L).coerceAtLeast(0L)
                if (start >= totalSize) {
                    val headers = mapOf(
                        "Accept-Ranges" to "bytes",
                        "Content-Range" to "bytes */$totalSize",
                        "Access-Control-Allow-Origin" to "*"
                    )
                    return WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        416,
                        "Range Not Satisfiable",
                        headers,
                        ByteArrayInputStream(ByteArray(0))
                    )
                }
                end = (endRaw ?: (totalSize - 1)).coerceIn(start, totalSize - 1)
            }
            val length = (end - start + 1).coerceAtLeast(0L)

            val fis = FileInputStream(file)
            if (start > 0) {
                try {
                    fis.channel.position(start)
                } catch (_: Exception) {
                    var skipped = 0L
                    while (skipped < start) {
                        val s = fis.skip(start - skipped)
                        if (s <= 0) break
                        skipped += s
                    }
                }
            }
            val bounded = BufferedInputStream(BoundedInputStream(fis, length), 64 * 1024)
            val headers = mapOf(
                "Accept-Ranges" to "bytes",
                "Content-Range" to "bytes $start-$end/$totalSize",
                "Content-Length" to length.toString(),
                "Cache-Control" to cacheControl,
                "Access-Control-Allow-Origin" to "*"
            )
            return WebResourceResponse(mime, null, 206, "Partial Content", headers, bounded)
        }

        val headers = mapOf(
            "Accept-Ranges" to "bytes",
            "Content-Length" to totalSize.toString(),
            "Cache-Control" to cacheControl,
            "Access-Control-Allow-Origin" to "*"
        )
        return WebResourceResponse(mime, null, 200, "OK", headers, BufferedInputStream(FileInputStream(file), 64 * 1024))
    }

    private fun notFoundResponse(): WebResourceResponse {
        return WebResourceResponse(
            "text/plain",
            "UTF-8",
            404,
            "Not Found",
            emptyMap(),
            ByteArrayInputStream(ByteArray(0))
        )
    }

    private fun guessMimeType(path: String): String {
        val ext = path.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "bmp" -> "image/bmp"
            "heic" -> "image/heic"
            "heif" -> "image/heif"
            "avif" -> "image/avif"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "mp4" -> "video/mp4"
            "webm" -> "video/webm"
            "mov" -> "video/quicktime"
            "mkv" -> "video/x-matroska"
            "3gp" -> "video/3gpp"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "m4a", "aac" -> "audio/mp4"
            "ogg" -> "audio/ogg"
            "glb" -> "model/gltf-binary"
            "gltf" -> "model/gltf+json"
            "bin" -> "application/octet-stream"
            else -> "application/octet-stream"
        }
    }

    private class PfdClosingInputStream(
        private val pfd: ParcelFileDescriptor
    ) : InputStream() {
        private val fis = FileInputStream(pfd.fileDescriptor)
        override fun read(): Int = fis.read()
        override fun read(b: ByteArray, off: Int, len: Int): Int = fis.read(b, off, len)
        override fun close() {
            try { fis.close() } catch (_: Exception) {}
            try { pfd.close() } catch (_: Exception) {}
        }
    }

    private class BoundedInputStream(
        private val inner: InputStream,
        private var remaining: Long,
        private val pfd: ParcelFileDescriptor? = null
    ) : InputStream() {
        override fun read(): Int {
            if (remaining <= 0) return -1
            val b = inner.read()
            if (b >= 0) remaining--
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (remaining <= 0) return -1
            val toRead = minOf(len.toLong(), remaining).toInt()
            val count = inner.read(b, off, toRead)
            if (count > 0) remaining -= count
            return count
        }

        override fun close() {
            try { inner.close() } catch (_: Exception) {}
            try { pfd?.close() } catch (_: Exception) {}
        }
    }
}
