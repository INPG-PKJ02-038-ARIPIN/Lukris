package com.example

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt

class MediaStorageHelper(private val context: Context) {

    val mediaDir: File = File(context.filesDir, "media").apply { mkdirs() }
    val exportsDir: File = File(context.filesDir, "exports").apply { mkdirs() }
    val fontsDir: File = File(context.filesDir, "fonts").apply { mkdirs() }

    companion object {
        const val APP_HOST = "appassets.androidplatform.net"
        const val BASE_URL = "https://$APP_HOST/index.html"

        private val STANDARD_FPS = intArrayOf(12, 15, 24, 25, 30, 48, 50, 60, 72, 90, 120, 144, 240)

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

    fun probeUriQuick(uri: Uri, forcedCategory: String? = null): PickProbeResult {
        val resolver = context.contentResolver
        val rawMime = try { resolver.getType(uri) } catch (_: Exception) { null } ?: "application/octet-stream"
        var displayName = "media_${System.currentTimeMillis()}"
        var fileSize = 0L
        try {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                        if (nameIdx >= 0) {
                            cursor.getString(nameIdx)?.let { if (it.isNotBlank()) displayName = it }
                        }
                        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                            fileSize = cursor.getLong(sizeIdx)
                        }
                    }
                }
        } catch (_: Exception) {}
        val ext = displayName.substringAfterLast('.', "").lowercase()
        val mediaCategory = when {
            forcedCategory != null -> forcedCategory
            rawMime.startsWith("video/") || ext in setOf("mp4", "mov", "webm", "mkv", "3gp") -> "video"
            rawMime.startsWith("audio/") || ext in setOf("mp3", "wav", "aac", "m4a", "ogg", "flac", "opus") -> "audio"
            else -> "image"
        }
        val id = UUID.randomUUID().toString().replace("-", "").take(12)
        return PickProbeResult(id = id, name = displayName, type = mediaCategory, sizeBytes = fileSize)
    }

    @JvmOverloads
    fun importUri(
        uri: Uri,
        forcedCategory: String? = null,
        preAssignedId: String? = null,
        onChunkProgress: ((copiedBytes: Long, totalBytes: Long) -> Unit)? = null
    ): JSONObject? {
        val t0 = System.currentTimeMillis()
        val resolver = context.contentResolver
        val rawMime = try { resolver.getType(uri) } catch (_: Exception) { null } ?: "application/octet-stream"
        var displayName = "media_${System.currentTimeMillis()}"
        var fileSize = 0L

        try {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                        if (nameIdx >= 0) {
                            cursor.getString(nameIdx)?.let { if (it.isNotBlank()) displayName = it }
                        }
                        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                            fileSize = cursor.getLong(sizeIdx)
                        }
                    }
                }
        } catch (_: Exception) {}

        val id = preAssignedId?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString().replace("-", "").take(12)
        val extFromName = displayName.substringAfterLast('.', "").lowercase()
        val extFromMime = MimeTypeMap.getSingleton().getExtensionFromMimeType(rawMime)?.lowercase()
        val ext = when {
            extFromName.isNotEmpty() && extFromName.length <= 5 -> extFromName
            !extFromMime.isNullOrEmpty() -> extFromMime
            rawMime.startsWith("video/") -> "mp4"
            rawMime.startsWith("audio/") -> "mp3"
            else -> "png"
        }

        val mediaCategory = when {
            forcedCategory != null -> forcedCategory
            rawMime.startsWith("video/") || ext in setOf("mp4", "mov", "webm", "mkv", "3gp") -> "video"
            rawMime.startsWith("audio/") || ext in setOf("mp3", "wav", "aac", "m4a", "ogg", "flac", "opus") -> "audio"
            else -> "image"
        }

        val targetFileName = "${id}.${ext}"
        val targetFile = File(mediaDir, targetFileName)

        try {
            val copied = resolver.openInputStream(uri)?.use { input ->
                FileOutputStream(targetFile).use { output ->
                    val chunkSize = 64 * 1024
                    val buffer = ByteArray(chunkSize)
                    var totalCopied = 0L
                    var yieldAccum = 0L
                    var lastReportMs = 0L
                    onChunkProgress?.invoke(0L, fileSize)
                    while (true) {
                        val readCount = input.read(buffer, 0, chunkSize)
                        if (readCount <= 0) break
                        output.write(buffer, 0, readCount)
                        totalCopied += readCount
                        yieldAccum += readCount
                        if (yieldAccum >= 512 * 1024) {
                            yieldAccum = 0L
                            Thread.yield()
                        }
                        val nowMs = System.currentTimeMillis()
                        if (nowMs - lastReportMs >= 64L) {
                            lastReportMs = nowMs
                            onChunkProgress?.invoke(totalCopied, fileSize)
                        }
                    }
                    output.flush()
                    onChunkProgress?.invoke(totalCopied, maxOf(totalCopied, fileSize))
                }
                true
            } ?: false
            if (!copied) {
                NativeRuntimeLogStore.log("import", "error", "Gagal membuka stream untuk $displayName", "MediaStorageHelper")
                return null
            }
        } catch (t: Throwable) {
            try { targetFile.delete() } catch (_: Exception) {}
            NativeRuntimeLogStore.log("import", "error", "Salin media gagal ($displayName): ${t.message}", "MediaStorageHelper")
            return null
        }

        if (fileSize <= 0L) {
            fileSize = targetFile.length()
        }

        var width = 0
        var height = 0
        var durationMs = 0L
        var thumbUrl = ""
        var videoFps = 0
        var hasAudio = mediaCategory == "audio"

        if (mediaCategory == "video") {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(targetFile.absolutePath)
                width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 1280
                height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 720
                val rot = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
                if (rot == 90 || rot == 270) {
                    val tmp = width
                    width = height
                    height = tmp
                }
                durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L

                val (probedFps, probedAudio) = probeVideoFpsAndAudio(targetFile, retriever, durationMs)
                videoFps = probedFps
                hasAudio = probedAudio

                val frameBitmap = extractRepresentativeVideoFrame(retriever, durationMs)
                if (frameBitmap != null) {
                    val thumbName = "thumb_${id}.jpg"
                    val thumbFile = File(mediaDir, thumbName)
                    try {
                        saveScaledThumbnail(frameBitmap, thumbFile)
                        thumbUrl = "https://$APP_HOST/media/$thumbName"
                    } catch (_: Exception) {
                        // Thumbnail optional; continue with video metadata
                    } finally {
                        try { frameBitmap.recycle() } catch (_: Exception) {}
                    }
                }
            } catch (t: Throwable) {
                width = 1280
                height = 720
                durationMs = 5000L
                NativeRuntimeLogStore.log("import", "warn", "Fallback metadata video $displayName: ${t.message}", "MediaStorageHelper")
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {}
            }
        } else if (mediaCategory == "audio") {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(targetFile.absolutePath)
                durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 5000L
            } catch (_: Throwable) {
                durationMs = 5000L
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {}
            }
        } else {
            // Image or GIF
            try {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(targetFile.absolutePath, opts)
                val validBounds = opts.outWidth > 0 && opts.outHeight > 0
                width = opts.outWidth.coerceAtLeast(1)
                height = opts.outHeight.coerceAtLeast(1)

                val exifRot = try {
                    val exif = ExifInterface(targetFile.absolutePath)
                    when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                        ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                        ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                        ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                        else -> 0f
                    }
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
                    BitmapFactory.decodeFile(targetFile.absolutePath, sampleOpts)?.let { rawBmp ->
                        val bmp = if (exifRot != 0f) {
                            val m = Matrix().apply { postRotate(exifRot) }
                            Bitmap.createBitmap(rawBmp, 0, 0, rawBmp.width, rawBmp.height, m, true).also {
                                if (it !== rawBmp) rawBmp.recycle()
                            }
                        } else rawBmp
                        val thumbName = "thumb_${id}.jpg"
                        val thumbFile = File(mediaDir, thumbName)
                        saveScaledThumbnail(bmp, thumbFile)
                        bmp.recycle()
                        thumbUrl = "https://$APP_HOST/media/$thumbName"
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

        val elapsed = (System.currentTimeMillis() - t0).coerceAtLeast(1L)
        NativeRuntimeLogStore.log(
            "import",
            "ok",
            "Impor native selesai: $displayName ($mediaCategory, ${width}x${height}, ${fileSize / 1024} KB) dalam ${elapsed} ms",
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
            put("width", width)
            put("height", height)
            put("durationMs", durationMs)
            put("sizeBytes", fileSize)
            put("isGif", ext == "gif" || rawMime == "image/gif")
            put("hasAudio", hasAudio)
            if (mediaCategory == "video" && videoFps > 0) {
                put("fps", videoFps)
            }
        }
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

    private fun probeVideoFpsAndAudio(
        file: File,
        retriever: MediaMetadataRetriever,
        durationMs: Long
    ): Pair<Int, Boolean> {
        var detectedAudio = false
        var rawFps = 0.0
        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(file.absolutePath)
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
                        if (d in 2_000L..500_000L) {
                            deltas.add(d)
                        }
                    }
                    if (deltas.isNotEmpty()) {
                        deltas.sort()
                        val medianUs = deltas[deltas.size / 2]
                        if (medianUs > 0L) {
                            rawFps = 1_000_000.0 / medianUs.toDouble()
                        }
                    }
                }
            }
        } catch (_: Throwable) {
        } finally {
            try {
                extractor.release()
            } catch (_: Exception) {}
        }

        if (!detectedAudio) {
            val mmrAudio = try {
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)
            } catch (_: Exception) {
                null
            }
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
            } catch (_: Exception) {
                null
            } ?: continue
            if (!isBitmapMostlyBlack(candidate)) {
                fallbackBmp?.let { try { it.recycle() } catch (_: Exception) {} }
                return candidate
            }
            if (fallbackBmp == null) {
                fallbackBmp = candidate
            } else {
                try { candidate.recycle() } catch (_: Exception) {}
            }
        }
        if (fallbackBmp != null) return fallbackBmp
        return try {
            retriever.getFrameAtTime(-1L)
        } catch (_: Exception) {
            null
        }
    }

    fun extractVideoFilmstrip(fileName: String, proxyFileName: String?, maxFrames: Int = 6): JSONObject {
        val cleanProxy = proxyFileName?.trim()?.takeIf { it.isNotEmpty() }?.let { File(it).name }
        val cleanOrig = File(fileName).name
        val sourceFile = listOfNotNull(
            cleanProxy?.let { File(mediaDir, it) }?.takeIf { it.exists() && it.isFile && it.length() > 1024L },
            File(mediaDir, cleanOrig).takeIf { it.exists() && it.isFile && it.length() > 0L }
        ).firstOrNull() ?: return JSONObject().put("ok", false).put("error", "file_not_found")

        val count = maxFrames.coerceIn(3, 8)
        val retriever = MediaMetadataRetriever()
        val tiles = JSONArray()
        try {
            retriever.setDataSource(sourceFile.absolutePath)
            val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L
            val durUs = (durationMs.coerceAtLeast(200L) * 1000L)
            for (i in 0 until count) {
                val baseTimeUs = ((durUs * (i + 0.5)) / count).toLong().coerceIn(0L, (durUs - 50_000L).coerceAtLeast(0L))
                var bmp = try {
                    retriever.getFrameAtTime(baseTimeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                } catch (_: Exception) {
                    null
                }
                if (i == 0 && (bmp == null || isBitmapMostlyBlack(bmp))) {
                    val altUs = minOf(750_000L, (durUs * 0.14).toLong()).coerceAtLeast(180_000L)
                    val altBmp = try {
                        retriever.getFrameAtTime(altUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    } catch (_: Exception) {
                        null
                    }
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
        }
        return JSONObject()
            .put("ok", tiles.length() > 0)
            .put("tiles", tiles)
    }

    private fun saveScaledThumbnail(src: Bitmap, outFile: File) {
        if (src.width <= 0 || src.height <= 0) return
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

    fun deleteMediaFile(fileName: String) {
        val safeName = File(fileName).name
        File(mediaDir, safeName).delete()
        val id = safeName.substringBeforeLast('.')
        File(mediaDir, "thumb_${id}.jpg").delete()
        File(mediaDir, "proxy_${id}.mp4").delete()
        File(mediaDir, "proxy_${id}.mp4.tmp").delete()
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
                    }
                }
                mediaBytes += f.length()
            }
        }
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
            put("mediaCount", mediaCount)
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

        val (cacheDel, cacheBytes) = deleteDirContents(context.cacheDir, setOf("WebView"))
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

        if (path.startsWith("media/")) {
            val fileName = path.removePrefix("media/").substringBefore('?')
            val file = File(mediaDir, File(fileName).name)
            if (file.exists() && file.isFile) {
                return serveFileWithRange(file, request.requestHeaders, "public, max-age=3600")
            }
            return notFoundResponse()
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
            val bounded = BoundedInputStream(fis, length)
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
        return WebResourceResponse(mime, null, 200, "OK", headers, BufferedInputStream(FileInputStream(file), 32 * 1024))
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
            else -> "application/octet-stream"
        }
    }

    private class BoundedInputStream(
        private val inner: InputStream,
        private var remaining: Long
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
            inner.close()
        }
    }
}
