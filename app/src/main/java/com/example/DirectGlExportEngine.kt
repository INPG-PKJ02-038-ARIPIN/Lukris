package com.example

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.ExifInterface
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLUtils
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Base64
import android.view.Surface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Direct OpenGL ES 2.0 Surface Export Compositor rendering timeline scenes straight
 * into MediaCodec's Hardware Encoder InputSurface without WebView PNG/JPEG roundtrips.
 */
class DirectGlExportEngine(
    private val mediaDir: File,
    private val aiProcessor: NativeAiProcessor?,
    private val encoderSurface: Surface,
    private val width: Int,
    private val height: Int
) {
    private data class VfxPass(val shaderId: Float, val intensity: Float, val timeSec: Float)
    private data class SubPass(
        val mvp: FloatArray,
        val alpha: Float,
        val timeMs: Long,
        val timeSec: Float,
        val hasTint: Boolean = false,
        val tintR: Float = 1f,
        val tintG: Float = 1f,
        val tintB: Float = 1f,
        val tintA: Float = 0f,
        val uvRectX: Float = 0f,
        val uvRectY: Float = 0f,
        val uvRectW: Float = 1f,
        val uvRectH: Float = 1f
    )

    private data class LayerSpec(
        val id: String,
        val type: String,
        val mediaId: String,
        val fileName: String,
        val texKey: String,
        val timeMs: Long,
        val mvp: FloatArray,
        val alpha: Float,
        val brightness: Float,
        val contrast: Float,
        val saturation: Float,
        val temperature: Float,
        val tint: Float,
        val exposure: Float,
        val highlights: Float,
        val shadows: Float,
        val fade: Float,
        val sharpen: Float,
        val superResolution: Float,
        val blur: Float,
        val vignette: Float,
        val grain: Float,
        val texelX: Float,
        val texelY: Float,
        val chromaOn: Float,
        val chromaR: Float,
        val chromaG: Float,
        val chromaB: Float,
        val chromaSim: Float,
        val chromaInt: Float,
        val chromaSmooth: Float,
        val chromaSpill: Float,
        val outlineW: Float,
        val outlineR: Float,
        val outlineG: Float,
        val outlineB: Float,
        val maskType: Float,
        val maskOffsetX: Float,
        val maskOffsetY: Float,
        val maskScaleX: Float,
        val maskScaleY: Float,
        val maskRot: Float,
        val maskFeather: Float,
        val maskInvert: Float,
        val cropL: Float,
        val cropT: Float,
        val cropR: Float,
        val cropB: Float,
        val stabDx: Float,
        val stabDy: Float,
        val stabRot: Float,
        val stabScale: Float,
        val stabShearX: Float,
        val stabMesh: FloatArray?,
        val wipeType: Float,
        val wipeProgress: Float,
        val timeSec: Float,
        val blendMode: String,
        val vfxList: List<VfxPass>,
        val hslFlat: FloatArray?,
        val tintOn: Boolean,
        val tintR: Float,
        val tintG: Float,
        val tintB: Float,
        val tintA: Float,
        val subPasses: List<SubPass>?,
        val lutKey: String,
        val lutIntensity: Float,
        val aiSegOn: Boolean,
        val aiSegFeather: Float,
        val aiSegInvert: Boolean,
        val aiSegThreshold: Float = 0.48f,
        val aiSegModel: String = "auto",
        val particles: List<SubPass>? = null
    )

    private class DirectUniforms(prog: Int) {
        val aPos = GLES20.glGetAttribLocation(prog, "aPos")
        val aUv = GLES20.glGetAttribLocation(prog, "aUv")
        val uMvp = GLES20.glGetUniformLocation(prog, "uMvp")
        val uUvRect = GLES20.glGetUniformLocation(prog, "uUvRect")
        val uTexMatrix = GLES20.glGetUniformLocation(prog, "uTexMatrix")
        val uTex = GLES20.glGetUniformLocation(prog, "uTex")
        val uLutTex = GLES20.glGetUniformLocation(prog, "uLutTex")
        val uLutOn = GLES20.glGetUniformLocation(prog, "uLutOn")
        val uLutSize = GLES20.glGetUniformLocation(prog, "uLutSize")
        val uLutIntensity = GLES20.glGetUniformLocation(prog, "uLutIntensity")
        val uAiMaskTex = GLES20.glGetUniformLocation(prog, "uAiMaskTex")
        val uAiMaskOn = GLES20.glGetUniformLocation(prog, "uAiMaskOn")
        val uAiMaskFeather = GLES20.glGetUniformLocation(prog, "uAiMaskFeather")
        val uAiMaskThreshold = GLES20.glGetUniformLocation(prog, "uAiMaskThreshold")
        val uAiMaskInvert = GLES20.glGetUniformLocation(prog, "uAiMaskInvert")
        val uAlpha = GLES20.glGetUniformLocation(prog, "uAlpha")
        val uPremul = GLES20.glGetUniformLocation(prog, "uPremul")
        val uColorAdjOn = GLES20.glGetUniformLocation(prog, "uColorAdjOn")
        val uBright = GLES20.glGetUniformLocation(prog, "uBright")
        val uContrast = GLES20.glGetUniformLocation(prog, "uContrast")
        val uSat = GLES20.glGetUniformLocation(prog, "uSat")
        val uTemp = GLES20.glGetUniformLocation(prog, "uTemp")
        val uTint = GLES20.glGetUniformLocation(prog, "uTint")
        val uExposure = GLES20.glGetUniformLocation(prog, "uExposure")
        val uHighlights = GLES20.glGetUniformLocation(prog, "uHighlights")
        val uShadows = GLES20.glGetUniformLocation(prog, "uShadows")
        val uFade = GLES20.glGetUniformLocation(prog, "uFade")
        val uSharpen = GLES20.glGetUniformLocation(prog, "uSharpen")
        val uSuperRes = GLES20.glGetUniformLocation(prog, "uSuperRes")
        val uBlur = GLES20.glGetUniformLocation(prog, "uBlur")
        val uVignette = GLES20.glGetUniformLocation(prog, "uVignette")
        val uGrain = GLES20.glGetUniformLocation(prog, "uGrain")
        val uTexel = GLES20.glGetUniformLocation(prog, "uTexel")
        val uChromaOn = GLES20.glGetUniformLocation(prog, "uChromaOn")
        val uChromaKey = GLES20.glGetUniformLocation(prog, "uChromaKey")
        val uChromaSim = GLES20.glGetUniformLocation(prog, "uChromaSim")
        val uChromaInt = GLES20.glGetUniformLocation(prog, "uChromaInt")
        val uChromaSmooth = GLES20.glGetUniformLocation(prog, "uChromaSmooth")
        val uChromaSpill = GLES20.glGetUniformLocation(prog, "uChromaSpill")
        val uOutlineW = GLES20.glGetUniformLocation(prog, "uOutlineW")
        val uOutlineCol = GLES20.glGetUniformLocation(prog, "uOutlineCol")
        val uMaskType = GLES20.glGetUniformLocation(prog, "uMaskType")
        val uMaskRect = GLES20.glGetUniformLocation(prog, "uMaskRect")
        val uMaskRot = GLES20.glGetUniformLocation(prog, "uMaskRot")
        val uMaskFeather = GLES20.glGetUniformLocation(prog, "uMaskFeather")
        val uMaskInvert = GLES20.glGetUniformLocation(prog, "uMaskInvert")
        val uCropRect = GLES20.glGetUniformLocation(prog, "uCropRect")
        val uStab = GLES20.glGetUniformLocation(prog, "uStab")
        val uStabWarp = GLES20.glGetUniformLocation(prog, "uStabWarp")
        val uStabMeshOn = GLES20.glGetUniformLocation(prog, "uStabMeshOn")
        val uStabMesh = GLES20.glGetUniformLocation(prog, "uStabMesh[0]")
        val uVfx = GLES20.glGetUniformLocation(prog, "uVfx")
        val uWipe = GLES20.glGetUniformLocation(prog, "uWipe")
        val uHslOn = GLES20.glGetUniformLocation(prog, "uHslOn")
        val uHsl = GLES20.glGetUniformLocation(prog, "uHsl[0]")
        val uColorTint = GLES20.glGetUniformLocation(prog, "uColorTint")
        val uBgGradOn = GLES20.glGetUniformLocation(prog, "uBgGradOn")
        val uBgGrad0 = GLES20.glGetUniformLocation(prog, "uBgGrad0")
        val uBgGrad1 = GLES20.glGetUniformLocation(prog, "uBgGrad1")
    }

    private inner class DirectVideoDecoder(
        private val mediaId: String,
        private val fileName: String
    ) {
        val texId: Int
        val surfaceTexture: SurfaceTexture
        val surface: Surface
        val texMatrix = FloatArray(16).apply { android.opengl.Matrix.setIdentityM(this, 0) }
        private val frameLock = Object()
        private var frameAvailable = false
        private val extractor = MediaExtractor()
        private var mediaHandle: MediaStorageHelper.ResolvedMediaHandle? = null
        private var codec: MediaCodec? = null
        private val reusableBufferInfo = MediaCodec.BufferInfo()
        private var curPtsUs = -1L
        private var inputEos = false
        private var outputEos = false
        var hasDecodedFrame = false
            private set

        init {
            val ids = IntArray(1)
            GLES20.glGenTextures(1, ids, 0)
            texId = ids[0]
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texId)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)

            surfaceTexture = SurfaceTexture(texId)
            surfaceTexture.setOnFrameAvailableListener({
                synchronized(frameLock) {
                    frameAvailable = true
                    frameLock.notifyAll()
                }
            }, callbackHandler)
            surface = Surface(surfaceTexture)
            openDecoder()
        }

        private fun openDecoder() {
            val handle = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId) ?: return
            mediaHandle = handle
            handle.setDataSource(extractor)
            var vTrack = -1
            var vFmt: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("video/")) {
                    vTrack = i
                    vFmt = fmt
                    break
                }
            }
            if (vTrack < 0 || vFmt == null) return
            extractor.selectTrack(vTrack)
            val mime = vFmt.getString(MediaFormat.KEY_MIME) ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    vFmt.setInteger(MediaFormat.KEY_PRIORITY, 0)
                    vFmt.setInteger(MediaFormat.KEY_OPERATING_RATE, Short.MAX_VALUE.toInt())
                } catch (_: Exception) {}
            }
            val c = MediaCodec.createDecoderByType(mime)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                try {
                    val caps = c.codecInfo.getCapabilitiesForType(mime)
                    if (caps?.isFeatureSupported(MediaCodecInfo.CodecCapabilities.FEATURE_LowLatency) == true) {
                        vFmt.setInteger(MediaFormat.KEY_LOW_LATENCY, 1)
                    }
                } catch (_: Exception) {}
            }
            try {
                c.configure(vFmt, surface, null, 0)
            } catch (_: Exception) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    try { vFmt.removeKey(MediaFormat.KEY_OPERATING_RATE) } catch (_: Exception) {}
                }
                c.configure(vFmt, surface, null, 0)
            }
            c.start()
            codec = c
        }

        fun stepToTimeMs(timeMs: Long): Boolean {
            val c = codec ?: return false
            val targetUs = max(0L, timeMs) * 1000L
            if (hasDecodedFrame && abs(curPtsUs - targetUs) <= 15_000L) {
                return true
            }
            if (curPtsUs < 0L || targetUs < curPtsUs - 20_000L || targetUs > curPtsUs + 750_000L) {
                try {
                    c.flush()
                    extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                    inputEos = false
                    outputEos = false
                    curPtsUs = -1L
                } catch (_: Exception) {}
            }

            if (outputEos && targetUs >= curPtsUs - 20_000L && hasDecodedFrame) {
                return true
            }

            val info = reusableBufferInfo
            var loops = 0
            while (!outputEos && loops++ < 420) {
                if (!inputEos) {
                    var queued = 0
                    while (!inputEos && queued < 4) {
                        val inIdx = c.dequeueInputBuffer(if (queued == 0) 1_500L else 0L)
                        if (inIdx < 0) break
                        val inBuf = c.getInputBuffer(inIdx)
                        val sz = if (inBuf != null) extractor.readSampleData(inBuf, 0) else -1
                        if (sz < 0) {
                            c.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputEos = true
                        } else {
                            c.queueInputBuffer(inIdx, 0, sz, extractor.sampleTime, 0)
                            extractor.advance()
                            queued++
                        }
                    }
                }

                val outIdx = c.dequeueOutputBuffer(info, 2_000L)
                if (outIdx >= 0) {
                    val isEos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                    val pts = info.presentationTimeUs
                    val shouldRender = (pts >= targetUs - 16_000L || isEos) && info.size > 0
                    if (shouldRender) {
                        synchronized(frameLock) { frameAvailable = false }
                        c.releaseOutputBuffer(outIdx, true)
                        curPtsUs = pts
                        val waitStart = System.currentTimeMillis()
                        synchronized(frameLock) {
                            while (!frameAvailable && (System.currentTimeMillis() - waitStart) < 180L) {
                                try { frameLock.wait(80L) } catch (_: Exception) {}
                            }
                        }
                        try {
                            surfaceTexture.updateTexImage()
                            surfaceTexture.getTransformMatrix(texMatrix)
                            hasDecodedFrame = true
                        } catch (_: Exception) {}
                        if (isEos) outputEos = true
                        return hasDecodedFrame
                    } else {
                        c.releaseOutputBuffer(outIdx, false)
                        if (info.size > 0) curPtsUs = pts
                        if (isEos) {
                            outputEos = true
                            return hasDecodedFrame
                        }
                    }
                }
            }
            return hasDecodedFrame
        }

        fun release() {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
            try { mediaHandle?.close() } catch (_: Exception) {}
            mediaHandle = null
            try { surface.release() } catch (_: Exception) {}
            try { surfaceTexture.release() } catch (_: Exception) {}
            if (texId != 0) {
                try { GLES20.glDeleteTextures(1, intArrayOf(texId), 0) } catch (_: Exception) {}
            }
        }
    }

    private data class TexCacheItem(var token: String, var texId: Int)
    private data class LutCacheItem(var size: Int, var texId: Int)

    private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
    private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
    private val callbackThread = HandlerThread("MF-DirectExpCb").apply { start() }
    private val callbackHandler = Handler(callbackThread.looper)

    private var oesProgram = 0
    private var tex2dProgram = 0
    private var oesUniforms: DirectUniforms? = null
    private var tex2dUniforms: DirectUniforms? = null
    private var quadVertexBuf: FloatBuffer? = null
    private var meshVertexBuf: FloatBuffer? = null
    private var meshVertexCount = 0

    private val videoDecoders = HashMap<String, DirectVideoDecoder>()
    private val imageTextures = HashMap<String, Int>()
    private val uploadedTextures = HashMap<String, TexCacheItem>()
    private val pendingTexUploads = HashMap<String, Pair<String, Bitmap>>()
    private val lutTextures = HashMap<String, LutCacheItem>()
    private val pendingLutUploads = HashMap<String, Pair<Int, Bitmap>>()
    private val aiMaskTextures = HashMap<String, Pair<String, Int>>()

    private var fxFboA = 0; private var fxFboB = 0; private var fxTexA = 0; private var fxTexB = 0
    private var fxW = 0; private var fxH = 0
    private var sceneFboA = 0; private var sceneFboB = 0; private var sceneTexA = 0; private var sceneTexB = 0

    private val identityMat = FloatArray(16).apply { android.opengl.Matrix.setIdentityM(this, 0) }
    private val fboFlipYMat = FloatArray(16).apply {
        android.opengl.Matrix.setIdentityM(this, 0)
        android.opengl.Matrix.translateM(this, 0, 0f, 1f, 0f)
        android.opengl.Matrix.scaleM(this, 0, 1f, -1f, 1f)
    }
    private val orthoMvp = FloatArray(16).apply {
        android.opengl.Matrix.setIdentityM(this, 0)
        android.opengl.Matrix.scaleM(this, 0, 2f, 2f, 1f)
    }
    private val zeroHsl = FloatArray(24)
    private val zeroStabMesh = FloatArray(8)
    private val tempIntArr = IntArray(1)

    init {
        initEgl()
        makeCurrent()
        initGl()
    }

    private fun initEgl() {
        val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        check(display !== EGL14.EGL_NO_DISPLAY) { "EGL display error" }
        val ver = IntArray(2)
        check(EGL14.eglInitialize(display, ver, 0, ver, 1)) { "EGL init error" }
        eglDisplay = display

        val attribRec = intArrayOf(
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
            EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            0x3142, 1,
            EGL14.EGL_NONE
        )
        val attribFb = intArrayOf(
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
            EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            EGL14.EGL_NONE
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val num = IntArray(1)
        if (!EGL14.eglChooseConfig(display, attribRec, 0, configs, 0, 1, num, 0) || num[0] <= 0 || configs[0] == null) {
            check(EGL14.eglChooseConfig(display, attribFb, 0, configs, 0, 1, num, 0) && num[0] > 0 && configs[0] != null) {
                "No direct GL export EGLConfig"
            }
        }
        val cfg = configs[0]!!
        eglContext = EGL14.eglCreateContext(display, cfg, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
        check(eglContext !== EGL14.EGL_NO_CONTEXT) { "Direct export EGLContext error" }
        eglSurface = EGL14.eglCreateWindowSurface(display, cfg, encoderSurface, intArrayOf(EGL14.EGL_NONE), 0)
        check(eglSurface !== EGL14.EGL_NO_SURFACE) { "Direct export EGLSurface error" }
    }

    private fun makeCurrent() {
        if (EGL14.eglGetCurrentContext() != eglContext || EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW) != eglSurface) {
            EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)
        }
    }

    private fun initGl() {
        val quadVerts = floatArrayOf(-0.5f, -0.5f, 0f, 1f, 0.5f, -0.5f, 1f, 1f, -0.5f, 0.5f, 0f, 0f, 0.5f, 0.5f, 1f, 0f)
        quadVertexBuf = ByteBuffer.allocateDirect(quadVerts.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().put(quadVerts).apply { position(0) }

        val cols = 12; val rows = 8
        val meshCoords = ArrayList<Float>((rows * (cols + 1) * 2 + rows * 2) * 4)
        for (r in 0 until rows) {
            val y0 = -0.5f + r.toFloat() / rows; val y1 = -0.5f + (r + 1).toFloat() / rows
            val v0 = 1f - r.toFloat() / rows; val v1 = 1f - (r + 1).toFloat() / rows
            if (r > 0) { meshCoords.add(-0.5f); meshCoords.add(y0); meshCoords.add(0f); meshCoords.add(v0) }
            for (c in 0..cols) {
                val x = -0.5f + c.toFloat() / cols; val u = c.toFloat() / cols
                meshCoords.add(x); meshCoords.add(y0); meshCoords.add(u); meshCoords.add(v0)
                meshCoords.add(x); meshCoords.add(y1); meshCoords.add(u); meshCoords.add(v1)
            }
            if (r < rows - 1) { meshCoords.add(0.5f); meshCoords.add(y1); meshCoords.add(1f); meshCoords.add(v1) }
        }
        meshVertexCount = meshCoords.size / 4
        val meshArr = FloatArray(meshCoords.size) { meshCoords[it] }
        meshVertexBuf = ByteBuffer.allocateDirect(meshArr.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().put(meshArr).apply { position(0) }

        oesProgram = buildShaderProgram(true)
        tex2dProgram = buildShaderProgram(false)
        oesUniforms = DirectUniforms(oesProgram)
        tex2dUniforms = DirectUniforms(tex2dProgram)
    }

    fun uploadTexture(texKey: String, token: String, dataUrlOrBase64: String) {
        if (texKey.isBlank() || dataUrlOrBase64.isBlank()) return
        val existing = uploadedTextures[texKey]
        if (existing != null && existing.token == token && existing.texId != 0) return
        val b64 = dataUrlOrBase64.substringAfter("base64,", dataUrlOrBase64)
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return
        synchronized(pendingTexUploads) {
            pendingTexUploads.put(texKey, token to bmp)?.second?.let { if (!it.isRecycled) it.recycle() }
        }
    }

    fun uploadLut(lutKey: String, size: Int, dataUrlOrBase64: String) {
        if (lutKey.isBlank() || dataUrlOrBase64.isBlank()) return
        val b64 = dataUrlOrBase64.substringAfter("base64,", dataUrlOrBase64)
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return
        synchronized(pendingLutUploads) {
            pendingLutUploads.put(lutKey, size.coerceIn(4, 64) to bmp)?.second?.let { if (!it.isRecycled) it.recycle() }
        }
    }

    fun renderSceneAndSwap(sceneJson: String, ptsNs: Long) {
        makeCurrent()
        flushPendingUploads()

        val root = JSONObject(sceneJson)
        val bgMode = root.optString("bgMode", "color")
        val bgColor = try { Color.parseColor(root.optString("bgHex", "#000000")) } catch (_: Exception) { Color.BLACK }
        val grad0 = try { Color.parseColor(root.optString("grad0", "#0F172A")) } catch (_: Exception) { Color.DKGRAY }
        val grad1 = try { Color.parseColor(root.optString("grad1", "#1E1B4B")) } catch (_: Exception) { Color.BLACK }
        val bgBlurLayer = root.optJSONObject("bgLayer")?.let { parseLayer(it) }
        val layersArr = root.optJSONArray("layers") ?: JSONArray()
        val layers = ArrayList<LayerSpec>(layersArr.length())
        for (i in 0 until layersArr.length()) {
            layersArr.optJSONObject(i)?.let { parseLayer(it)?.let { l -> layers.add(l) } }
        }

        var lastAdjIdx = -1
        for (i in layers.indices) if (layers[i].type == "adjustment") lastAdjIdx = i

        var curSceneFbo = 0
        var curSceneIdx = 0
        if (lastAdjIdx >= 0 && ensureSceneFbos()) {
            curSceneFbo = sceneFboA
        }

        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, curSceneFbo)
        GLES20.glViewport(0, 0, width, height)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glClearColor(Color.red(bgColor) / 255f, Color.green(bgColor) / 255f, Color.blue(bgColor) / 255f, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)

        if (bgMode == "gradient" && tex2dUniforms != null) {
            GLES20.glUseProgram(tex2dProgram)
            drawGradient(tex2dUniforms!!, grad0, grad1)
        } else if (bgMode == "blur" && bgBlurLayer != null) {
            drawSingleLayer(bgBlurLayer, curSceneFbo, blendEnabled = false)
        }

        GLES20.glEnable(GLES20.GL_BLEND)
        for (idx in layers.indices) {
            val l = layers[idx]
            if (l.type == "adjustment") {
                if (curSceneFbo == 0) continue
                val srcTex = if (curSceneIdx == 0) sceneTexA else sceneTexB
                val nextFbo = if (idx == lastAdjIdx) 0 else if (curSceneIdx == 0) sceneFboB else sceneFboA
                drawAdjustment(l, srcTex, nextFbo)
                curSceneFbo = nextFbo
                if (nextFbo != 0) curSceneIdx = 1 - curSceneIdx
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, curSceneFbo)
                GLES20.glViewport(0, 0, width, height)
                GLES20.glEnable(GLES20.GL_BLEND)
                continue
            }
            val parts = l.particles
            val subs = l.subPasses
            if (parts != null && parts.isNotEmpty()) {
                drawParticleBatch(l, curSceneFbo, parts)
            } else if (subs != null && subs.size > 1) {
                for (sub in subs) {
                    if (sub.alpha <= 0.002f) continue
                    drawSingleLayer(l, curSceneFbo, blendEnabled = true, overrideMvp = sub.mvp, overrideAlpha = sub.alpha, overrideTimeSec = sub.timeSec)
                }
            } else if (l.alpha > 0.002f) {
                drawSingleLayer(l, curSceneFbo, blendEnabled = true)
            }
        }

        if (curSceneFbo != 0 && tex2dUniforms != null) {
            val finalTex = if (curSceneIdx == 0) sceneTexA else sceneTexB
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
            GLES20.glViewport(0, 0, width, height)
            GLES20.glDisable(GLES20.GL_BLEND)
            GLES20.glUseProgram(tex2dProgram)
            drawNeutral(tex2dUniforms!!, quadVertexBuf!!, GLES20.GL_TEXTURE_2D, finalTex, fboFlipYMat, orthoMvp, 1f / width, 1f / height, null)
        } else {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        }
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        EGLExt.eglPresentationTimeANDROID(eglDisplay, eglSurface, ptsNs)
        EGL14.eglSwapBuffers(eglDisplay, eglSurface)
    }

    private fun flushPendingUploads() {
        val texCopy: List<Pair<String, Pair<String, Bitmap>>>
        synchronized(pendingTexUploads) {
            texCopy = pendingTexUploads.entries.map { it.key to it.value }
            pendingTexUploads.clear()
        }
        for ((key, pair) in texCopy) {
            val (token, bmp) = pair
            val existing = uploadedTextures[key]
            val texId = existing?.texId ?: genLinearTexture2D()
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)
            if (!bmp.isRecycled) bmp.recycle()
            uploadedTextures[key] = TexCacheItem(token, texId)
        }

        val lutCopy: List<Pair<String, Pair<Int, Bitmap>>>
        synchronized(pendingLutUploads) {
            lutCopy = pendingLutUploads.entries.map { it.key to it.value }
            pendingLutUploads.clear()
        }
        for ((key, pair) in lutCopy) {
            val (sz, bmp) = pair
            val existing = lutTextures[key]
            val texId = existing?.texId ?: genLinearTexture2D()
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)
            if (!bmp.isRecycled) bmp.recycle()
            lutTextures[key] = LutCacheItem(sz, texId)
        }
    }

    private fun genLinearTexture2D(): Int {
        GLES20.glGenTextures(1, tempIntArr, 0)
        val id = tempIntArr[0]
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, id)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        return id
    }

    private fun resolveVideoTexture(l: LayerSpec): Triple<Int, FloatArray, Boolean>? {
        val probe = MediaStorageHelper.openResolvedMedia(mediaDir, l.fileName, l.mediaId) ?: return null
        val key = "${l.mediaId}_${probe.key}"
        probe.close()
        val dec = videoDecoders.getOrPut(key) { DirectVideoDecoder(l.mediaId, l.fileName) }
        if (!dec.stepToTimeMs(l.timeMs)) return null
        return Triple(dec.texId, dec.texMatrix, true)
    }

    private fun resolveImageTexture(l: LayerSpec): Int? {
        imageTextures[l.mediaId]?.let { return it }
        val handle = MediaStorageHelper.openResolvedMedia(mediaDir, l.fileName, l.mediaId) ?: return null
        return handle.use { h ->
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            h.decodeBitmap(bounds)
            val maxSide = max(width, height).coerceIn(1080, 3840)
            var sample = 1
            while (bounds.outWidth / sample > maxSide || bounds.outHeight / sample > maxSide) sample *= 2
            val raw = h.decodeBitmap(BitmapFactory.Options().apply { inSampleSize = sample }) ?: return@use null
            val rot = h.readExifRotation()
            val finalBmp = if (rot != 0f) {
                val m = Matrix().apply { postRotate(rot) }
                Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true).also { if (it !== raw) raw.recycle() }
            } else raw
            val texId = genLinearTexture2D()
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, finalBmp, 0)
            if (!finalBmp.isRecycled) finalBmp.recycle()
            imageTextures[l.mediaId] = texId
            texId
        }
    }

    private fun resolveAiMaskTexture(l: LayerSpec): Int? {
        if (!l.aiSegOn) return null
        val ai = aiProcessor ?: return null
        val isImg = l.type == "image"
        if (!isImg && l.type != "video") return null
        val key = ai.cacheKey(l.mediaId, l.timeMs, isImg, l.aiSegModel)
        val existing = aiMaskTextures[l.id]
        if (existing != null && existing.first == key && existing.second != 0) {
            return existing.second
        }
        val maskBmp = ai.getOrComputeMaskSync(key, l.mediaId, l.fileName, l.timeMs, isImg, l.aiSegModel) ?: return existing?.second
        val texId = existing?.second ?: genLinearTexture2D()
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, maskBmp, 0)
        aiMaskTextures[l.id] = key to texId
        return texId
    }

    private fun drawSingleLayer(
        l: LayerSpec,
        targetFbo: Int,
        blendEnabled: Boolean,
        overrideMvp: FloatArray? = null,
        overrideAlpha: Float? = null,
        overrideTimeSec: Float? = null
    ) {
        val vbuf = quadVertexBuf ?: return
        var srcTarget = GLES20.GL_TEXTURE_2D
        var srcTexId = 0
        var srcMat = identityMat
        var srcOes = false

        when (l.type) {
            "video" -> {
                val r = resolveVideoTexture(l) ?: return
                srcTexId = r.first
                srcMat = r.second
                srcOes = r.third
                srcTarget = GLES11Ext.GL_TEXTURE_EXTERNAL_OES
            }
            "image" -> srcTexId = resolveImageTexture(l) ?: return
            "uploaded" -> srcTexId = uploadedTextures[l.texKey]?.texId ?: return
            else -> return
        }

        var activeTex = srcTexId
        var activeTarget = srcTarget
        var activeMat = srcMat
        var activeOes = srcOes
        val lastVfx = l.vfxList.lastOrNull()

        if (l.vfxList.size > 1 && ensureFxFbos()) {
            GLES20.glDisable(GLES20.GL_BLEND)
            GLES20.glViewport(0, 0, fxW, fxH)
            var tIdx = 0
            for (vi in 0 until l.vfxList.size - 1) {
                val fbo = if (tIdx == 0) fxFboA else fxFboB
                val nTex = if (tIdx == 0) fxTexA else fxTexB
                val prog = if (activeOes) oesProgram else tex2dProgram
                val u = (if (activeOes) oesUniforms else tex2dUniforms) ?: break
                GLES20.glUseProgram(prog)
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
                GLES20.glClearColor(0f, 0f, 0f, 0f)
                GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
                drawNeutral(u, vbuf, activeTarget, activeTex, activeMat, orthoMvp, l.texelX, l.texelY, l.vfxList[vi])
                activeTex = nTex; activeTarget = GLES20.GL_TEXTURE_2D; activeMat = fboFlipYMat; activeOes = false
                tIdx = 1 - tIdx
            }
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, targetFbo)
            GLES20.glViewport(0, 0, width, height)
        }

        if (blendEnabled) GLES20.glEnable(GLES20.GL_BLEND) else GLES20.glDisable(GLES20.GL_BLEND)
        val premul = if (blendEnabled) applyBlend(l.blendMode) else 0f
        val prog = if (activeOes) oesProgram else tex2dProgram
        val u = (if (activeOes) oesUniforms else tex2dUniforms) ?: return
        GLES20.glUseProgram(prog)
        drawWithUniforms(u, vbuf, activeTarget, activeTex, activeMat, l, overrideMvp, overrideAlpha, premul, lastVfx, overrideTimeSec)
    }

    private fun drawParticleBatch(
        l: LayerSpec,
        targetFbo: Int,
        particles: List<SubPass>
    ) {
        val vbuf = quadVertexBuf ?: return
        val srcTexId = uploadedTextures[l.texKey]?.texId ?: return
        val u = tex2dUniforms ?: return
        var firstIdx = -1
        for (i in particles.indices) {
            if (particles[i].alpha > 0.002f) {
                firstIdx = i
                break
            }
        }
        if (firstIdx < 0) return
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, targetFbo)
        GLES20.glViewport(0, 0, width, height)
        GLES20.glEnable(GLES20.GL_BLEND)
        val premul = applyBlend(l.blendMode)
        GLES20.glUseProgram(tex2dProgram)
        val first = particles[firstIdx]
        val firstTintLayer = if (first.hasTint) {
            l.copy(tintOn = true, tintR = first.tintR, tintG = first.tintG, tintB = first.tintB, tintA = first.tintA)
        } else l
        drawWithUniforms(u, vbuf, GLES20.GL_TEXTURE_2D, srcTexId, identityMat, firstTintLayer, first.mvp, first.alpha, premul, l.vfxList.lastOrNull(), l.timeSec, first.uvRectX, first.uvRectY, first.uvRectW, first.uvRectH)
        for (i in (firstIdx + 1) until particles.size) {
            val p = particles[i]
            if (p.alpha <= 0.002f) continue
            if (p.hasTint) {
                GLES20.glUniform4f(u.uColorTint, p.tintR, p.tintG, p.tintB, p.tintA)
            } else if (l.tintOn) {
                GLES20.glUniform4f(u.uColorTint, l.tintR, l.tintG, l.tintB, l.tintA)
            } else {
                GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
            }
            if (u.uUvRect >= 0) {
                GLES20.glUniform4f(u.uUvRect, p.uvRectX, p.uvRectY, p.uvRectW, p.uvRectH)
            }
            GLES20.glUniformMatrix4fv(u.uMvp, 1, false, p.mvp, 0)
            GLES20.glUniform1f(u.uAlpha, p.alpha)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        }
        if (u.uUvRect >= 0) {
            GLES20.glUniform4f(u.uUvRect, 0f, 0f, 1f, 1f)
        }
        GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
    }

    private fun drawAdjustment(l: LayerSpec, srcSceneTex: Int, targetFbo: Int) {
        val u = tex2dUniforms ?: return
        val vbuf = quadVertexBuf ?: return
        var activeTex = srcSceneTex
        var texMat = fboFlipYMat
        val lastVfx = l.vfxList.lastOrNull()

        if (l.vfxList.size > 1 && ensureFxFbos()) {
            GLES20.glUseProgram(tex2dProgram)
            GLES20.glDisable(GLES20.GL_BLEND)
            GLES20.glViewport(0, 0, fxW, fxH)
            var tIdx = 0
            for (vi in 0 until l.vfxList.size - 1) {
                val fbo = if (tIdx == 0) fxFboA else fxFboB
                val nTex = if (tIdx == 0) fxTexA else fxTexB
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
                GLES20.glClearColor(0f, 0f, 0f, 0f)
                GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
                drawNeutral(u, vbuf, GLES20.GL_TEXTURE_2D, activeTex, texMat, orthoMvp, 1f / width, 1f / height, l.vfxList[vi])
                activeTex = nTex; texMat = fboFlipYMat; tIdx = 1 - tIdx
            }
        }

        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, targetFbo)
        GLES20.glViewport(0, 0, width, height)
        GLES20.glUseProgram(tex2dProgram)
        val needBackdrop = l.alpha < 0.999f || l.blendMode != "normal" || l.maskType > 0.5f || l.wipeType > 0.5f ||
            l.cropL > 0.001f || l.cropT > 0.001f || l.cropR > 0.001f || l.cropB > 0.001f
        if (needBackdrop) {
            GLES20.glDisable(GLES20.GL_BLEND)
            drawNeutral(u, vbuf, GLES20.GL_TEXTURE_2D, srcSceneTex, fboFlipYMat, orthoMvp, 1f / width, 1f / height, null)
            GLES20.glEnable(GLES20.GL_BLEND)
        } else {
            GLES20.glDisable(GLES20.GL_BLEND)
        }
        val premul = if (needBackdrop) applyBlend(l.blendMode) else 0f
        drawWithUniforms(u, vbuf, GLES20.GL_TEXTURE_2D, activeTex, texMat, l, orthoMvp, if (needBackdrop) l.alpha else 1f, premul, lastVfx, l.timeSec)
    }

    private fun applyBlend(mode: String): Float = when (mode) {
        "add" -> { GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE); 0f }
        "screen" -> { GLES20.glBlendFuncSeparate(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_COLOR, GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA); 1f }
        "multiply" -> { GLES20.glBlendFuncSeparate(GLES20.GL_DST_COLOR, GLES20.GL_ONE_MINUS_SRC_ALPHA, GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA); 1f }
        else -> { GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA); 0f }
    }

    private fun drawGradient(u: DirectUniforms, c0: Int, c1: Int) {
        val vbuf = quadVertexBuf ?: return
        vbuf.position(0)
        GLES20.glEnableVertexAttribArray(u.aPos)
        GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        if (u.aUv >= 0) {
            vbuf.position(2)
            GLES20.glEnableVertexAttribArray(u.aUv)
            GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        }
        GLES20.glUniformMatrix4fv(u.uMvp, 1, false, orthoMvp, 0)
        GLES20.glUniformMatrix4fv(u.uTexMatrix, 1, false, identityMat, 0)
        GLES20.glUniform1f(u.uBgGradOn, 1f)
        GLES20.glUniform4f(u.uBgGrad0, Color.red(c0) / 255f, Color.green(c0) / 255f, Color.blue(c0) / 255f, 1f)
        GLES20.glUniform4f(u.uBgGrad1, Color.red(c1) / 255f, Color.green(c1) / 255f, Color.blue(c1) / 255f, 1f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glUniform1f(u.uBgGradOn, 0f)
    }

    private fun drawNeutral(
        u: DirectUniforms, vbuf: FloatBuffer, texTarget: Int, texId: Int, texMat: FloatArray, mvp: FloatArray,
        texelX: Float, texelY: Float, vfx: VfxPass?
    ) {
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(texTarget, texId)
        GLES20.glUniform1i(u.uTex, 0)
        vbuf.position(0)
        GLES20.glEnableVertexAttribArray(u.aPos)
        GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        if (u.aUv >= 0) { vbuf.position(2); GLES20.glEnableVertexAttribArray(u.aUv); GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, vbuf) }
        GLES20.glUniformMatrix4fv(u.uMvp, 1, false, mvp, 0)
        if (u.uUvRect >= 0) GLES20.glUniform4f(u.uUvRect, 0f, 0f, 1f, 1f)
        GLES20.glUniformMatrix4fv(u.uTexMatrix, 1, false, texMat, 0)
        GLES20.glUniform1f(u.uBgGradOn, 0f); GLES20.glUniform1f(u.uAlpha, 1f); GLES20.glUniform1f(u.uPremul, 0f)
        GLES20.glUniform1f(u.uColorAdjOn, 0f); GLES20.glUniform1f(u.uHslOn, 0f)
        GLES20.glUniform1f(u.uSharpen, 0f); GLES20.glUniform1f(u.uSuperRes, 0f)
        GLES20.glUniform1f(u.uLutOn, 0f); GLES20.glUniform1f(u.uAiMaskOn, 0f)
        if (u.uAiMaskThreshold >= 0) GLES20.glUniform1f(u.uAiMaskThreshold, 0.48f)
        GLES20.glUniform1f(u.uBlur, 0f); GLES20.glUniform1f(u.uVignette, 0f); GLES20.glUniform1f(u.uGrain, 0f)
        GLES20.glUniform2f(u.uTexel, texelX, texelY)
        GLES20.glUniform1f(u.uChromaOn, 0f); GLES20.glUniform1f(u.uChromaInt, 1f); GLES20.glUniform1f(u.uOutlineW, 0f); GLES20.glUniform1f(u.uMaskType, 0f)
        GLES20.glUniform4f(u.uCropRect, 0f, 0f, 0f, 0f)
        GLES20.glUniform4f(u.uStab, 0f, 0f, 0f, 1f); GLES20.glUniform2f(u.uStabWarp, 0f, 0f); GLES20.glUniform1f(u.uStabMeshOn, 0f)
        GLES20.glUniform2f(u.uWipe, 0f, 1f); GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
        GLES20.glUniform3f(u.uVfx, vfx?.shaderId ?: 0f, vfx?.intensity ?: 0f, vfx?.timeSec ?: 0f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    private fun drawWithUniforms(
        u: DirectUniforms, vbuf: FloatBuffer, texTarget: Int, texId: Int, texMat: FloatArray,
        l: LayerSpec, mvpOverride: FloatArray?, alphaOverride: Float?, premul: Float,
        vfxOverride: VfxPass?, timeSecOverride: Float?,
        uvRectX: Float = 0f, uvRectY: Float = 0f, uvRectW: Float = 1f, uvRectH: Float = 1f
    ) {
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(texTarget, texId)
        GLES20.glUniform1i(u.uTex, 0)

        vbuf.position(0)
        GLES20.glEnableVertexAttribArray(u.aPos)
        GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        if (u.aUv >= 0) { vbuf.position(2); GLES20.glEnableVertexAttribArray(u.aUv); GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, vbuf) }

        GLES20.glUniformMatrix4fv(u.uMvp, 1, false, mvpOverride ?: l.mvp, 0)
        if (u.uUvRect >= 0) GLES20.glUniform4f(u.uUvRect, uvRectX, uvRectY, uvRectW, uvRectH)
        GLES20.glUniformMatrix4fv(u.uTexMatrix, 1, false, texMat, 0)
        GLES20.glUniform1f(u.uBgGradOn, 0f)
        GLES20.glUniform1f(u.uAlpha, alphaOverride ?: l.alpha)
        GLES20.glUniform1f(u.uPremul, premul)

        val adjActive = abs(l.brightness) > 0.002f || abs(l.contrast - 1f) > 0.002f || abs(l.saturation - 1f) > 0.002f ||
            abs(l.temperature) > 0.002f || abs(l.tint) > 0.002f || abs(l.exposure) > 0.002f ||
            abs(l.highlights) > 0.002f || abs(l.shadows) > 0.002f || l.fade > 0.005f
        GLES20.glUniform1f(u.uColorAdjOn, if (adjActive) 1f else 0f)
        GLES20.glUniform1f(u.uBright, l.brightness); GLES20.glUniform1f(u.uContrast, l.contrast); GLES20.glUniform1f(u.uSat, l.saturation)
        GLES20.glUniform1f(u.uTemp, l.temperature); GLES20.glUniform1f(u.uTint, l.tint); GLES20.glUniform1f(u.uExposure, l.exposure)
        GLES20.glUniform1f(u.uHighlights, l.highlights); GLES20.glUniform1f(u.uShadows, l.shadows); GLES20.glUniform1f(u.uFade, l.fade)

        val lutItem = lutTextures[l.lutKey]
        if (lutItem != null && lutItem.texId != 0 && l.lutIntensity > 0.005f) {
            GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, lutItem.texId)
            GLES20.glUniform1i(u.uLutTex, 1)
            GLES20.glUniform1f(u.uLutOn, 1f)
            GLES20.glUniform1f(u.uLutSize, lutItem.size.toFloat())
            GLES20.glUniform1f(u.uLutIntensity, l.lutIntensity)
        } else {
            GLES20.glUniform1f(u.uLutOn, 0f); GLES20.glUniform1f(u.uLutSize, 16f); GLES20.glUniform1f(u.uLutIntensity, 0f)
        }

        val maskTex = resolveAiMaskTexture(l)
        if (maskTex != null) {
            GLES20.glActiveTexture(GLES20.GL_TEXTURE2)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, maskTex)
            GLES20.glUniform1i(u.uAiMaskTex, 2)
            GLES20.glUniform1f(u.uAiMaskOn, 1f)
            GLES20.glUniform1f(u.uAiMaskFeather, l.aiSegFeather)
            if (u.uAiMaskThreshold >= 0) GLES20.glUniform1f(u.uAiMaskThreshold, l.aiSegThreshold)
            GLES20.glUniform1f(u.uAiMaskInvert, if (l.aiSegInvert) 1f else 0f)
        } else {
            GLES20.glUniform1f(u.uAiMaskOn, 0f)
            if (u.uAiMaskThreshold >= 0) GLES20.glUniform1f(u.uAiMaskThreshold, 0.48f)
        }

        GLES20.glUniform1f(u.uSharpen, l.sharpen)
        GLES20.glUniform1f(u.uSuperRes, l.superResolution)
        GLES20.glUniform1f(u.uBlur, l.blur); GLES20.glUniform1f(u.uVignette, l.vignette); GLES20.glUniform1f(u.uGrain, l.grain)
        GLES20.glUniform2f(u.uTexel, l.texelX, l.texelY)

        GLES20.glUniform1f(u.uChromaOn, l.chromaOn); GLES20.glUniform3f(u.uChromaKey, l.chromaR, l.chromaG, l.chromaB)
        GLES20.glUniform1f(u.uChromaSim, l.chromaSim); GLES20.glUniform1f(u.uChromaInt, l.chromaInt); GLES20.glUniform1f(u.uChromaSmooth, l.chromaSmooth); GLES20.glUniform1f(u.uChromaSpill, l.chromaSpill)
        GLES20.glUniform1f(u.uOutlineW, l.outlineW); GLES20.glUniform3f(u.uOutlineCol, l.outlineR, l.outlineG, l.outlineB)
        GLES20.glUniform1f(u.uMaskType, l.maskType); GLES20.glUniform4f(u.uMaskRect, l.maskOffsetX, l.maskOffsetY, l.maskScaleX, l.maskScaleY)
        GLES20.glUniform1f(u.uMaskRot, l.maskRot); GLES20.glUniform1f(u.uMaskFeather, l.maskFeather); GLES20.glUniform1f(u.uMaskInvert, l.maskInvert)

        GLES20.glUniform4f(u.uCropRect, l.cropL, l.cropT, l.cropR, l.cropB)
        GLES20.glUniform4f(u.uStab, l.stabDx, l.stabDy, l.stabRot, l.stabScale)
        GLES20.glUniform2f(u.uStabWarp, l.stabShearX, 0f)
        if (l.stabMesh != null) {
            GLES20.glUniform1f(u.uStabMeshOn, 1f)
            GLES20.glUniform1fv(u.uStabMesh, 8, l.stabMesh, 0)
        } else {
            GLES20.glUniform1f(u.uStabMeshOn, 0f)
            GLES20.glUniform1fv(u.uStabMesh, 8, zeroStabMesh, 0)
        }
        GLES20.glUniform2f(u.uWipe, l.wipeType, l.wipeProgress)
        GLES20.glUniform3f(u.uVfx, vfxOverride?.shaderId ?: 0f, vfxOverride?.intensity ?: 0f, timeSecOverride ?: vfxOverride?.timeSec ?: l.timeSec)
        if (l.hslFlat != null) { GLES20.glUniform1f(u.uHslOn, 1f); GLES20.glUniform3fv(u.uHsl, 8, l.hslFlat, 0) }
        else { GLES20.glUniform1f(u.uHslOn, 0f); GLES20.glUniform3fv(u.uHsl, 8, zeroHsl, 0) }
        if (l.tintOn) GLES20.glUniform4f(u.uColorTint, l.tintR, l.tintG, l.tintB, l.tintA)
        else GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)

        val activeVbuf = if (l.stabMesh != null && meshVertexBuf != null) meshVertexBuf!! else vbuf
        if (activeVbuf !== vbuf) {
            activeVbuf.position(0)
            GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, activeVbuf)
            if (u.aUv >= 0) { activeVbuf.position(2); GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, activeVbuf) }
        }
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, if (activeVbuf !== vbuf) meshVertexCount else 4)
    }

    private fun ensureFxFbos(): Boolean {
        if (fxFboA != 0 && fxFboB != 0) return true
        fxW = width; fxH = height
        val res = allocFboPair(fxW, fxH) ?: return false
        fxFboA = res[0]; fxFboB = res[1]; fxTexA = res[2]; fxTexB = res[3]
        return true
    }

    private fun ensureSceneFbos(): Boolean {
        if (sceneFboA != 0 && sceneFboB != 0) return true
        val res = allocFboPair(width, height) ?: return false
        sceneFboA = res[0]; sceneFboB = res[1]; sceneTexA = res[2]; sceneTexB = res[3]
        return true
    }

    private fun allocFboPair(w: Int, h: Int): IntArray? {
        val fIds = IntArray(2); val tIds = IntArray(2)
        GLES20.glGenFramebuffers(2, fIds, 0)
        GLES20.glGenTextures(2, tIds, 0)
        for (i in 0..1) {
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tIds[i])
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, w, h, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fIds[i])
            GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, tIds[i], 0)
        }
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        return intArrayOf(fIds[0], fIds[1], tIds[0], tIds[1])
    }

    private fun parseLayer(lo: JSONObject): LayerSpec? {
        val mvpArr = lo.optJSONArray("mvp") ?: return null
        if (mvpArr.length() != 16) return null
        val mvp = FloatArray(16) { idx -> mvpArr.optDouble(idx, 0.0).toFloat() }
        val tw = max(16.0, lo.optDouble("texW", width.toDouble())).toFloat()
        val th = max(16.0, lo.optDouble("texH", height.toDouble())).toFloat()

        val vfxList = ArrayList<VfxPass>()
        lo.optJSONArray("vfx")?.let { arr ->
            for (i in 0 until arr.length()) {
                val vo = arr.optJSONObject(i) ?: continue
                val sid = vo.optDouble("shaderId", 0.0).toFloat()
                val inten = vo.optDouble("intensity", 0.0).toFloat()
                if (sid > 0.5f && inten > 0.01f) vfxList.add(VfxPass(sid, inten, vo.optDouble("timeSec", 0.0).toFloat()))
            }
        }
        var hslFlat: FloatArray? = null
        lo.optJSONArray("hsl")?.let { arr ->
            if (arr.length() == 24) {
                val b = FloatArray(24) { idx -> arr.optDouble(idx, 0.0).toFloat() }
                if (b.any { abs(it) > 0.001f }) hslFlat = b
            }
        }
        var stabMesh: FloatArray? = null
        lo.optJSONArray("stabMesh")?.let { arr ->
            if (arr.length() == 8) {
                val b = FloatArray(8) { idx -> arr.optDouble(idx, 0.0).toFloat() }
                if (b.any { abs(it) > 0.0001f }) stabMesh = b
            }
        }
        val subPasses = lo.optJSONArray("subPasses")?.takeIf { it.length() > 1 }?.let { arr ->
            ArrayList<SubPass>(arr.length()).apply {
                for (i in 0 until arr.length()) {
                    val so = arr.optJSONObject(i) ?: continue
                    val ma = so.optJSONArray("mvp") ?: continue
                    if (ma.length() != 16) continue
                    add(SubPass(FloatArray(16) { k -> ma.optDouble(k, 0.0).toFloat() }, so.optDouble("alpha", 1.0).toFloat(), so.optLong("timeMs", 0L), so.optDouble("timeSec", 0.0).toFloat()))
                }
            }
        }
        val particles = lo.optJSONArray("particles")?.takeIf { it.length() > 0 }?.let { arr ->
            ArrayList<SubPass>(arr.length()).apply {
                for (i in 0 until arr.length()) {
                    val po = arr.optJSONObject(i) ?: continue
                    val ma = po.optJSONArray("mvp") ?: continue
                    if (ma.length() != 16) continue
                    val ta = po.optJSONArray("tint")
                    val hasPartTint = ta != null && ta.length() >= 3
                    val uva = po.optJSONArray("uvRect")
                    val hasUv = uva != null && uva.length() >= 4
                    add(
                        SubPass(
                            mvp = FloatArray(16) { k -> ma.optDouble(k, 0.0).toFloat() },
                            alpha = po.optDouble("alpha", 1.0).toFloat(),
                            timeMs = 0L,
                            timeSec = 0f,
                            hasTint = hasPartTint,
                            tintR = if (hasPartTint) ta!!.optDouble(0, 1.0).toFloat() else 1f,
                            tintG = if (hasPartTint) ta!!.optDouble(1, 1.0).toFloat() else 1f,
                            tintB = if (hasPartTint) ta!!.optDouble(2, 1.0).toFloat() else 1f,
                            tintA = if (hasPartTint) ta!!.optDouble(3, 0.90).toFloat() else 0f,
                            uvRectX = if (hasUv) uva!!.optDouble(0, 0.0).toFloat() else 0f,
                            uvRectY = if (hasUv) uva!!.optDouble(1, 0.0).toFloat() else 0f,
                            uvRectW = if (hasUv) uva!!.optDouble(2, 1.0).toFloat().coerceAtLeast(0.01f) else 1f,
                            uvRectH = if (hasUv) uva!!.optDouble(3, 1.0).toFloat().coerceAtLeast(0.01f) else 1f
                        )
                    )
                }
            }
        }
        val outRgb = lo.optJSONArray("outlineRgb")
        val tint = lo.optJSONArray("colorTint")
        val tA = tint?.optDouble(3, 0.0)?.toFloat() ?: 0f

        return LayerSpec(
            id = lo.optString("id"), type = lo.optString("type"), mediaId = lo.optString("mediaId"),
            fileName = lo.optString("fileName"), texKey = lo.optString("texKey"), timeMs = lo.optLong("timeMs", 0L),
            mvp = mvp, alpha = lo.optDouble("alpha", 1.0).toFloat(),
            brightness = lo.optDouble("brightness", 0.0).toFloat(), contrast = lo.optDouble("contrast", 1.0).toFloat(),
            saturation = lo.optDouble("saturation", 1.0).toFloat(), temperature = lo.optDouble("temperature", 0.0).toFloat(),
            tint = lo.optDouble("tint", 0.0).toFloat(), exposure = lo.optDouble("exposure", 0.0).toFloat(),
            highlights = lo.optDouble("highlights", 0.0).toFloat(), shadows = lo.optDouble("shadows", 0.0).toFloat(),
            fade = lo.optDouble("fade", 0.0).toFloat(), sharpen = lo.optDouble("sharpen", 0.0).toFloat(),
            superResolution = lo.optDouble("superResolution", 0.0).toFloat(),
            blur = lo.optDouble("blur", 0.0).toFloat(), vignette = lo.optDouble("vignette", 0.0).toFloat(),
            grain = lo.optDouble("grain", 0.0).toFloat(), texelX = 1f / tw, texelY = 1f / th,
            chromaOn = if (lo.optBoolean("chromaOn", false)) 1f else 0f,
            chromaR = lo.optDouble("chromaR", 0.0).toFloat(), chromaG = lo.optDouble("chromaG", 1.0).toFloat(), chromaB = lo.optDouble("chromaB", 0.0).toFloat(),
            chromaSim = lo.optDouble("chromaSim", 0.35).toFloat().coerceIn(0.01f, 0.95f),
            chromaInt = lo.optDouble("chromaInt", 1.0).toFloat().coerceIn(0f, 1f),
            chromaSmooth = lo.optDouble("chromaSmooth", 0.12).toFloat().coerceIn(0.005f, 0.50f),
            chromaSpill = lo.optDouble("chromaSpill", 0.5).toFloat().coerceIn(0f, 1f),
            outlineW = lo.optDouble("outlineW", 0.0).toFloat(), outlineR = outRgb?.optDouble(0, 1.0)?.toFloat() ?: 1f, outlineG = outRgb?.optDouble(1, 1.0)?.toFloat() ?: 1f, outlineB = outRgb?.optDouble(2, 1.0)?.toFloat() ?: 1f,
            maskType = lo.optDouble("maskType", 0.0).toFloat(), maskOffsetX = lo.optDouble("maskOffsetX", 0.0).toFloat(), maskOffsetY = lo.optDouble("maskOffsetY", 0.0).toFloat(),
            maskScaleX = lo.optDouble("maskScaleX", 0.85).toFloat(), maskScaleY = lo.optDouble("maskScaleY", 0.85).toFloat(),
            maskRot = lo.optDouble("maskRot", 0.0).toFloat(), maskFeather = lo.optDouble("maskFeather", 0.05).toFloat(), maskInvert = if (lo.optBoolean("maskInvert", false)) 1f else 0f,
            cropL = lo.optDouble("cropL", 0.0).toFloat(), cropT = lo.optDouble("cropT", 0.0).toFloat(), cropR = lo.optDouble("cropR", 0.0).toFloat(), cropB = lo.optDouble("cropB", 0.0).toFloat(),
            stabDx = lo.optDouble("stabDx", 0.0).toFloat(), stabDy = lo.optDouble("stabDy", 0.0).toFloat(), stabRot = lo.optDouble("stabRot", 0.0).toFloat(), stabScale = lo.optDouble("stabScale", 1.0).toFloat(),
            stabShearX = lo.optDouble("stabShearX", 0.0).toFloat(), stabMesh = stabMesh,
            wipeType = lo.optDouble("wipeType", 0.0).toFloat(), wipeProgress = lo.optDouble("wipeProgress", 1.0).toFloat(),
            timeSec = lo.optDouble("timeSec", 0.0).toFloat(), blendMode = lo.optString("blendMode", "normal"),
            vfxList = vfxList, hslFlat = hslFlat, tintOn = tA > 0.005f,
            tintR = tint?.optDouble(0, 1.0)?.toFloat() ?: 1f, tintG = tint?.optDouble(1, 1.0)?.toFloat() ?: 1f, tintB = tint?.optDouble(2, 1.0)?.toFloat() ?: 1f, tintA = tA,
            subPasses = subPasses, lutKey = lo.optString("lutKey", ""), lutIntensity = lo.optDouble("lutIntensity", 1.0).toFloat(),
            aiSegOn = lo.optBoolean("aiSegOn", false), aiSegFeather = lo.optDouble("aiSegFeather", 0.08).toFloat(), aiSegInvert = lo.optBoolean("aiSegInvert", false),
            aiSegThreshold = lo.optDouble("aiSegThreshold", 0.48).toFloat(), aiSegModel = lo.optString("aiSegModel", "auto"),
            particles = particles
        )
    }

    private fun buildShaderProgram(isOes: Boolean): Int {
        val vs = """
            attribute vec2 aPos;
            attribute vec2 aUv;
            uniform mat4 uMvp;
            uniform vec4 uUvRect;
            varying vec2 vLayerUv;
            void main() {
                gl_Position = uMvp * vec4(aPos, 0.0, 1.0);
                vLayerUv = vec2(aPos.x + 0.5, 0.5 - aPos.y) * uUvRect.zw + uUvRect.xy;
            }
        """.trimIndent()
        val extHeader = if (isOes) "#extension GL_OES_EGL_image_external : require\n" else ""
        val samplerType = if (isOes) "samplerExternalOES" else "sampler2D"
        val sampleExpr = if (isOes) "(uTexMatrix * vec4(p.x, 1.0 - p.y, 0.0, 1.0)).xy" else "(uTexMatrix * vec4(p.x, p.y, 0.0, 1.0)).xy"
        val fs = """
            ${extHeader}precision mediump float;
            varying vec2 vLayerUv;
            uniform $samplerType uTex;
            uniform mat4 uTexMatrix;
            uniform sampler2D uLutTex;
            uniform float uLutOn;
            uniform float uLutSize;
            uniform float uLutIntensity;
            uniform sampler2D uAiMaskTex;
            uniform float uAiMaskOn;
            uniform float uAiMaskFeather;
            uniform float uAiMaskThreshold;
            uniform float uAiMaskInvert;
            uniform float uAlpha;
            uniform float uPremul;
            uniform float uColorAdjOn;
            uniform float uBright;
            uniform float uContrast;
            uniform float uSat;
            uniform float uTemp;
            uniform float uTint;
            uniform float uExposure;
            uniform float uHighlights;
            uniform float uShadows;
            uniform float uFade;
            uniform float uSharpen;
            uniform float uSuperRes;
            uniform float uBlur;
            uniform float uVignette;
            uniform float uGrain;
            uniform vec2 uTexel;
            uniform float uChromaOn;
            uniform vec3 uChromaKey;
            uniform float uChromaSim;
            uniform float uChromaInt;
            uniform float uChromaSmooth;
            uniform float uChromaSpill;
            uniform float uOutlineW;
            uniform vec3 uOutlineCol;
            uniform float uMaskType;
            uniform vec4 uMaskRect;
            uniform float uMaskRot;
            uniform float uMaskFeather;
            uniform float uMaskInvert;
            uniform vec4 uCropRect;
            uniform vec4 uStab;
            uniform vec2 uStabWarp;
            uniform float uStabMeshOn;
            uniform float uStabMesh[8];
            uniform vec3 uVfx;
            uniform vec2 uWipe;
            uniform float uHslOn;
            uniform vec3 uHsl[8];
            uniform vec4 uColorTint;
            uniform float uBgGradOn;
            uniform vec4 uBgGrad0;
            uniform vec4 uBgGrad1;

            float evalMeshOffset(float ny) {
                float pos = clamp(ny, 0.0, 1.0) * 7.0;
                float v = 0.0;
                v += uStabMesh[0] * max(0.0, 1.0 - abs(pos - 0.0));
                v += uStabMesh[1] * max(0.0, 1.0 - abs(pos - 1.0));
                v += uStabMesh[2] * max(0.0, 1.0 - abs(pos - 2.0));
                v += uStabMesh[3] * max(0.0, 1.0 - abs(pos - 3.0));
                v += uStabMesh[4] * max(0.0, 1.0 - abs(pos - 4.0));
                v += uStabMesh[5] * max(0.0, 1.0 - abs(pos - 5.0));
                v += uStabMesh[6] * max(0.0, 1.0 - abs(pos - 6.0));
                v += uStabMesh[7] * max(0.0, 1.0 - abs(pos - 7.0));
                return v;
            }
            vec3 sampleLut3D(vec3 col) {
                float sz = max(2.0, uLutSize);
                float slice = clamp(col.b, 0.0, 1.0) * (sz - 1.0);
                float s0 = floor(slice);
                float s1 = min(sz - 1.0, s0 + 1.0);
                float fb = slice - s0;
                float hU = 0.5 / (sz * sz);
                float hV = 0.5 / sz;
                float spU = (sz - 1.0) / (sz * sz);
                float spV = (sz - 1.0) / sz;
                vec2 uv0 = vec2(s0 / sz + hU + clamp(col.r, 0.0, 1.0) * spU, hV + clamp(col.g, 0.0, 1.0) * spV);
                vec2 uv1 = vec2(s1 / sz + hU + clamp(col.r, 0.0, 1.0) * spU, hV + clamp(col.g, 0.0, 1.0) * spV);
                return mix(texture2D(uLutTex, uv0).rgb, texture2D(uLutTex, uv1).rgb, fb);
            }
            vec4 sampleTex(vec2 p) {
                vec2 sp = $sampleExpr;
                return texture2D(uTex, clamp(sp, 0.0, 1.0));
            }
            float hash12(vec2 p) {
                vec3 p3 = fract(vec3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return fract((p3.x + p3.y) * p3.z);
            }
            vec3 rgb2hsl(vec3 c) {
                float cmax = max(c.r, max(c.g, c.b)); float cmin = min(c.r, min(c.g, c.b));
                float d = cmax - cmin; float l = 0.5 * (cmax + cmin);
                float s = d > 0.0001 ? d / (1.0 - abs(2.0 * l - 1.0) + 0.0001) : 0.0;
                float h = 0.0;
                if (d > 0.0001) {
                    if (cmax == c.r) h = mod((c.g - c.b) / d, 6.0);
                    else if (cmax == c.g) h = (c.b - c.r) / d + 2.0;
                    else h = (c.r - c.g) / d + 4.0;
                    h /= 6.0; if (h < 0.0) h += 1.0;
                }
                return vec3(h, clamp(s, 0.0, 1.0), clamp(l, 0.0, 1.0));
            }
            float hue2rgb(float p, float q, float t) {
                if (t < 0.0) t += 1.0; if (t > 1.0) t -= 1.0;
                if (t < 1.0/6.0) return p + (q - p)*6.0*t;
                if (t < 0.5) return q;
                if (t < 2.0/3.0) return p + (q - p)*(2.0/3.0 - t)*6.0;
                return p;
            }
            vec3 hsl2rgb(vec3 hsl) {
                if (hsl.y <= 0.0001) return vec3(hsl.z);
                float q = hsl.z < 0.5 ? hsl.z*(1.0 + hsl.y) : hsl.z + hsl.y - hsl.z*hsl.y;
                float p = 2.0*hsl.z - q;
                return vec3(hue2rgb(p, q, hsl.x + 1.0/3.0), hue2rgb(p, q, hsl.x), hue2rgb(p, q, hsl.x - 1.0/3.0));
            }
            float hueDist(float h, float c) { float d = abs(h - c); return min(d, 1.0 - d); }
            float evalChromaAlpha(vec4 col) {
                if (uChromaOn < 0.5) return col.a;
                float y = 0.299*col.r + 0.587*col.g + 0.114*col.b;
                float cb = -0.168736*col.r - 0.331264*col.g + 0.5*col.b;
                float cr = 0.5*col.r - 0.418688*col.g - 0.081312*col.b;
                float ky = 0.299*uChromaKey.r + 0.587*uChromaKey.g + 0.114*uChromaKey.b;
                float kcb = -0.168736*uChromaKey.r - 0.331264*uChromaKey.g + 0.5*uChromaKey.b;
                float kcr = 0.5*uChromaKey.r - 0.418688*uChromaKey.g - 0.081312*uChromaKey.b;
                float dist = length(vec2(cb - kcb, cr - kcr)) + 0.15*abs(y - ky);
                float rawMatte = smoothstep(uChromaSim, uChromaSim + max(0.005, uChromaSmooth), dist);
                return col.a * mix(1.0, rawMatte, clamp(uChromaInt, 0.0, 1.0));
            }
            void main() {
                if (uBgGradOn > 0.5) {
                    float t = clamp((vLayerUv.x * 256.0 + vLayerUv.y * 16384.0) / 16640.0, 0.0, 1.0);
                    gl_FragColor = vec4(mix(uBgGrad0.rgb, uBgGrad1.rgb, t), 1.0);
                    return;
                }
                if (vLayerUv.x < uCropRect.x || vLayerUv.x > 1.0 - uCropRect.z || vLayerUv.y < uCropRect.y || vLayerUv.y > 1.0 - uCropRect.w) discard;
                vec2 uv = vLayerUv;
                if (uStab.w > 1.0005 || abs(uStab.x) > 0.0001 || abs(uStab.y) > 0.0001 || abs(uStab.z) > 0.0001 || abs(uStabWarp.x) > 0.0001 || uStabMeshOn > 0.5) {
                    float stabAsp = uTexel.y / max(1e-6, uTexel.x);
                    float cs = cos(uStab.z); float sn = sin(uStab.z);
                    vec2 p = (uv - 0.5) / max(1.0, uStab.w);
                    p.x -= p.y * uStabWarp.x;
                    if (uStabMeshOn > 0.5) p.x -= evalMeshOffset(uv.y);
                    p.x *= stabAsp;
                    vec2 rp = vec2(p.x*cs + p.y*sn, -p.x*sn + p.y*cs);
                    rp.x /= max(0.1, stabAsp);
                    uv = clamp(rp - uStab.xy + 0.5, 0.0, 1.0);
                }
                float vt = uVfx.x; float vi = uVfx.y; float vtm = uVfx.z;
                if (vt > 3.5 && vt < 4.5 && vi > 0.01) uv = (uv - 0.5)*(1.0 - 0.06*vi) + 0.5 + vec2(sin(vtm*29.0)*0.022, cos(vtm*37.0)*0.022)*vi;
                if (vt > 0.5 && vt < 1.5 && vi > 0.01) {
                    float b = floor(uv.y*20.0);
                    uv.x = clamp(uv.x + (hash12(vec2(b+7.0, floor(vtm*18.0)))-0.5)*0.14*vi*step(0.68, hash12(vec2(b, floor(vtm*14.0)))), 0.0, 1.0);
                }
                if (vt > 2.5 && vt < 3.5 && vi > 0.01) uv.x = clamp(uv.x + sin(uv.y*18.0 + vtm*9.0)*0.008*vi, 0.0, 1.0);
                if (vt > 8.5 && vt < 9.5 && vi > 0.01) { float cl = mix(140.0, 18.0, vi); uv = (floor(uv*cl)+0.5)/cl; }
                if (vt > 9.5 && vt < 10.5 && vi > 0.01) {
                    vec2 sc = uv*2.0; vec2 tl = floor(sc); vec2 fv = fract(sc);
                    if (mod(tl.x, 2.0) > 0.5) fv.x = 1.0 - fv.x; if (mod(tl.y, 2.0) > 0.5) fv.y = 1.0 - fv.y;
                    uv = mix(uv, fv, clamp(vi*1.4, 0.0, 1.0));
                }
                if (vt > 11.5 && vt < 12.5 && vi > 0.01) {
                    vec2 d = uv - 0.5; float r = length(d); float pw = mix(0.0, 1.6, vi);
                    if (r > 0.001) uv = 0.5 + normalize(d)*tan(r*pw)*0.707/max(0.01, tan(0.707*pw));
                }
                if (vt > 13.5 && vt < 14.5 && vi > 0.01) { vec2 dc = uv - 0.5; uv = uv + dc*(dot(dc,dc)*0.35*vi); }
                vec4 c = sampleTex(uv);
                if (vt > 12.5 && vt < 13.5 && vi > 0.01) {
                    vec2 dr = (0.5 - uv)*0.035*vi;
                    c = c*0.28 + sampleTex(uv+dr*0.5)*0.22 + sampleTex(uv+dr)*0.20 + sampleTex(uv+dr*1.6)*0.16 + sampleTex(uv+dr*2.2)*0.14;
                }
                if (vt > 0.5 && vt < 2.5 && vi > 0.01) {
                    float ro = (vt < 1.5 ? 0.014 : 0.022)*vi;
                    c.r = sampleTex(uv + vec2(ro, 0.0)).r; c.b = sampleTex(uv - vec2(ro, 0.0)).b;
                }
                if (uBlur > 0.01) {
                    vec2 off = uTexel * uBlur;
                    c = c*0.25 + (sampleTex(uv+vec2(off.x,0.0)) + sampleTex(uv-vec2(off.x,0.0)) + sampleTex(uv+vec2(0.0,off.y)) + sampleTex(uv-vec2(0.0,off.y)))*0.125 +
                        (sampleTex(uv+off) + sampleTex(uv+vec2(-off.x,off.y)) + sampleTex(uv+vec2(off.x,-off.y)) + sampleTex(uv-off))*0.0625;
                }
                if (uSharpen > 0.01) {
                    vec3 n0 = sampleTex(uv+vec2(uTexel.x,0.0)).rgb + sampleTex(uv-vec2(uTexel.x,0.0)).rgb + sampleTex(uv+vec2(0.0,uTexel.y)).rgb + sampleTex(uv-vec2(0.0,uTexel.y)).rgb;
                    c.rgb = clamp(c.rgb*(1.0+2.4*uSharpen) - n0*(0.6*uSharpen), 0.0, 1.0);
                }
                if (uSuperRes > 0.01) {
                    vec3 a = sampleTex(uv-vec2(uTexel.x,0.0)).rgb; vec3 b = sampleTex(uv+vec2(uTexel.x,0.0)).rgb;
                    vec3 d = sampleTex(uv-vec2(0.0,uTexel.y)).rgb; vec3 e = sampleTex(uv+vec2(0.0,uTexel.y)).rgb;
                    vec3 mn = min(min(min(a,b),min(d,e)), c.rgb); vec3 mx = max(max(max(a,b),max(d,e)), c.rgb);
                    vec3 w = sqrt(clamp(min(mn, 1.0-mx)/max(mx, vec3(0.02)), 0.0, 1.0)) * (-0.165*uSuperRes);
                    c.rgb = clamp((c.rgb + (a+b+d+e)*w)/(1.0 + 4.0*w), 0.0, 1.0);
                }
                if (vt > 7.5 && vt < 8.5 && vi > 0.01) {
                    vec2 bo = uTexel*(4.0+6.0*vi);
                    vec3 bl = (sampleTex(uv+vec2(bo.x,0.0)).rgb + sampleTex(uv-vec2(bo.x,0.0)).rgb + sampleTex(uv+vec2(0.0,bo.y)).rgb + sampleTex(uv-vec2(0.0,bo.y)).rgb)*0.25;
                    c.rgb = mix(c.rgb, max(c.rgb, bl*1.18), 0.55*vi);
                }
                if (vt > 10.5 && vt < 11.5 && vi > 0.01) {
                    vec2 eo = uTexel*2.0;
                    float lL = dot(sampleTex(uv-vec2(eo.x,0.0)).rgb, vec3(0.299,0.587,0.114)); float lR = dot(sampleTex(uv+vec2(eo.x,0.0)).rgb, vec3(0.299,0.587,0.114));
                    float lU = dot(sampleTex(uv-vec2(0.0,eo.y)).rgb, vec3(0.299,0.587,0.114)); float lD = dot(sampleTex(uv+vec2(0.0,eo.y)).rgb, vec3(0.299,0.587,0.114));
                    vec3 nn = mix(vec3(0.0,0.9,1.0), vec3(1.0,0.25,0.55), sin(vtm*3.0+uv.x*4.0)*0.5+0.5) * clamp(length(vec2(lR-lL, lD-lU))*3.8, 0.0, 1.0);
                    c.rgb = mix(c.rgb, max(c.rgb*0.35, nn), vi);
                }
                if (uChromaOn > 0.5) {
                    float centerM = evalChromaAlpha(c);
                    if (uChromaSmooth > 0.04 && uChromaInt > 0.01) {
                        vec2 eOff = uTexel * (0.75 + uChromaSmooth * 4.5);
                        float nb = (
                            evalChromaAlpha(sampleTex(uv + vec2(eOff.x, 0.0))) +
                            evalChromaAlpha(sampleTex(uv - vec2(eOff.x, 0.0))) +
                            evalChromaAlpha(sampleTex(uv + vec2(0.0, eOff.y))) +
                            evalChromaAlpha(sampleTex(uv - vec2(0.0, eOff.y)))
                        ) * 0.25;
                        float edgeBand = 1.0 - abs(centerM * 2.0 - 1.0);
                        float edgeWeight = clamp(edgeBand * (0.45 + smoothstep(0.04, 0.45, uChromaSmooth) * 0.55), 0.0, 0.85);
                        centerM = mix(centerM, min(centerM, nb * 0.65 + centerM * 0.35), edgeWeight);
                    }
                    c.a = centerM;
                    if (uChromaSpill > 0.005 && uChromaInt > 0.01) {
                        float y = 0.299*c.r + 0.587*c.g + 0.114*c.b;
                        float cb = -0.168736*c.r - 0.331264*c.g + 0.5*c.b; float cr = 0.5*c.r - 0.418688*c.g - 0.081312*c.b;
                        float kcb = -0.168736*uChromaKey.r - 0.331264*uChromaKey.g + 0.5*uChromaKey.b; float kcr = 0.5*uChromaKey.r - 0.418688*uChromaKey.g - 0.081312*uChromaKey.b;
                        float km = kcb*kcb + kcr*kcr;
                        if (km > 0.0002) {
                            float pr = (cb*kcb + cr*kcr)/km;
                            if (pr > 0.0) {
                                float sp = clamp(uChromaSpill * clamp(1.20 - c.a, 0.22, 1.0) * clamp(uChromaInt, 0.35, 1.0), 0.0, 1.15);
                                float ncb = cb - kcb*pr*sp; float ncr = cr - kcr*pr*sp;
                                c.rgb = clamp(vec3(y + 1.402*ncr, y - 0.344136*ncb - 0.714136*ncr, y + 1.772*ncb), 0.0, 1.0);
                            }
                        }
                    }
                }
                if (uOutlineW > 0.005) {
                    vec2 oo = uTexel*(uOutlineW*12.0);
                    float maxA = max(max(evalChromaAlpha(sampleTex(uv+vec2(oo.x,0.0))), evalChromaAlpha(sampleTex(uv-vec2(oo.x,0.0)))),
                                     max(evalChromaAlpha(sampleTex(uv+vec2(0.0,oo.y))), evalChromaAlpha(sampleTex(uv-vec2(0.0,oo.y)))));
                    float ring = smoothstep(0.15, 0.75, maxA) * (1.0 - smoothstep(0.2, 0.75, c.a));
                    c.rgb = mix(c.rgb, uOutlineCol, ring); c.a = max(c.a, ring*maxA);
                }
                if (uColorAdjOn > 0.5) {
                    c.rgb *= exp2(uExposure * 1.4);
                    c.r += uTemp*0.14 + uTint*0.06; c.g += uTemp*0.02 - uTint*0.10; c.b -= uTemp*0.14 - uTint*0.06;
                    c.rgb += uBright*0.45;
                    float la = dot(c.rgb, vec3(0.299,0.587,0.114));
                    c.rgb += uShadows*0.35*pow(max(0.0001, clamp(1.0-la,0.0,1.0)),1.6) + uHighlights*0.35*pow(max(0.0001, clamp(la,0.0,1.0)),1.6);
                    c.rgb = (c.rgb - 0.5)*uContrast + 0.5;
                    c.rgb = mix(vec3(dot(c.rgb, vec3(0.299,0.587,0.114))), c.rgb, uSat);
                    if (uFade > 0.005) c.rgb = mix(c.rgb, max(c.rgb, vec3(0.16)), uFade);
                }
                if (uHslOn > 0.5) {
                    vec3 hsl = rgb2hsl(clamp(c.rgb, 0.0, 1.0));
                    if (hsl.y > 0.04) {
                        vec3 adj = max(0.0, 1.0-hueDist(hsl.x,0.0)/0.09)*uHsl[0] + max(0.0, 1.0-hueDist(hsl.x,0.083)/0.08)*uHsl[1] +
                            max(0.0, 1.0-hueDist(hsl.x,0.166)/0.08)*uHsl[2] + max(0.0, 1.0-hueDist(hsl.x,0.333)/0.12)*uHsl[3] +
                            max(0.0, 1.0-hueDist(hsl.x,0.500)/0.10)*uHsl[4] + max(0.0, 1.0-hueDist(hsl.x,0.666)/0.11)*uHsl[5] +
                            max(0.0, 1.0-hueDist(hsl.x,0.777)/0.09)*uHsl[6] + max(0.0, 1.0-hueDist(hsl.x,0.900)/0.09)*uHsl[7];
                        if (abs(adj.x)+abs(adj.y)+abs(adj.z) > 0.001) {
                            hsl.x = fract(hsl.x + adj.x*0.18 + 1.0); hsl.y = clamp(hsl.y + adj.y*0.85, 0.0, 1.0); hsl.z = clamp(hsl.z + adj.z*0.35, 0.0, 1.0);
                            c.rgb = hsl2rgb(hsl);
                        }
                    }
                }
                if (uGrain > 0.005) c.rgb += vec3((hash12(uv*540.0 + fract(vtm*19.0+0.37)*77.0)-0.5)*0.28*uGrain);
                if (vt > 2.5 && vt < 3.5 && vi > 0.01) { c.rgb = c.rgb*(0.88+0.12*sin(uv.y*420.0)) + vec3((hash12(uv*320.0+fract(vtm)*53.0)-0.5)*0.14*vi); c.r += 0.04*vi; }
                if (vt > 4.5 && vt < 5.5 && vi > 0.01) { float p = max(0.0, sin(vtm*8.0)); c.rgb += vec3(p*p*p*p*0.55*vi); }
                if (vt > 5.5 && vt < 6.5 && vi > 0.01) c.rgb += vec3((hash12(uv*512.0+fract(vtm*24.0)*91.0)-0.5)*0.24*vi);
                if (vt > 6.5 && vt < 7.5 && vi > 0.01) { float nl = dot(c.rgb, vec3(0.299,0.587,0.114)); c.rgb = mix(c.rgb, vec3(nl*0.25, nl*1.35+0.08, nl*0.35)*(0.84+0.16*sin(uv.y*360.0)), vi); }
                if (vt > 13.5 && vt < 14.5 && vi > 0.01) c.rgb *= mix(1.0, (0.78+0.22*sin(uv.y*380.0))*(0.90+0.10*cos(uv.x*460.0)), vi);
                if (vt > 14.5 && vt < 15.5 && vi > 0.01) { float dm = smoothstep(dot(c.rgb,vec3(0.299,0.587,0.114))*0.55+0.06, dot(c.rgb,vec3(0.299,0.587,0.114))*0.55-0.06, length(fract(uv*72.0)-0.5)); c.rgb = mix(c.rgb, c.rgb*(0.55+0.75*dm), vi); }
                if (vt > 15.5 && vt < 16.5 && vi > 0.01) c.rgb *= mix(1.0, 1.0 - step(0.45, sin(vtm*18.0))*0.88, vi);
                if (uVignette > 0.005) c.rgb *= (1.0 - smoothstep(0.35, 1.05, distance(vLayerUv, vec2(0.5))*1.414)*uVignette*0.85);
                if (uLutOn > 0.5) c.rgb = mix(c.rgb, sampleLut3D(clamp(c.rgb, 0.0, 1.0)), clamp(uLutIntensity, 0.0, 1.0));
                if (uColorTint.a > 0.005) c.rgb = mix(c.rgb, clamp(c.rgb*uColorTint.rgb*1.15 + uColorTint.rgb*0.25, 0.0, 1.0), uColorTint.a);
                c.rgb = clamp(c.rgb, 0.0, 1.0);
                if (uAiMaskOn > 0.5) {
                    float rawSeg = texture2D(uAiMaskTex, clamp(vLayerUv, 0.0, 1.0)).a;
                    float segSoft = clamp(uAiMaskFeather, 0.005, 0.45);
                    float segThr = clamp(uAiMaskThreshold, 0.05, 0.95);
                    float sa = smoothstep(max(0.0, segThr - segSoft), min(1.0, segThr + segSoft), rawSeg);
                    if (uAiMaskInvert > 0.5) sa = 1.0 - sa;
                    if (uChromaSpill > 0.005 && sa > 0.005 && sa < 0.96) {
                        float avgL = dot(c.rgb, vec3(0.299, 0.587, 0.114));
                        float edgeDeFringe = clamp(uChromaSpill * (1.0 - sa) * 0.85, 0.0, 0.92);
                        c.rgb = mix(c.rgb, vec3(avgL), edgeDeFringe);
                    }
                    c.a *= sa;
                }
                if (uMaskType > 0.5) {
                    vec2 cent = vLayerUv - vec2(0.5 + uMaskRect.x, 0.5 + uMaskRect.y);
                    float cs = cos(-uMaskRot); float sn = sin(-uMaskRot);
                    vec2 mp = vec2(cent.x*cs - cent.y*sn, cent.x*sn + cent.y*cs) / max(vec2(0.02), uMaskRect.zw*0.5);
                    float sd = 0.0;
                    if (uMaskType < 1.5) { vec2 mq = abs(mp)-1.0; sd = max(mq.x, mq.y); }
                    else if (uMaskType < 2.5) sd = length(mp)-1.0;
                    else if (uMaskType < 3.5) sd = mp.y;
                    else if (uMaskType < 4.5) sd = abs(mp.y)-1.0;
                    else { float ang = atan(mp.y, mp.x); sd = length(mp) - (0.68 + 0.30*cos(5.0*ang+1.5708)); }
                    float fth = max(0.004, uMaskFeather*2.0);
                    float ma = 1.0 - smoothstep(-fth, fth, sd);
                    if (uMaskInvert > 0.5) ma = 1.0 - ma;
                    c.a *= ma;
                }
                if (uWipe.x > 0.5) {
                    float p = clamp(uWipe.y, 0.0, 1.0); float sft = 0.03;
                    if (uWipe.x < 1.5) c.a *= 1.0 - smoothstep(mix(-sft,1.0+sft,p)-sft, mix(-sft,1.0+sft,p)+sft, vLayerUv.x);
                    else if (uWipe.x < 2.5) c.a *= smoothstep(mix(1.0+sft,-sft,p)-sft, mix(1.0+sft,-sft,p)+sft, vLayerUv.x);
                    else if (uWipe.x < 3.5) c.a *= smoothstep(mix(1.0+sft,-sft,p)-sft, mix(1.0+sft,-sft,p)+sft, vLayerUv.y);
                    else if (uWipe.x < 4.5) c.a *= 1.0 - smoothstep(mix(-sft,1.0+sft,p)-sft, mix(-sft,1.0+sft,p)+sft, vLayerUv.y);
                    else c.a *= 1.0 - smoothstep(mix(-sft,0.72+sft,p)-sft, mix(-sft,0.72+sft,p)+sft, distance(vLayerUv, vec2(0.5)));
                }
                float oa = c.a * uAlpha;
                if (uPremul > 0.5) c.rgb *= oa;
                gl_FragColor = vec4(c.rgb, oa);
            }
        """.trimIndent()
        val vS = GLES20.glCreateShader(GLES20.GL_VERTEX_SHADER).also { GLES20.glShaderSource(it, vs); GLES20.glCompileShader(it) }
        val fS = GLES20.glCreateShader(GLES20.GL_FRAGMENT_SHADER).also { GLES20.glShaderSource(it, fs); GLES20.glCompileShader(it) }
        val prog = GLES20.glCreateProgram()
        GLES20.glAttachShader(prog, vS); GLES20.glAttachShader(prog, fS)
        GLES20.glLinkProgram(prog)
        GLES20.glDeleteShader(vS); GLES20.glDeleteShader(fS)
        return prog
    }

    fun release() {
        for (d in videoDecoders.values) d.release()
        videoDecoders.clear()
        val tids = (imageTextures.values + uploadedTextures.values.map { it.texId } + lutTextures.values.map { it.texId } +
            aiMaskTextures.values.map { it.second } + listOf(fxTexA, fxTexB, sceneTexA, sceneTexB)).filter { it != 0 }.toIntArray()
        if (tids.isNotEmpty()) try { GLES20.glDeleteTextures(tids.size, tids, 0) } catch (_: Exception) {}
        val fbos = intArrayOf(fxFboA, fxFboB, sceneFboA, sceneFboB).filter { it != 0 }.toIntArray()
        if (fbos.isNotEmpty()) try { GLES20.glDeleteFramebuffers(fbos.size, fbos, 0) } catch (_: Exception) {}
        if (oesProgram != 0) try { GLES20.glDeleteProgram(oesProgram) } catch (_: Exception) {}
        if (tex2dProgram != 0) try { GLES20.glDeleteProgram(tex2dProgram) } catch (_: Exception) {}
        synchronized(pendingTexUploads) {
            for (p in pendingTexUploads.values) if (!p.second.isRecycled) p.second.recycle()
            pendingTexUploads.clear()
        }
        synchronized(pendingLutUploads) {
            for (p in pendingLutUploads.values) if (!p.second.isRecycled) p.second.recycle()
            pendingLutUploads.clear()
        }
        if (eglDisplay !== EGL14.EGL_NO_DISPLAY) {
            EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
            if (eglSurface !== EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, eglSurface)
            if (eglContext !== EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(eglDisplay, eglContext)
            EGL14.eglReleaseThread()
            EGL14.eglTerminate(eglDisplay)
        }
        encoderSurface.release()
        eglDisplay = EGL14.EGL_NO_DISPLAY
        eglContext = EGL14.EGL_NO_CONTEXT
        eglSurface = EGL14.EGL_NO_SURFACE
        try { callbackThread.quitSafely() } catch (_: Exception) {}
    }
}
