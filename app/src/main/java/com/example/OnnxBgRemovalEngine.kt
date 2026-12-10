package com.example

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.FloatBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * On-Device ONNX Runtime Mobile background matting engine supporting open-source models:
 * - rvm_mobilenetv3 : Robust Video Matting (temporal recurrent states r1i..r4i -> r1o..r4o)
 * - u2netp          : U-2-Netp lightweight general-object saliency model (320x320)
 * - isnet_general   : IS-Net general-use high-precision matting model (1024x1024)
 *
 * Weights (.onnx data files) are stored inside [context.filesDir]/ai_models and downloaded
 * on demand from official open-source releases. Never downloads executable code (.so/.dex/.jar).
 */
class OnnxBgRemovalEngine(private val context: Context) {

    data class ModelSpec(
        val id: String,
        val fileName: String,
        val title: String,
        val subtitle: String,
        val approxMb: Double,
        val downloadUrl: String,
        val recommendedFor: String
    )

    private data class RvmState(
        val tensors: Array<FloatArray>,
        val shapes: Array<LongArray>,
        var lastTimeMs: Long
    )

    companion object {
        const val MODEL_RVM = "rvm_mobilenetv3"
        const val MODEL_U2NETP = "u2netp"
        const val MODEL_ISNET = "isnet_general"

        val CATALOG = listOf(
            ModelSpec(
                id = MODEL_RVM,
                fileName = "rvm_mobilenetv3_fp32.onnx",
                title = "RVM Video",
                subtitle = "Temporal anti-flicker video manusia (~14 MB)",
                approxMb = 14.3,
                downloadUrl = "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx",
                recommendedFor = "video"
            ),
            ModelSpec(
                id = MODEL_U2NETP,
                fileName = "u2netp.onnx",
                title = "U-2-Netp Lite",
                subtitle = "Cepat untuk foto, produk & objek (~4.7 MB)",
                approxMb = 4.7,
                downloadUrl = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
                recommendedFor = "image"
            ),
            ModelSpec(
                id = MODEL_ISNET,
                fileName = "isnet-general-use.onnx",
                title = "IS-Net HD",
                subtitle = "Presisi tinggi rambut, bulu & objek (~176 MB)",
                approxMb = 176.0,
                downloadUrl = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
                recommendedFor = "hd"
            )
        )

        fun findSpec(modelId: String): ModelSpec? = CATALOG.firstOrNull { it.id == modelId }
    }

    private val modelsDir = File(context.filesDir, "ai_models").apply { mkdirs() }
    private val ortEnv: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
    private val sessions = ConcurrentHashMap<String, OrtSession>()
    private val sessionLocks = ConcurrentHashMap<String, Any>()
    private val rvmStates = ConcurrentHashMap<String, RvmState>()
    private val downloadExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "MF-OnnxModelDownload").apply { isDaemon = true }
    }
    private val activeDownloads = ConcurrentHashMap<String, AtomicBoolean>()

    fun modelFile(modelId: String): File? {
        val spec = findSpec(modelId) ?: return null
        return File(modelsDir, spec.fileName)
    }

    fun isModelDownloaded(modelId: String): Boolean {
        val f = modelFile(modelId) ?: return false
        return f.exists() && f.isFile && f.length() > 128_000L
    }

    fun getStatusJson(): JSONArray {
        val arr = JSONArray()
        for (spec in CATALOG) {
            val file = File(modelsDir, spec.fileName)
            val downloaded = file.exists() && file.isFile && file.length() > 128_000L
            val downloading = activeDownloads[spec.id]?.get() == true
            arr.put(
                JSONObject()
                    .put("id", spec.id)
                    .put("title", spec.title)
                    .put("subtitle", spec.subtitle)
                    .put("approxMb", spec.approxMb)
                    .put("recommendedFor", spec.recommendedFor)
                    .put("downloaded", downloaded)
                    .put("downloading", downloading)
                    .put("sizeBytes", if (downloaded) file.length() else 0L)
            )
        }
        return arr
    }

    fun deleteModel(modelId: String): Boolean {
        activeDownloads[modelId]?.set(false)
        closeSession(modelId)
        val file = modelFile(modelId) ?: return false
        val part = File(modelsDir, "${file.name}.part")
        if (part.exists()) try { part.delete() } catch (_: Exception) {}
        return !file.exists() || file.delete()
    }

    fun clearRecurrentStates(mediaId: String? = null) {
        if (mediaId.isNullOrBlank()) {
            rvmStates.clear()
        } else {
            rvmStates.remove(mediaId)
        }
    }

    private fun closeSession(modelId: String) {
        val lock = sessionLocks.getOrPut(modelId) { Any() }
        synchronized(lock) {
            sessions.remove(modelId)?.let { s ->
                try { s.close() } catch (_: Exception) {}
            }
        }
    }

    private fun getOrCreateSession(modelId: String): OrtSession? {
        sessions[modelId]?.let { return it }
        val file = modelFile(modelId) ?: return null
        if (!file.exists() || file.length() < 128_000L) return null
        val lock = sessionLocks.getOrPut(modelId) { Any() }
        synchronized(lock) {
            sessions[modelId]?.let { return it }
            return try {
                val opts = OrtSession.SessionOptions().apply {
                    val threads = min(4, max(2, Runtime.getRuntime().availableProcessors() / 2))
                    setIntraOpNumThreads(threads)
                    setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                }
                val s = ortEnv.createSession(file.absolutePath, opts)
                sessions[modelId] = s
                s
            } catch (t: Throwable) {
                try {
                    NativeRuntimeLogStore.log(
                        "ai",
                        "error",
                        "Gagal memuat sesi ONNX $modelId: ${t.message}",
                        "OnnxBgRemovalEngine"
                    )
                } catch (_: Throwable) {}
                null
            }
        }
    }

    fun downloadModelAsync(
        modelId: String,
        onProgress: (JSONObject) -> Unit
    ) {
        val spec = findSpec(modelId) ?: run {
            onProgress(
                JSONObject()
                    .put("modelId", modelId)
                    .put("status", "error")
                    .put("message", "Model AI tidak dikenal: $modelId")
            )
            return
        }
        if (isModelDownloaded(modelId)) {
            onProgress(
                JSONObject()
                    .put("modelId", modelId)
                    .put("status", "ready")
                    .put("progress", 1.0)
                    .put("downloaded", true)
            )
            return
        }
        val flag = activeDownloads.getOrPut(modelId) { AtomicBoolean(false) }
        if (!flag.compareAndSet(false, true)) return

        downloadExecutor.execute {
            val destFile = File(modelsDir, spec.fileName)
            val partFile = File(modelsDir, "${spec.fileName}.part")
            var conn: HttpURLConnection? = null
            try {
                onProgress(
                    JSONObject()
                        .put("modelId", modelId)
                        .put("status", "downloading")
                        .put("progress", 0.02)
                )

                conn = openWithRedirects(spec.downloadUrl)
                val status = conn.responseCode
                if (status !in 200..299) {
                    throw IllegalStateException("HTTP $status saat mengunduh ${spec.title}")
                }

                val totalBytes = conn.contentLengthLong.takeIf { it > 0L }
                    ?: (spec.approxMb * 1024.0 * 1024.0).toLong()
                var downloaded = 0L
                var lastEmitMs = 0L

                conn.inputStream.use { input ->
                    FileOutputStream(partFile).use { output ->
                        val buf = ByteArray(32 * 1024)
                        while (true) {
                            if (!flag.get()) throw InterruptedException("Unduhan dibatalkan")
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            downloaded += read
                            val now = System.currentTimeMillis()
                            if (now - lastEmitMs >= 160L) {
                                lastEmitMs = now
                                val frac = (downloaded.toDouble() / max(1L, totalBytes).toDouble())
                                    .coerceIn(0.02, 0.96)
                                onProgress(
                                    JSONObject()
                                        .put("modelId", modelId)
                                        .put("status", "downloading")
                                        .put("progress", frac)
                                        .put("bytes", downloaded)
                                        .put("totalBytes", totalBytes)
                                )
                            }
                        }
                        output.fd.sync()
                    }
                }

                if (partFile.length() < 128_000L) {
                    throw IllegalStateException("Berkas model tidak lengkap (${partFile.length()} byte)")
                }

                if (destFile.exists()) destFile.delete()
                if (!partFile.renameTo(destFile)) {
                    partFile.copyTo(destFile, overwrite = true)
                    partFile.delete()
                }

                onProgress(
                    JSONObject()
                        .put("modelId", modelId)
                        .put("status", "verifying")
                        .put("progress", 0.98)
                )

                val verified = getOrCreateSession(modelId) != null
                if (!verified) {
                    try { destFile.delete() } catch (_: Exception) {}
                    throw IllegalStateException("Model ONNX gagal diverifikasi oleh ONNX Runtime")
                }

                onProgress(
                    JSONObject()
                        .put("modelId", modelId)
                        .put("status", "ready")
                        .put("progress", 1.0)
                        .put("downloaded", true)
                        .put("bytes", destFile.length())
                )
            } catch (t: Throwable) {
                try { if (partFile.exists()) partFile.delete() } catch (_: Exception) {}
                onProgress(
                    JSONObject()
                        .put("modelId", modelId)
                        .put("status", "error")
                        .put("progress", 0.0)
                        .put("message", t.message ?: "Gagal mengunduh model")
                )
            } finally {
                flag.set(false)
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }
    }

    private fun openWithRedirects(initialUrl: String): HttpURLConnection {
        var currentUrl = initialUrl
        repeat(8) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 15_000
                readTimeout = 30_000
                requestMethod = "GET"
                setRequestProperty("User-Agent", "LukrisStudio-Android/1.0")
            }
            val code = conn.responseCode
            if (code in listOf(301, 302, 303, 307, 308)) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc.isNullOrBlank()) {
                    throw IllegalStateException("Redirect tanpa header Location ($code)")
                }
                currentUrl = URL(URL(currentUrl), loc).toString()
            } else {
                return conn
            }
        }
        throw IllegalStateException("Terlalu banyak redirect saat mengunduh model")
    }

    /**
     * Runs segmentation/matting on [srcBmp] using the specified downloaded ONNX model.
     * Returns an ARGB_8888 alpha mask bitmap, or null if model unavailable / inference fails.
     */
    fun segmentBitmap(
        modelId: String,
        mediaId: String,
        timeMs: Long,
        isImage: Boolean,
        srcBmp: Bitmap
    ): Bitmap? {
        if (srcBmp.isRecycled || srcBmp.width < 8 || srcBmp.height < 8) return null
        val session = getOrCreateSession(modelId) ?: return null
        val lock = sessionLocks.getOrPut(modelId) { Any() }
        synchronized(lock) {
            return when (modelId) {
                MODEL_RVM -> runRvmInference(session, mediaId, timeMs, isImage, srcBmp)
                MODEL_U2NETP -> runSalientMattingInference(
                    session = session,
                    srcBmp = srcBmp,
                    defaultSize = 320,
                    mean = floatArrayOf(0.485f, 0.456f, 0.406f),
                    std = floatArrayOf(0.229f, 0.224f, 0.225f)
                )
                MODEL_ISNET -> runSalientMattingInference(
                    session = session,
                    srcBmp = srcBmp,
                    defaultSize = 1024,
                    mean = floatArrayOf(0.5f, 0.5f, 0.5f),
                    std = floatArrayOf(1.0f, 1.0f, 1.0f)
                )
                else -> null
            }
        }
    }

    private fun runRvmInference(
        session: OrtSession,
        mediaId: String,
        timeMs: Long,
        isImage: Boolean,
        srcBmp: Bitmap
    ): Bitmap? {
        // Align dimensions to multiples of 16, max side 512 for crisp fast mobile matting
        val maxSide = 512
        val scale = min(maxSide.toFloat() / max(1, srcBmp.width), maxSide.toFloat() / max(1, srcBmp.height))
            .coerceAtMost(1f)
        val w = max(64, (((srcBmp.width * scale) / 16f).roundToInt() * 16))
        val h = max(64, (((srcBmp.height * scale) / 16f).roundToInt() * 16))
        val workBmp = if (w == srcBmp.width && h == srcBmp.height) srcBmp else Bitmap.createScaledBitmap(srcBmp, w, h, true)

        val stateKey = if (isImage) "img:$mediaId" else "vid:$mediaId"
        val prevState = if (isImage) null else rvmStates[stateKey]?.let { st ->
            // Reset temporal hidden states when scrubbing backward or jumping > 250ms
            if (timeMs < st.lastTimeMs || (timeMs - st.lastTimeMs) > 250L) null else st
        }

        val srcTensorBuf = bitmapToNchwFloatBuffer(
            workBmp,
            mean = floatArrayOf(0f, 0f, 0f),
            std = floatArrayOf(1f, 1f, 1f)
        )
        val srcShape = longArrayOf(1L, 3L, h.toLong(), w.toLong())
        val dsRatio = if (max(w, h) > 384) 0.5f else 1.0f

        var srcTensor: OnnxTensor? = null
        var dsTensor: OnnxTensor? = null
        val recTensors = arrayOfNulls<OnnxTensor>(4)
        var result: OrtSession.Result? = null

        return try {
            srcTensor = OnnxTensor.createTensor(ortEnv, srcTensorBuf, srcShape)
            dsTensor = OnnxTensor.createTensor(ortEnv, FloatBuffer.wrap(floatArrayOf(dsRatio)), longArrayOf(1L))
            val recNames = arrayOf("r1i", "r2i", "r3i", "r4i")
            val inputs = HashMap<String, OnnxTensor>(6)
            inputs["src"] = srcTensor
            inputs["downsample_ratio"] = dsTensor
            for (i in 0 until 4) {
                val arr = prevState?.tensors?.get(i) ?: floatArrayOf(0f)
                val shp = prevState?.shapes?.get(i) ?: longArrayOf(1L, 1L, 1L, 1L)
                val t = OnnxTensor.createTensor(ortEnv, FloatBuffer.wrap(arr), shp)
                recTensors[i] = t
                inputs[recNames[i]] = t
            }

            result = session.run(inputs)
            val phaOpt = result.get("pha")
            val phaTensor = if (phaOpt.isPresent) phaOpt.get() as? OnnxTensor else (result[1] as? OnnxTensor)
            val outMask = phaTensor?.let { tensorToAlphaBitmap(it, applyAutoSigmoid = false) }

            if (!isImage && outMask != null) {
                val outNames = arrayOf("r1o", "r2o", "r3o", "r4o")
                val nextTensors = Array(4) { FloatArray(1) }
                val nextShapes = Array(4) { longArrayOf(1L, 1L, 1L, 1L) }
                var statesValid = true
                for (i in 0 until 4) {
                    val opt = result.get(outNames[i])
                    val ot = if (opt.isPresent) opt.get() as? OnnxTensor else null
                    if (ot == null) {
                        statesValid = false
                        break
                    }
                    val fb = ot.floatBuffer.duplicate()
                    fb.rewind()
                    val copy = FloatArray(fb.remaining())
                    fb.get(copy)
                    nextTensors[i] = copy
                    nextShapes[i] = ot.info.shape
                }
                if (statesValid) {
                    rvmStates[stateKey] = RvmState(nextTensors, nextShapes, timeMs)
                }
            }
            outMask
        } catch (t: Throwable) {
            rvmStates.remove(stateKey)
            try {
                NativeRuntimeLogStore.log("ai", "warn", "RVM inference fallback: ${t.message}", "OnnxBgRemovalEngine")
            } catch (_: Throwable) {}
            null
        } finally {
            try { result?.close() } catch (_: Exception) {}
            try { srcTensor?.close() } catch (_: Exception) {}
            try { dsTensor?.close() } catch (_: Exception) {}
            for (rt in recTensors) {
                try { rt?.close() } catch (_: Exception) {}
            }
            if (workBmp !== srcBmp && !workBmp.isRecycled) {
                try { workBmp.recycle() } catch (_: Exception) {}
            }
        }
    }

    private fun runSalientMattingInference(
        session: OrtSession,
        srcBmp: Bitmap,
        defaultSize: Int,
        mean: FloatArray,
        std: FloatArray
    ): Bitmap? {
        val inputName = session.inputNames.firstOrNull() ?: return null
        val nodeInfo = session.inputInfo[inputName]?.info as? TensorInfo
        val shape = nodeInfo?.shape
        val targetH = shape?.getOrNull(2)?.takeIf { it > 16L }?.toInt() ?: defaultSize
        val targetW = shape?.getOrNull(3)?.takeIf { it > 16L }?.toInt() ?: defaultSize

        val workBmp = if (srcBmp.width == targetW && srcBmp.height == targetH) {
            srcBmp
        } else {
            Bitmap.createScaledBitmap(srcBmp, targetW, targetH, true)
        }

        val inputBuf = bitmapToNchwFloatBuffer(workBmp, mean, std)
        val inputShape = longArrayOf(1L, 3L, targetH.toLong(), targetW.toLong())
        var inputTensor: OnnxTensor? = null
        var result: OrtSession.Result? = null

        return try {
            inputTensor = OnnxTensor.createTensor(ortEnv, inputBuf, inputShape)
            result = session.run(mapOf(inputName to inputTensor))
            val outTensor = (result.get(0) as? OnnxTensor) ?: return null
            val rawMask = tensorToAlphaBitmap(outTensor, applyAutoSigmoid = true) ?: return null
            // Restore original source aspect ratio so GLES aspect scaling matches layer cleanly
            if (rawMask.width != srcBmp.width || rawMask.height != srcBmp.height) {
                val aspectW = min(512, max(64, srcBmp.width))
                val aspectH = max(64, ((aspectW.toFloat() / max(1, srcBmp.width)) * srcBmp.height).roundToInt())
                val resized = Bitmap.createScaledBitmap(rawMask, aspectW, aspectH, true)
                if (resized !== rawMask && !rawMask.isRecycled) rawMask.recycle()
                resized
            } else {
                rawMask
            }
        } catch (t: Throwable) {
            try {
                NativeRuntimeLogStore.log("ai", "warn", "ONNX matting error: ${t.message}", "OnnxBgRemovalEngine")
            } catch (_: Throwable) {}
            null
        } finally {
            try { result?.close() } catch (_: Exception) {}
            try { inputTensor?.close() } catch (_: Exception) {}
            if (workBmp !== srcBmp && !workBmp.isRecycled) {
                try { workBmp.recycle() } catch (_: Exception) {}
            }
        }
    }

    private fun bitmapToNchwFloatBuffer(
        bmp: Bitmap,
        mean: FloatArray,
        std: FloatArray
    ): FloatBuffer {
        val w = bmp.width
        val h = bmp.height
        val plane = w * h
        val pixels = IntArray(plane)
        bmp.getPixels(pixels, 0, w, 0, 0, w, h)
        val out = FloatArray(3 * plane)
        val m0 = mean[0]
        val m1 = mean[1]
        val m2 = mean[2]
        val s0 = std[0]
        val s1 = std[1]
        val s2 = std[2]

        for (i in 0 until plane) {
            val c = pixels[i]
            val r = ((c shr 16) and 0xFF) / 255.0f
            val g = ((c shr 8) and 0xFF) / 255.0f
            val b = (c and 0xFF) / 255.0f
            out[i] = (r - m0) / s0
            out[plane + i] = (g - m1) / s1
            out[plane * 2 + i] = (b - m2) / s2
        }
        return FloatBuffer.wrap(out)
    }

    private fun tensorToAlphaBitmap(tensor: OnnxTensor, applyAutoSigmoid: Boolean): Bitmap? {
        val shape = tensor.info.shape
        if (shape.size < 2) return null
        val h = shape[shape.size - 2].toInt().coerceAtLeast(1)
        val w = shape[shape.size - 1].toInt().coerceAtLeast(1)
        val total = w * h
        val fb = tensor.floatBuffer.duplicate()
        fb.rewind()
        if (fb.remaining() < total) return null

        val vals = FloatArray(total)
        fb.get(vals, 0, total)

        var minV = Float.POSITIVE_INFINITY
        var maxV = Float.NEGATIVE_INFINITY
        for (i in 0 until total step max(1, total / 512)) {
            val v = vals[i]
            if (v < minV) minV = v
            if (v > maxV) maxV = v
        }
        val needsSigmoid = applyAutoSigmoid && (minV < -0.02f || maxV > 1.02f)

        var pMin = Float.POSITIVE_INFINITY
        var pMax = Float.NEGATIVE_INFINITY
        if (!needsSigmoid) {
            for (v in vals) {
                if (v < pMin) pMin = v
                if (v > pMax) pMax = v
            }
        }
        val normalizeRange = !needsSigmoid && pMax > pMin + 0.05f && (pMax < 0.85f || pMin > 0.1f)
        val span = max(1e-5f, pMax - pMin)

        val pixels = IntArray(total)
        for (i in 0 until total) {
            val raw = vals[i]
            val prob = when {
                needsSigmoid -> {
                    val clamped = raw.coerceIn(-20f, 20f)
                    1f / (1f + exp(-clamped))
                }
                normalizeRange -> ((raw - pMin) / span).coerceIn(0f, 1f)
                else -> raw.coerceIn(0f, 1f)
            }
            val a = (prob * 255f).roundToInt().coerceIn(0, 255)
            pixels[i] = Color.argb(a, a, a, a)
        }
        return Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
    }

    fun release() {
        rvmStates.clear()
        for (key in sessions.keys().toList()) {
            closeSession(key)
        }
        try { downloadExecutor.shutdownNow() } catch (_: Exception) {}
    }
}
