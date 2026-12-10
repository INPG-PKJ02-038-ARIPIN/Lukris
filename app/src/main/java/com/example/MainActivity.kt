package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaMetadataRetriever
import android.media.MediaRecorder
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Debug
import android.os.HardwarePropertiesManager
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import android.widget.FrameLayout
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.SimpleDateFormat
import java.util.ArrayDeque
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

object NativeRuntimeLogStore {
    private const val MAX_LOGS = 260
    private val entries = ArrayDeque<JSONObject>()
    private val lock = Any()
    private val clockFmt = SimpleDateFormat("HH:mm:ss", Locale.US)

    fun log(cat: String, level: String, msg: String, source: String = "Native") {
        val clean = msg.trim()
        if (clean.isEmpty()) return
        val now = System.currentTimeMillis()
        synchronized(lock) {
            val obj = JSONObject().apply {
                put("ts", now)
                put("clock", clockFmt.format(Date(now)))
                put("cat", cat)
                put("level", level)
                put("source", source)
                put("msg", clean)
            }
            entries.addFirst(obj)
            while (entries.size > MAX_LOGS) {
                entries.removeLast()
            }
        }
    }

    fun toJsonArrayString(): String {
        val arr = JSONArray()
        synchronized(lock) {
            for (item in entries) {
                arr.put(item)
            }
        }
        return arr.toString()
    }

    fun clear() {
        synchronized(lock) {
            entries.clear()
        }
    }
}

class MainActivity : ComponentActivity() {

    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var storageHelper: MediaStorageHelper
    private lateinit var projectFolderSync: ProjectFolderSyncHelper
    private lateinit var audioLibraryManager: AudioLibraryManager
    private lateinit var stickerLibraryManager: StickerLibraryManager
    private lateinit var pixabayLibraryManager: PixabayLibraryManager
    private lateinit var mp4Exporter: NativeMp4Exporter
    private lateinit var videoProxyWorker: VideoProxyWorker
    private lateinit var nativeVideoAnalyzer: NativeVideoAnalyzer
    private lateinit var nativeAudioProcessor: NativeAudioProcessor
    private lateinit var nativeAudioPlayer: NativeAudioPreviewPlayer
    private lateinit var nativeAiProcessor: NativeAiProcessor
    private var webView: WebView? = null
    private var nativeGpuPreview: NativeGpuPreviewView? = null
    private var pendingJsonToExport: String? = null
    private var pendingDiagnosticToExport: String? = null
    private var selectedExportUri: Uri? = null
    private var selectedExportDisplayName: String = ""
    private var pendingInternalSavePath: String? = null
    private var pendingRelocateExpectedJson: String? = null
    private var pendingMicPurpose: String = "voiceover"
    private var pendingSpeechLang: String = "id-ID"
    private val isRecordingVoiceover = AtomicBoolean(false)
    private var voiceoverJob: Job? = null
    private var textToSpeech: TextToSpeech? = null

    private fun resolveConfiguredPixabayApiKey(): String {
        if (::pixabayLibraryManager.isInitialized) {
            val savedCustom = pixabayLibraryManager.getSavedCustomApiKey()
            if (PixabayLibraryManager.isValidApiKey(savedCustom)) return savedCustom
        }
        val fromSecretsFile = PixabayLibraryManager.sanitizeApiKey(BuildConfig.PIXABAY_API_KEY)
        if (PixabayLibraryManager.isValidApiKey(fromSecretsFile)) return fromSecretsFile
        val fromEnv = PixabayLibraryManager.sanitizeApiKey(BuildConfig.PIXABAY_API_KEY_ENV)
        return if (PixabayLibraryManager.isValidApiKey(fromEnv)) fromEnv else ""
    }
    @Volatile
    private var ttsReady: Boolean = false
    private var isFullviewMode by mutableStateOf(false)
    private var rootBackdropColor by mutableStateOf(ComposeColor(0xFF0B0E14))
    private var isInitialWebReady by mutableStateOf(false)
    @Volatile
    private var isActivityPaused: Boolean = false
    private val pendingJsLock = Any()
    private val pendingJsScripts = ArrayList<String>()
    private val audioDecodeLock = Any()
    private var prevSysCpuTotal: Long = -1L
    private var prevSysCpuIdle: Long = -1L
    private var prevProcCpuMs: Long = -1L
    private var prevProcWallMs: Long = -1L
    @Volatile
    private var lastTrimMemoryLevel: Int = 0
    @Volatile
    private var lastTrimMemoryAtMs: Long = 0L

    private val requestMicPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            if (pendingMicPurpose == "speech") {
                if (::nativeAiProcessor.isInitialized) {
                    nativeAiProcessor.startSpeechRecognition(pendingSpeechLang)
                }
            } else {
                beginVoiceoverRecording()
            }
        } else {
            if (pendingMicPurpose == "speech") {
                evalJs("window.__mfNative && window.__mfNative.onSpeechCaptionEvent && window.__mfNative.onSpeechCaptionEvent('error', {message:'Microphone permission denied'});")
            } else {
                evalJs("window.__mfNative && window.__mfNative.onVoiceoverState && window.__mfNative.onVoiceoverState('denied', 'Microphone permission denied');")
            }
        }
    }

    private val pickVisualMediaLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            importPickedUris(uris, null)
        } else {
            NativeRuntimeLogStore.log("import", "info", "Pemilihan visual dibatalkan pengguna", "MainActivity")
            evalJs("window.__mfNative && window.__mfNative.onMediaImportCancelled && window.__mfNative.onMediaImportCancelled();")
        }
    }

    private val pickAudioLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            importPickedUris(uris, "audio")
        } else {
            NativeRuntimeLogStore.log("import", "info", "Pemilihan audio dibatalkan pengguna", "MainActivity")
            evalJs("window.__mfNative && window.__mfNative.onMediaImportCancelled && window.__mfNative.onMediaImportCancelled();")
        }
    }

    private val pickAnyMediaLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            importPickedUris(uris, null)
        } else {
            NativeRuntimeLogStore.log("import", "info", "Pemilihan media dibatalkan pengguna", "MainActivity")
            evalJs("window.__mfNative && window.__mfNative.onMediaImportCancelled && window.__mfNative.onMediaImportCancelled();")
        }
    }

    private val pickModel3DLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            importPickedUris(uris, "model3d")
        } else {
            NativeRuntimeLogStore.log("import", "info", "Pemilihan model 3D dibatalkan pengguna", "MainActivity")
            evalJs("window.__mfNative && window.__mfNative.onMediaImportCancelled && window.__mfNative.onMediaImportCancelled();")
        }
    }

    private val pickFontLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            ioScope.launch {
                val fontObj = withContext(Dispatchers.IO) { storageHelper.importFontUri(uri) }
                if (fontObj != null) {
                    val literal = fontObj.toString()
                    evalJs("window.__mfNative && window.__mfNative.onFontImported($literal);")
                }
            }
        }
    }

    private val openProjectJsonLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            ioScope.launch {
                val jsonText = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                }
                if (!jsonText.isNullOrBlank()) {
                    val encoded = JSONObject.quote(jsonText)
                    evalJs("window.__mfNative && window.__mfNative.onProjectJsonImported($encoded);")
                }
            }
        }
    }

    private val pickLukrisFolderLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { uri ->
        if (uri != null) {
            ioScope.launch {
                val granted = withContext(Dispatchers.IO) {
                    projectFolderSync.persistSafTreeUri(uri)
                }
                val payload = withContext(Dispatchers.IO) {
                    projectFolderSync.scanAndRestoreExternalProjects()
                }
                val literal = payload.toString()
                evalJs("window.__mfNative && window.__mfNative.onLukrisFolderAccessChanged && window.__mfNative.onLukrisFolderAccessChanged($granted);")
                evalJs("window.__mfNative && window.__mfNative.onExternalProjectsSynced && window.__mfNative.onExternalProjectsSynced($literal);")
            }
        } else {
            val hasAccess = projectFolderSync.hasReadableExternalAccess()
            evalJs("window.__mfNative && window.__mfNative.onLukrisFolderAccessChanged && window.__mfNative.onLukrisFolderAccessChanged($hasAccess);")
        }
    }

    private val relocateMissingMediaLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        val expectedJson = pendingRelocateExpectedJson ?: "{}"
        pendingRelocateExpectedJson = null
        if (uri != null) {
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    storageHelper.probeAndCompareRelocatedUri(uri, expectedJson)
                }
                val literal = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onRelocateMediaProbed && window.__mfNative.onRelocateMediaProbed($literal);")
            }
        } else {
            evalJs("window.__mfNative && window.__mfNative.onRelocateMediaCancelled && window.__mfNative.onRelocateMediaCancelled();")
        }
    }

    private val createProjectJsonLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        val payload = pendingJsonToExport ?: return@registerForActivityResult
        pendingJsonToExport = null
        if (uri != null) {
            ioScope.launch(Dispatchers.IO) {
                contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(payload) }
                withContext(Dispatchers.Main) {
                    evalJs("window.__mfNative && window.__mfNative.onProjectJsonExported(true);")
                }
            }
        }
    }

    private val createDiagnosticReportLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("text/plain")
    ) { uri ->
        val payload = pendingDiagnosticToExport ?: return@registerForActivityResult
        pendingDiagnosticToExport = null
        if (uri != null) {
            ioScope.launch(Dispatchers.IO) {
                var ok = false
                try {
                    contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(payload) }
                    ok = true
                } catch (_: Exception) {}
                withContext(Dispatchers.Main) {
                    evalJs("window.__mfNative && window.__mfNative.onDiagnosticReportExported && window.__mfNative.onDiagnosticReportExported($ok);")
                }
            }
        } else {
            evalJs("window.__mfNative && window.__mfNative.onDiagnosticReportExported && window.__mfNative.onDiagnosticReportExported(false);")
        }
    }

    private val pickExportLocationLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("video/mp4")
    ) { uri ->
        if (uri != null) {
            val prev = selectedExportUri
            if (prev != null && prev != uri) {
                try { DocumentsContract.deleteDocument(contentResolver, prev) } catch (_: Exception) {}
            }
            selectedExportUri = uri
            val name = queryDisplayName(uri)
            selectedExportDisplayName = name
            val payload = JSONObject().apply {
                put("uri", uri.toString())
                put("displayName", name)
            }.toString()
            evalJs("window.__mfNative && window.__mfNative.onExportLocationPicked && window.__mfNative.onExportLocationPicked($payload);")
        }
    }

    private val saveExportedAsLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("video/mp4")
    ) { uri ->
        val srcPath = pendingInternalSavePath
        pendingInternalSavePath = null
        if (uri == null || srcPath.isNullOrBlank()) return@registerForActivityResult
        ioScope.launch(Dispatchers.IO) {
            var ok = false
            var errMsg = ""
            try {
                val srcFile = File(srcPath)
                if (srcFile.exists()) {
                    contentResolver.openOutputStream(uri, "wt")?.use { out ->
                        FileInputStream(srcFile).use { inp ->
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
                    }
                    ok = true
                } else {
                    errMsg = "Exported file missing"
                }
            } catch (e: Exception) {
                errMsg = e.message ?: "Save failed"
            }
            val displayName = queryDisplayName(uri)
            val payload = JSONObject().apply {
                put("ok", ok)
                put("uri", uri.toString())
                put("displayName", displayName)
                put("error", errMsg)
            }.toString()
            withContext(Dispatchers.Main) {
                evalJs("window.__mfNative && window.__mfNative.onExportSavedToLocation && window.__mfNative.onExportSavedToLocation($payload);")
            }
        }
    }

    private fun queryDisplayName(uri: Uri): String {
        var result = ""
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) result = cursor.getString(idx) ?: ""
                }
            }
        } catch (_: Exception) {}
        return result.ifBlank { uri.lastPathSegment?.substringAfterLast('/') ?: "LUKRIS_STUDIO_Export.mp4" }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED)

        storageHelper = MediaStorageHelper(applicationContext)
        projectFolderSync = ProjectFolderSyncHelper(applicationContext, storageHelper)
        audioLibraryManager = AudioLibraryManager(applicationContext, storageHelper)
        stickerLibraryManager = StickerLibraryManager(applicationContext, storageHelper)
        pixabayLibraryManager = PixabayLibraryManager(applicationContext, storageHelper) {
            resolveConfiguredPixabayApiKey()
        }
        ioScope.launch(Dispatchers.IO) {
            projectFolderSync.ensureLukrisFolderExists()
        }
        nativeAudioProcessor = NativeAudioProcessor(applicationContext, storageHelper.mediaDir)
        nativeAudioPlayer = NativeAudioPreviewPlayer(storageHelper.mediaDir)
        nativeAiProcessor = NativeAiProcessor(
            context = applicationContext,
            mediaDir = storageHelper.mediaDir,
            onSpeechEvent = { type, payload ->
                val tLit = JSONObject.quote(type)
                val pLit = payload.toString()
                evalJs("window.__mfNative && window.__mfNative.onSpeechCaptionEvent && window.__mfNative.onSpeechCaptionEvent($tLit, $pLit);")
            }
        )
        NativeRuntimeLogStore.log("lifecycle", "info", "Aplikasi LUKRIS Studio dimulai (SDK ${Build.VERSION.SDK_INT})", "MainActivity")
        mp4Exporter = NativeMp4Exporter(applicationContext, storageHelper.exportsDir, storageHelper.mediaDir).apply {
            setAiProcessor(nativeAiProcessor)
        }
        videoProxyWorker = VideoProxyWorker(
            mediaDir = storageHelper.mediaDir,
            onProxyReady = { _, proxyInfo ->
                val literal = proxyInfo.toString()
                NativeRuntimeLogStore.log("proxy", "ok", "Proxy video selesai: ${proxyInfo.optString("proxyFileName")}", "VideoProxyWorker")
                evalJs("window.__mfNative && window.__mfNative.onMediaProxyReady && window.__mfNative.onMediaProxyReady($literal);")
            },
            onStatusChanged = { statusJson ->
                val literal = statusJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onProxyWorkerStatus && window.__mfNative.onProxyWorkerStatus($literal);")
            },
            onProxyProgress = { mediaId, progressPct ->
                val idLit = JSONObject.quote(mediaId)
                evalJs("window.__mfNative && window.__mfNative.onMediaProxyProgress && window.__mfNative.onMediaProxyProgress($idLit, $progressPct);")
            },
            onProxyError = { mediaId, errMsg ->
                val idLit = JSONObject.quote(mediaId)
                val msgLit = JSONObject.quote(errMsg)
                evalJs("window.__mfNative && window.__mfNative.onMediaProxyError && window.__mfNative.onMediaProxyError($idLit, $msgLit);")
            }
        )
        nativeVideoAnalyzer = NativeVideoAnalyzer(
            mediaDir = storageHelper.mediaDir,
            proxyWorker = videoProxyWorker,
            onProgress = { jobId, progress ->
                val idLit = JSONObject.quote(jobId)
                val pLit = progress.toString()
                evalJs("window.__mfNative && window.__mfNative.onAnalysisProgress && window.__mfNative.onAnalysisProgress($idLit, $pLit);")
            },
            onComplete = { jobId, payload ->
                val idLit = JSONObject.quote(jobId)
                val dataLit = payload.toString()
                evalJs("window.__mfNative && window.__mfNative.onAnalysisComplete && window.__mfNative.onAnalysisComplete($idLit, $dataLit);")
            },
            onError = { jobId, errMsg ->
                val idLit = JSONObject.quote(jobId)
                val errLit = JSONObject.quote(errMsg)
                evalJs("window.__mfNative && window.__mfNative.onAnalysisError && window.__mfNative.onAnalysisError($idLit, $errLit);")
            }
        )

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView?.evaluateJavascript(
                    "(function(){ return window.__mfNative && window.__mfNative.handleBack ? window.__mfNative.handleBack() : false; })()"
                ) { handled ->
                    if (handled != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        setContent {
            LaunchedEffect(Unit) {
                kotlinx.coroutines.delay(6000L)
                if (!isInitialWebReady) {
                    isInitialWebReady = true
                }
            }
            val baseModifier = Modifier
                .fillMaxSize()
                .background(if (isFullviewMode) ComposeColor.Black else rootBackdropColor)
            val rootModifier = if (isFullviewMode) {
                baseModifier
            } else {
                baseModifier.windowInsetsPadding(WindowInsets.safeDrawing)
            }
            Box(modifier = Modifier.fillMaxSize().background(ComposeColor(0xFF0B0E14))) {
                Box(modifier = rootModifier) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        val container = FrameLayout(ctx).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                        }

                        val gpuView = NativeGpuPreviewView(ctx, storageHelper.mediaDir).apply {
                            layoutParams = FrameLayout.LayoutParams(0, 0)
                            setAiProcessor(nativeAiProcessor)
                        }
                        nativeGpuPreview = gpuView
                        container.addView(gpuView)

                        val wv = WebView(ctx).apply {
                            layoutParams = FrameLayout.LayoutParams(
                                FrameLayout.LayoutParams.MATCH_PARENT,
                                FrameLayout.LayoutParams.MATCH_PARENT
                            )
                            setBackgroundColor(Color.parseColor("#0B0E14"))
                            setLayerType(View.LAYER_TYPE_HARDWARE, null)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)
                            }
                            settings.apply {
                                javaScriptEnabled = true
                                domStorageEnabled = true
                                databaseEnabled = true
                                cacheMode = WebSettings.LOAD_NO_CACHE
                                mediaPlaybackRequiresUserGesture = false
                                allowFileAccess = false
                                allowContentAccess = false
                                builtInZoomControls = false
                                displayZoomControls = false
                                useWideViewPort = true
                                loadWithOverviewMode = true
                                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            }
                            clearStaleWebCacheIfUpdated(ctx, this)
                            addJavascriptInterface(MotionFlowBridge(), "AndroidBridge")

                            webViewClient = object : WebViewClient() {
                                override fun shouldInterceptRequest(
                                    view: WebView?,
                                    request: WebResourceRequest?
                                ): WebResourceResponse? {
                                    if (request == null) return null
                                    return storageHelper.interceptRequest(request)
                                }

                                override fun shouldOverrideUrlLoading(
                                    view: WebView?,
                                    request: WebResourceRequest?
                                ): Boolean {
                                    val host = request?.url?.host ?: return false
                                    return host != MediaStorageHelper.APP_HOST
                                }

                                override fun onPageFinished(view: WebView?, url: String?) {
                                    super.onPageFinished(view, url)
                                    if (isInitialWebReady) return
                                    val reveal = {
                                        view?.postDelayed({
                                            runOnUiThread { isInitialWebReady = true }
                                        }, 120L) ?: runOnUiThread { isInitialWebReady = true }
                                    }
                                    if (view != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                                        view.postVisualStateCallback(
                                            1L,
                                            object : WebView.VisualStateCallback() {
                                                override fun onComplete(requestId: Long) {
                                                    reveal()
                                                }
                                            }
                                        )
                                    } else {
                                        reveal()
                                    }
                                }
                            }

                            webChromeClient = object : WebChromeClient() {
                                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                                    if (consoleMessage != null) {
                                        val lvl = when (consoleMessage.messageLevel()) {
                                            ConsoleMessage.MessageLevel.ERROR -> "error"
                                            ConsoleMessage.MessageLevel.WARNING -> "warn"
                                            else -> "info"
                                        }
                                        val src = consoleMessage.sourceId()?.substringAfterLast('/') ?: "WebView"
                                        NativeRuntimeLogStore.log(
                                            "webview",
                                            lvl,
                                            "${consoleMessage.message()} (${src}:${consoleMessage.lineNumber()})",
                                            "WebView"
                                        )
                                    }
                                    return super.onConsoleMessage(consoleMessage)
                                }
                            }

                            webView = this
                            val launchStamp = runCatching {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                    ctx.packageManager.getPackageInfo(
                                        ctx.packageName,
                                        PackageManager.PackageInfoFlags.of(0)
                                    ).lastUpdateTime
                                } else {
                                    @Suppress("DEPRECATION")
                                    ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime
                                }
                            }.getOrDefault(0L)
                            loadUrl("${MediaStorageHelper.BASE_URL}?v=$launchStamp")
                        }
                        container.addView(wv)
                        container
                    }
                )
                }

                AnimatedVisibility(
                    visible = !isInitialWebReady,
                    exit = fadeOut(animationSpec = tween(durationMillis = 260))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(ComposeColor(0xFF0B0E14))
                            .testTag("launch_splash_overlay"),
                        contentAlignment = Alignment.Center
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.ic_lukris_fg),
                            contentDescription = stringResource(id = R.string.splash_logo_cd),
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.size(112.dp)
                        )
                        Column(
                            modifier = Modifier.fillMaxSize(),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center
                        ) {
                            Spacer(modifier = Modifier.height(176.dp))
                            CircularProgressIndicator(
                                modifier = Modifier
                                    .size(28.dp)
                                    .testTag("launch_splash_spinner"),
                                color = ComposeColor(0xFFE2E8F0),
                                trackColor = ComposeColor(0x26FFFFFF),
                                strokeWidth = 2.5.dp
                            )
                        }
                    }
                }
            }
        }
    }

    private fun clearStaleWebCacheIfUpdated(context: android.content.Context, view: WebView) {
        try {
            val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo(
                    context.packageName,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(context.packageName, 0)
            }
            val stamp = "${pkgInfo.lastUpdateTime}_${pkgInfo.longVersionCode}"
            val prefs = context.getSharedPreferences("lukris_webview_meta", MODE_PRIVATE)
            if (prefs.getString("apk_stamp", null) != stamp) {
                view.clearCache(true)
                prefs.edit().putString("apk_stamp", stamp).apply()
            }
        } catch (_: Exception) {
            try { view.clearCache(false) } catch (_: Exception) {}
        }
    }

    private fun importPickedUris(uris: List<Uri>, forcedCategory: String?) {
        NativeRuntimeLogStore.log("import", "info", "Memulai referensi langsung ${uris.size} file media (tanpa duplikasi)", "MainActivity")
        evalJs("window.__mfNative && window.__mfNative.onMediaImportStarted && window.__mfNative.onMediaImportStarted(${uris.size});")
        ioScope.launch {
            val totalFiles = uris.size.coerceAtLeast(1)
            val probes = withContext(Dispatchers.IO) {
                uris.map { uri -> storageHelper.probeUriQuick(uri, forcedCategory) }
            }
            val queuedArr = JSONArray().apply {
                for (p in probes) {
                    put(JSONObject().apply {
                        put("id", p.id)
                        put("name", p.name)
                        put("type", p.type)
                        put("sizeBytes", p.sizeBytes)
                    })
                }
            }
            evalJs("window.__mfNative && window.__mfNative.onMediaImportQueued && window.__mfNative.onMediaImportQueued(${queuedArr.toString()});")

            var successCount = 0
            var lastErrorText: String? = null
            withContext(Dispatchers.IO) {
                for ((idx, uri) in uris.withIndex()) {
                    val probe = probes[idx]
                    val idLit = JSONObject.quote(probe.id)
                    val isVideoProbe = probe.type == "video"
                    var itemFailureReason: String? = null
                    try {
                        val importedObj = storageHelper.referenceUri(
                            uri = uri,
                            forcedCategory = forcedCategory,
                            preAssignedId = probe.id,
                            registerImmediately = true,
                            onProgress = { doneBytes, totalBytes ->
                                val frac = if (totalBytes > 0L) (doneBytes.toDouble() / totalBytes.toDouble()).coerceIn(0.0, 1.0) else 1.0
                                val overallPct = (((idx.toDouble() + frac) / totalFiles.toDouble()) * 100.0).toInt().coerceIn(0, 99)
                                evalJs("window.__mfNative && window.__mfNative.onMediaImportProgress && window.__mfNative.onMediaImportProgress(${idx + 1}, $totalFiles, $overallPct);")
                            },
                            onStageProgress = { stagePct, stageName ->
                                val scaledPct = if (isVideoProbe) {
                                    (stagePct * 0.25).toInt().coerceIn(0, 25)
                                } else {
                                    stagePct.coerceIn(0, 99)
                                }
                                val stageLit = JSONObject.quote(stageName)
                                evalJs("window.__mfNative && window.__mfNative.onMediaImportItemProgress && window.__mfNative.onMediaImportItemProgress($idLit, $scaledPct, $stageLit);")
                            },
                            onFailureReason = { reason ->
                                itemFailureReason = reason
                            }
                        )
                        if (importedObj != null) {
                            successCount++
                            val mediaType = importedObj.optString("type", probe.type)
                            val proxyStatus = if (mediaType == "video" && ::videoProxyWorker.isInitialized) {
                                val mediaId = importedObj.optString("id", probe.id).trim()
                                val fileName = importedObj.optString("fileName", "").trim()
                                val reusableProxy = storageHelper.findExactReusableProxy(
                                    excludeMediaId = mediaId,
                                    name = importedObj.optString("name", probe.name),
                                    sourceUri = importedObj.optString("sourceUri", ""),
                                    sourcePath = importedObj.optString("sourcePath", ""),
                                    displayPath = importedObj.optString("displayPath", ""),
                                    sizeBytes = importedObj.optLong("sizeBytes", 0L),
                                    lastModified = importedObj.optLong("lastModified", 0L),
                                    fileFingerprint = importedObj.optString("fileFingerprint", ""),
                                    width = importedObj.optInt("width", 0),
                                    height = importedObj.optInt("height", 0),
                                    durationMs = importedObj.optLong("durationMs", 0L)
                                )
                                val reusedInfo = if (mediaId.isNotEmpty() && !reusableProxy.isNullOrBlank()) {
                                    videoProxyWorker.reuseExistingProxy(
                                        mediaId = mediaId,
                                        existingProxyName = reusableProxy,
                                        rawWidth = importedObj.optInt("width", 0),
                                        rawHeight = importedObj.optInt("height", 0)
                                    )
                                } else null
                                if (reusedInfo != null) {
                                    importedObj.put("proxyFileName", reusedInfo.optString("proxyFileName"))
                                    importedObj.put("proxyUrl", reusedInfo.optString("proxyUrl"))
                                    importedObj.put("proxyWidth", reusedInfo.optInt("proxyWidth"))
                                    importedObj.put("proxyHeight", reusedInfo.optInt("proxyHeight"))
                                    importedObj.put("proxySizeBytes", reusedInfo.optLong("proxySizeBytes"))
                                    importedObj.put("proxyHwAccelerated", reusedInfo.optBoolean("proxyHwAccelerated"))
                                    NativeRuntimeLogStore.log("proxy", "info", "Memakai ulang proxy identik: $reusableProxy untuk $mediaId", "MainActivity")
                                    "ready"
                                } else if (mediaId.isNotEmpty() && fileName.isNotEmpty()) {
                                    videoProxyWorker.enqueue(
                                        VideoProxyWorker.ProxyJob(
                                            mediaId = mediaId,
                                            fileName = fileName,
                                            width = importedObj.optInt("width", 0),
                                            height = importedObj.optInt("height", 0),
                                            durationMs = importedObj.optLong("durationMs", 0L)
                                        )
                                    )
                                } else {
                                    "skipped"
                                }
                            } else if (mediaType == "video") {
                                "skipped"
                            } else {
                                "none"
                            }
                            importedObj.put("proxyStatus", proxyStatus)
                            val itemLit = importedObj.toString()
                            evalJs("window.__mfNative && window.__mfNative.onMediaItemReady && window.__mfNative.onMediaItemReady($itemLit);")
                        } else {
                            lastErrorText = itemFailureReason ?: "Gagal membaca ${probe.name}"
                            val errLit = JSONObject.quote(lastErrorText)
                            evalJs("window.__mfNative && window.__mfNative.onMediaImportItemError && window.__mfNative.onMediaImportItemError($idLit, $errLit);")
                        }
                    } catch (t: Throwable) {
                        lastErrorText = itemFailureReason ?: t.message?.takeIf { it.isNotBlank() } ?: "Gagal membaca file (${t.javaClass.simpleName})"
                        NativeRuntimeLogStore.log("import", "error", "Exception referensi URI: $lastErrorText", "MainActivity")
                        val errLit = JSONObject.quote(lastErrorText)
                        evalJs("window.__mfNative && window.__mfNative.onMediaImportItemError && window.__mfNative.onMediaImportItemError($idLit, $errLit);")
                    }
                }
            }
            if (successCount > 0) {
                evalJs("window.__mfNative && window.__mfNative.onMediaImportProgress && window.__mfNative.onMediaImportProgress($totalFiles, $totalFiles, 100);")
            } else {
                val msgLit = JSONObject.quote(lastErrorText ?: "Tidak ada media yang dapat dibaca")
                evalJs("window.__mfNative && window.__mfNative.onMediaImportError && window.__mfNative.onMediaImportError($msgLit);")
            }
        }
    }

    private fun enqueueHdVideosFromJsonArray(arr: JSONArray) {
        if (!::videoProxyWorker.isInitialized) return
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("type") != "video") continue
            val mediaId = obj.optString("id", "").trim()
            val fileName = obj.optString("fileName", "").trim()
            val width = obj.optInt("width", 0)
            val height = obj.optInt("height", 0)
            val durationMs = obj.optLong("durationMs", 0L)
            if (mediaId.isNotEmpty() && fileName.isNotEmpty()) {
                val reusableProxy = storageHelper.findExactReusableProxy(
                    excludeMediaId = mediaId,
                    name = obj.optString("name", ""),
                    sourceUri = obj.optString("sourceUri", ""),
                    sourcePath = obj.optString("sourcePath", ""),
                    displayPath = obj.optString("displayPath", ""),
                    sizeBytes = obj.optLong("sizeBytes", 0L),
                    lastModified = obj.optLong("lastModified", 0L),
                    fileFingerprint = obj.optString("fileFingerprint", ""),
                    width = width,
                    height = height,
                    durationMs = durationMs
                )
                val reused = if (!reusableProxy.isNullOrBlank()) {
                    videoProxyWorker.reuseExistingProxy(mediaId, reusableProxy, width, height)
                } else null
                if (reused == null) {
                    videoProxyWorker.enqueue(
                        VideoProxyWorker.ProxyJob(
                            mediaId = mediaId,
                            fileName = fileName,
                            width = width,
                            height = height,
                            durationMs = durationMs
                        )
                    )
                }
            }
        }
    }

    private fun evalJs(script: String) {
        runOnUiThread {
            val wv = webView ?: return@runOnUiThread
            if (isActivityPaused) {
                synchronized(pendingJsLock) {
                    pendingJsScripts.add(script)
                }
                wv.postDelayed({ flushPendingJsScripts() }, 450L)
            } else {
                wv.evaluateJavascript(script, null)
            }
        }
    }

    private fun flushPendingJsScripts() {
        val wv = webView ?: return
        val toRun: List<String> = synchronized(pendingJsLock) {
            if (pendingJsScripts.isEmpty()) return
            pendingJsScripts.toList().also { pendingJsScripts.clear() }
        }
        for (s in toRun) {
            try {
                wv.evaluateJavascript(s, null)
            } catch (_: Exception) {}
        }
    }

    private fun beginVoiceoverRecording() {
        if (!isRecordingVoiceover.compareAndSet(false, true)) return
        evalJs("window.__mfNative && window.__mfNative.onVoiceoverState && window.__mfNative.onVoiceoverState('recording', 'Recording voiceover...');")
        voiceoverJob = ioScope.launch(Dispatchers.IO) {
            val id = UUID.randomUUID().toString().replace("-", "").take(12)
            val fileName = "vo_${id}.wav"
            val outFile = File(storageHelper.mediaDir, fileName)
            val sampleRate = 44100
            val channelConfig = AudioFormat.CHANNEL_IN_MONO
            val encoding = AudioFormat.ENCODING_PCM_16BIT
            val minBuf = AudioRecord.getMinBufferSize(sampleRate, channelConfig, encoding).coerceAtLeast(4096)
            var recorder: AudioRecord? = null
            var dataBytes = 0L

            try {
                @SuppressLint("MissingPermission")
                val rec = AudioRecord(MediaRecorder.AudioSource.MIC, sampleRate, channelConfig, encoding, minBuf * 2)
                if (rec.state != AudioRecord.STATE_INITIALIZED) {
                    rec.release()
                    throw IllegalStateException("Microphone AudioRecord initialization failed")
                }
                recorder = rec
                RandomAccessFile(outFile, "rw").use { raf ->
                    raf.setLength(0)
                    raf.write(ByteArray(44)) // reserve WAV header
                    val buf = ByteArray(minBuf)
                    rec.startRecording()
                    while (isRecordingVoiceover.get()) {
                        val read = rec.read(buf, 0, buf.size)
                        if (read > 0) {
                            raf.write(buf, 0, read)
                            dataBytes += read
                        }
                    }
                    try { rec.stop() } catch (_: Exception) {}
                    writeWavHeader(raf, dataBytes, sampleRate, 1, 16)
                }

                if (dataBytes > 0L) {
                    val durationMs = ((dataBytes * 1000L) / (sampleRate * 2L)).coerceAtLeast(300L)
                    val item = JSONObject().apply {
                        put("id", id)
                        put("name", "Voiceover_${id.take(4)}.wav")
                        put("type", "audio")
                        put("mimeType", "audio/wav")
                        put("fileName", fileName)
                        put("url", "https://${MediaStorageHelper.APP_HOST}/media/$fileName")
                        put("thumbUrl", "")
                        put("width", 0)
                        put("height", 0)
                        put("durationMs", durationMs)
                        put("sizeBytes", outFile.length())
                        put("isGif", false)
                    }
                    val arrLiteral = JSONArray().put(item).toString()
                    evalJs("window.__mfNative && window.__mfNative.onVoiceoverState && window.__mfNative.onVoiceoverState('stopped', 'Voiceover saved');")
                    evalJs("window.__mfNative && window.__mfNative.onMediaImported($arrLiteral);")
                } else {
                    outFile.delete()
                    evalJs("window.__mfNative && window.__mfNative.onVoiceoverState && window.__mfNative.onVoiceoverState('error', 'No audio captured');")
                }
            } catch (e: Exception) {
                outFile.delete()
                val msg = JSONObject.quote(e.message ?: "Voiceover failed")
                evalJs("window.__mfNative && window.__mfNative.onVoiceoverState && window.__mfNative.onVoiceoverState('error', $msg);")
            } finally {
                isRecordingVoiceover.set(false)
                try { recorder?.release() } catch (_: Exception) {}
            }
        }
    }

    private fun writeWavHeader(raf: RandomAccessFile, dataLen: Long, sampleRate: Int, channels: Int, bitsPerSample: Int) {
        val byteRate = sampleRate * channels * bitsPerSample / 8
        val blockAlign = channels * bitsPerSample / 8
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        header.put("RIFF".toByteArray(Charsets.US_ASCII))
        header.putInt((36L + dataLen).toInt())
        header.put("WAVE".toByteArray(Charsets.US_ASCII))
        header.put("fmt ".toByteArray(Charsets.US_ASCII))
        header.putInt(16)
        header.putShort(1.toShort())
        header.putShort(channels.toShort())
        header.putInt(sampleRate)
        header.putInt(byteRate)
        header.putShort(blockAlign.toShort())
        header.putShort(bitsPerSample.toShort())
        header.put("data".toByteArray(Charsets.US_ASCII))
        header.putInt(dataLen.toInt())
        raf.seek(0)
        raf.write(header.array())
    }

    private fun ensureTtsInitialized(onReady: (Boolean) -> Unit) {
        val existing = textToSpeech
        if (existing != null && ttsReady) {
            onReady(true)
            return
        }
        try {
            existing?.shutdown()
        } catch (_: Exception) {}
        ttsReady = false
        var completed = false
        textToSpeech = TextToSpeech(applicationContext) { status ->
            if (completed) return@TextToSpeech
            completed = true
            ttsReady = status == TextToSpeech.SUCCESS
            onReady(ttsReady)
        }
    }

    private fun synthesizeTextToWav(text: String, voiceStyle: String) {
        val cleanText = text.trim()
        if (cleanText.isEmpty()) {
            evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('error', 'Text is empty');")
            return
        }
        evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('busy', 'Synthesizing voice...');")
        ensureTtsInitialized { ok ->
            val tts = textToSpeech
            if (!ok || tts == null) {
                evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('error', 'Android TTS engine unavailable');")
                return@ensureTtsInitialized
            }
            val id = UUID.randomUUID().toString().replace("-", "").take(12)
            val fileName = "tts_${id}.wav"
            val outFile = File(storageHelper.mediaDir, fileName)

            when (voiceStyle) {
                "deep" -> { tts.setPitch(0.72f); tts.setSpeechRate(0.92f) }
                "high" -> { tts.setPitch(1.42f); tts.setSpeechRate(1.06f) }
                "fast" -> { tts.setPitch(1.04f); tts.setSpeechRate(1.38f) }
                "calm" -> { tts.setPitch(0.94f); tts.setSpeechRate(0.84f) }
                else -> { tts.setPitch(1.0f); tts.setSpeechRate(1.0f) }
            }

            tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) {
                    if (utteranceId != id) return
                    ioScope.launch(Dispatchers.IO) {
                        var durMs = 2000L
                        val mmr = MediaMetadataRetriever()
                        try {
                            mmr.setDataSource(outFile.absolutePath)
                            durMs = (mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 2000L).coerceAtLeast(300L)
                        } catch (_: Exception) {
                        } finally {
                            try { mmr.release() } catch (_: Exception) {}
                        }
                        if (outFile.exists() && outFile.length() > 44L) {
                            val item = JSONObject().apply {
                                put("id", id)
                                put("name", "TTS_${cleanText.take(12).replace(Regex("[^a-zA-Z0-9_-]"), "_")}.wav")
                                put("type", "audio")
                                put("mimeType", "audio/wav")
                                put("fileName", fileName)
                                put("url", "https://${MediaStorageHelper.APP_HOST}/media/$fileName")
                                put("thumbUrl", "")
                                put("width", 0)
                                put("height", 0)
                                put("durationMs", durMs)
                                put("sizeBytes", outFile.length())
                                put("isGif", false)
                            }
                            val arrLiteral = JSONArray().put(item).toString()
                            evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('done', 'TTS voice added');")
                            evalJs("window.__mfNative && window.__mfNative.onMediaImported($arrLiteral);")
                        } else {
                            outFile.delete()
                            evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('error', 'TTS file empty');")
                        }
                    }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                    if (utteranceId == id) {
                        outFile.delete()
                        evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('error', 'TTS synthesis failed');")
                    }
                }
                override fun onError(utteranceId: String?, errorCode: Int) {
                    if (utteranceId == id) {
                        outFile.delete()
                        evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('error', 'TTS synthesis error $errorCode');")
                    }
                }
            })

            val params = Bundle()
            val res = tts.synthesizeToFile(cleanText, params, outFile, id)
            if (res != TextToSpeech.SUCCESS) {
                outFile.delete()
                evalJs("window.__mfNative && window.__mfNative.onTtsState && window.__mfNative.onTtsState('error', 'TTS engine rejected request');")
            }
        }
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        lastTrimMemoryLevel = level
        lastTrimMemoryAtMs = SystemClock.uptimeMillis()
        NativeRuntimeLogStore.log("system", "warn", "OS TrimMemory level=$level", "Lifecycle")
        if (level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
            evalJs("window.__mfNative && window.__mfNative.onMemoryTrim && window.__mfNative.onMemoryTrim($level);")
        }
        nativeGpuPreview?.trimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE) {
            webView?.clearCache(false)
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        nativeGpuPreview?.refreshViewportRect()
        val wv = webView
        val notifyJs = Runnable {
            nativeGpuPreview?.refreshViewportRect()
            evalJs("window.dispatchEvent(new Event('resize'));window.__mfNative && window.__mfNative.onViewportResized && window.__mfNative.onViewportResized();")
        }
        if (wv != null) {
            wv.post(notifyJs)
            wv.postDelayed(notifyJs, 120L)
            wv.postDelayed(notifyJs, 320L)
        } else {
            notifyJs.run()
        }
    }

    override fun onResume() {
        super.onResume()
        isActivityPaused = false
        try { webView?.onResume() } catch (_: Exception) {}
        nativeGpuPreview?.resyncDecodersIfNeeded()
        webView?.post { flushPendingJsScripts() }
        evalJs("window.__mfNative && window.__mfNative.onAppResumed && window.__mfNative.onAppResumed();")
    }

    override fun onPause() {
        isActivityPaused = true
        try { webView?.onPause() } catch (_: Exception) {}
        super.onPause()
    }

    override fun onStop() {
        super.onStop()
        NativeRuntimeLogStore.log("lifecycle", "info", "onStop: melepas decoder native preview", "Lifecycle")
        if (::nativeAudioPlayer.isInitialized) {
            nativeAudioPlayer.stopAll()
        }
        nativeGpuPreview?.pauseAndReleaseDecoders()
    }

    override fun onDestroy() {
        isRecordingVoiceover.set(false)
        voiceoverJob?.cancel()
        try { textToSpeech?.stop(); textToSpeech?.shutdown() } catch (_: Exception) {}
        textToSpeech = null
        ioScope.cancel()
        if (::nativeAudioPlayer.isInitialized) {
            nativeAudioPlayer.release()
        }
        if (::videoProxyWorker.isInitialized) {
            videoProxyWorker.release()
        }
        if (::nativeVideoAnalyzer.isInitialized) {
            nativeVideoAnalyzer.release()
        }
        if (::nativeAiProcessor.isInitialized) {
            nativeAiProcessor.release()
        }
        nativeGpuPreview?.release()
        nativeGpuPreview = null
        webView?.let { wv ->
            (wv.parent as? ViewGroup)?.removeView(wv)
            wv.stopLoading()
            wv.clearHistory()
            wv.removeJavascriptInterface("AndroidBridge")
            wv.removeAllViews()
            wv.destroy()
        }
        webView = null
        super.onDestroy()
    }

    inner class MotionFlowBridge {

        @JavascriptInterface
        fun isAndroidNative(): Boolean = true

        @JavascriptInterface
        fun getPixabayApiKey(): String = resolveConfiguredPixabayApiKey()

        @JavascriptInterface
        fun hasPixabayApiKey(): Boolean = resolveConfiguredPixabayApiKey().isNotEmpty()

        @JavascriptInterface
        fun hasSavedCustomPixabayApiKey(): Boolean {
            return ::pixabayLibraryManager.isInitialized &&
                pixabayLibraryManager.getSavedCustomApiKey().isNotEmpty()
        }

        @JavascriptInterface
        fun setPixabayApiKey(rawKey: String): String {
            if (!::pixabayLibraryManager.isInitialized) {
                return JSONObject().put("ok", false).put("error", "Pixabay manager belum siap").toString()
            }
            return pixabayLibraryManager.saveCustomApiKey(rawKey).toString()
        }

        @JavascriptInterface
        fun clearPixabayApiKey(): String {
            if (!::pixabayLibraryManager.isInitialized) {
                return JSONObject().put("ok", false).put("error", "Pixabay manager belum siap").toString()
            }
            return pixabayLibraryManager.clearCustomApiKey().toString()
        }

        @JavascriptInterface
        fun pickVisualMedia(mode: String) {
            runOnUiThread {
                try {
                    val mimeTypes = when (mode) {
                        "video" -> arrayOf("video/*")
                        "image" -> arrayOf("image/*")
                        else -> arrayOf("image/*", "video/*")
                    }
                    pickVisualMediaLauncher.launch(mimeTypes)
                } catch (e: Exception) {
                    NativeRuntimeLogStore.log("import", "error", "pickVisualMedia gagal: ${e.message}", "MainActivity")
                    val msgLit = JSONObject.quote(e.message ?: "Gagal membuka pemilih media")
                    evalJs("window.__mfNative && window.__mfNative.onMediaImportError && window.__mfNative.onMediaImportError($msgLit);")
                }
            }
        }

        @JavascriptInterface
        fun pickAudioMedia() {
            runOnUiThread {
                try {
                    pickAudioLauncher.launch(arrayOf("audio/*"))
                } catch (e: Exception) {
                    NativeRuntimeLogStore.log("import", "error", "pickAudioMedia gagal: ${e.message}", "MainActivity")
                    val msgLit = JSONObject.quote(e.message ?: "Gagal membuka pemilih audio")
                    evalJs("window.__mfNative && window.__mfNative.onMediaImportError && window.__mfNative.onMediaImportError($msgLit);")
                }
            }
        }

        @JavascriptInterface
        fun pickAnyMedia() {
            runOnUiThread {
                try {
                    NativeRuntimeLogStore.log("import", "info", "Membuka pemilih media native (Video/Image/GIF/Audio)", "MainActivity")
                    pickAnyMediaLauncher.launch(arrayOf("video/*", "image/*", "audio/*"))
                } catch (e: Exception) {
                    NativeRuntimeLogStore.log("import", "error", "pickAnyMedia gagal: ${e.message}", "MainActivity")
                    val msgLit = JSONObject.quote(e.message ?: "Gagal membuka pemilih media")
                    evalJs("window.__mfNative && window.__mfNative.onMediaImportError && window.__mfNative.onMediaImportError($msgLit);")
                }
            }
        }

        @JavascriptInterface
        fun pickFontFile() {
            runOnUiThread {
                pickFontLauncher.launch(arrayOf("font/*", "application/x-font-ttf", "application/font-sfnt", "application/octet-stream"))
            }
        }

        @JavascriptInterface
        fun pickModel3D() {
            runOnUiThread {
                try {
                    NativeRuntimeLogStore.log("import", "info", "Membuka pemilih model 3D (.glb / .gltf)", "MainActivity")
                    pickModel3DLauncher.launch(arrayOf("model/gltf-binary", "model/gltf+json", "application/octet-stream", "*/*"))
                } catch (e: Exception) {
                    NativeRuntimeLogStore.log("import", "error", "pickModel3D gagal: ${e.message}", "MainActivity")
                    val msgLit = JSONObject.quote(e.message ?: "Gagal membuka pemilih model 3D")
                    evalJs("window.__mfNative && window.__mfNative.onMediaImportError && window.__mfNative.onMediaImportError($msgLit);")
                }
            }
        }

        @JavascriptInterface
        fun deleteMediaFile(fileName: String) {
            ioScope.launch(Dispatchers.IO) {
                storageHelper.deleteMediaFile(fileName)
            }
        }

        @JavascriptInterface
        fun getStorageStatsJson(): String {
            return try {
                storageHelper.getStorageStatsJson().toString()
            } catch (_: Exception) {
                "{}"
            }
        }

        @JavascriptInterface
        fun cleanupUnusedNativeFiles(usedFileNamesJson: String): String {
            return try {
                val arr = JSONArray(usedFileNamesJson)
                val keepSet = HashSet<String>(arr.length())
                for (i in 0 until arr.length()) {
                    val name = arr.optString(i, "").trim()
                    if (name.isNotEmpty()) keepSet.add(File(name).name)
                }
                storageHelper.cleanupUnusedFiles(keepSet).toString()
            } catch (_: Exception) {
                "{\"deletedCount\":0,\"freedBytes\":0}"
            }
        }

        @JavascriptInterface
        fun clearTempCache(usedFileNamesJson: String): String {
            runOnUiThread {
                try {
                    webView?.clearCache(true)
                } catch (_: Exception) {}
            }
            return try {
                if (usedFileNamesJson == "__SKIP_MEDIA__") {
                    storageHelper.clearTempCache(null, cleanOrphanMedia = false).toString()
                } else {
                    val arr = JSONArray(usedFileNamesJson)
                    val keepSet = HashSet<String>(arr.length())
                    for (i in 0 until arr.length()) {
                        val name = arr.optString(i, "").trim()
                        if (name.isNotEmpty()) keepSet.add(File(name).name)
                    }
                    storageHelper.clearTempCache(keepSet, cleanOrphanMedia = true).toString()
                }
            } catch (_: Exception) {
                storageHelper.clearTempCache(null, cleanOrphanMedia = false).toString()
            }
        }

        @JavascriptInterface
        fun startVoiceover() {
            runOnUiThread {
                pendingMicPurpose = "voiceover"
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
                if (granted) {
                    beginVoiceoverRecording()
                } else {
                    requestMicPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        @JavascriptInterface
        fun stopVoiceover() {
            isRecordingVoiceover.set(false)
        }

        @JavascriptInterface
        fun synthesizeTts(text: String, voiceStyle: String) {
            runOnUiThread {
                synthesizeTextToWav(text, voiceStyle)
            }
        }

        @JavascriptInterface
        fun importProjectJson() {
            runOnUiThread {
                openProjectJsonLauncher.launch(arrayOf("application/json", "text/plain", "application/octet-stream"))
            }
        }

        @JavascriptInterface
        fun exportProjectJson(fileName: String, jsonContent: String) {
            runOnUiThread {
                pendingJsonToExport = jsonContent
                val safeName = if (fileName.endsWith(".json")) fileName else "$fileName.mfproj.json"
                createProjectJsonLauncher.launch(safeName)
            }
        }

        @JavascriptInterface
        fun getProjectFolderStatus(): String {
            return try {
                projectFolderSync.getStatusJson().toString()
            } catch (_: Exception) {
                "{\"folderPresent\":false,\"hasFolderAccess\":false,\"hasReadableListing\":false,\"needsFolderGrant\":false,\"isReinstallDetected\":false,\"shouldAutoPromptFolderGrant\":false,\"folderLabel\":\"Documents/Lukris\",\"defaultMirrorPath\":\"Documents/Lukris\"}"
            }
        }

        @JavascriptInterface
        fun markLukrisFolderPromptShown() {
            try {
                projectFolderSync.markAutoPromptShown()
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun hasLukrisFolderAccess(): Boolean {
            return try {
                projectFolderSync.hasReadableExternalAccess()
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun requestLukrisFolderAccess() {
            projectFolderSync.markAutoPromptShown()
            runOnUiThread {
                try {
                    pickLukrisFolderLauncher.launch(projectFolderSync.buildInitialLukrisDocumentsUri())
                } catch (_: Exception) {
                    try {
                        pickLukrisFolderLauncher.launch(null)
                    } catch (_: Exception) {}
                }
            }
        }

        @JavascriptInterface
        fun registerProjectMediaSources(mediaArrayJson: String) {
            try {
                val arr = JSONArray(mediaArrayJson)
                MediaStorageHelper.registerSourcesFromJsonArray(arr)
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun checkMediaAvailability(mediaArrayJson: String): String {
            return try {
                storageHelper.checkMediaAvailabilityJson(mediaArrayJson).toString()
            } catch (_: Exception) {
                "{\"results\":[],\"missingIds\":[],\"missingCount\":0}"
            }
        }

        @JavascriptInterface
        fun relocateMissingMedia(expectedItemJson: String) {
            runOnUiThread {
                try {
                    pendingRelocateExpectedJson = expectedItemJson
                    val expected = try { JSONObject(expectedItemJson) } catch (_: Exception) { JSONObject() }
                    val mimeFilter = when (expected.optString("type", "").lowercase()) {
                        "video" -> arrayOf("video/*")
                        "image" -> arrayOf("image/*")
                        "audio" -> arrayOf("audio/*")
                        else -> arrayOf("video/*", "image/*", "audio/*")
                    }
                    relocateMissingMediaLauncher.launch(mimeFilter)
                } catch (e: Exception) {
                    pendingRelocateExpectedJson = null
                    val msgLit = JSONObject.quote(e.message ?: "Gagal membuka pemilih file")
                    evalJs("window.__mfNative && window.__mfNative.onRelocateMediaProbed && window.__mfNative.onRelocateMediaProbed({ok:false,error:$msgLit});")
                }
            }
        }

        @JavascriptInterface
        fun confirmRelocateMedia(itemJson: String): Boolean {
            return try {
                storageHelper.confirmRelocatedMediaJson(itemJson)
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun syncProjectToExternal(projectJson: String, deletedPermanently: Boolean) {
            ioScope.launch(Dispatchers.IO) {
                if (deletedPermanently) {
                    val id = try { JSONObject(projectJson).optString("id", "") } catch (_: Exception) { "" }
                    if (id.isNotBlank()) projectFolderSync.deleteExternalProject(id)
                } else {
                    projectFolderSync.syncProjectToExternal(projectJson)
                }
            }
        }

        @JavascriptInterface
        fun deleteExternalProject(projectId: String) {
            ioScope.launch(Dispatchers.IO) {
                projectFolderSync.deleteExternalProject(projectId)
            }
        }

        @JavascriptInterface
        fun requestExternalProjectSync() {
            ioScope.launch {
                val payload = withContext(Dispatchers.IO) {
                    projectFolderSync.scanAndRestoreExternalProjects()
                }
                val literal = payload.toString()
                evalJs("window.__mfNative && window.__mfNative.onExternalProjectsSynced && window.__mfNative.onExternalProjectsSynced($literal);")
            }
        }

        @JavascriptInterface
        fun getExportCapabilities(): String {
            return mp4Exporter.getMaxSupportedResolution().toString()
        }

        @JavascriptInterface
        fun pickExportLocation(suggestedName: String) {
            runOnUiThread {
                val safeName = if (suggestedName.endsWith(".mp4", ignoreCase = true)) {
                    suggestedName
                } else {
                    "${suggestedName.ifBlank { "LUKRIS_STUDIO_Export" }}.mp4"
                }
                pickExportLocationLauncher.launch(safeName)
            }
        }

        @JavascriptInterface
        fun clearExportLocation() {
            val prev = selectedExportUri
            selectedExportUri = null
            selectedExportDisplayName = ""
            if (prev != null) {
                ioScope.launch(Dispatchers.IO) {
                    try { DocumentsContract.deleteDocument(contentResolver, prev) } catch (_: Exception) {}
                }
            }
        }

        @JavascriptInterface
        fun saveExportToLocation(internalPath: String, suggestedName: String) {
            runOnUiThread {
                pendingInternalSavePath = internalPath
                val safeName = if (suggestedName.endsWith(".mp4", ignoreCase = true)) {
                    suggestedName
                } else {
                    "${suggestedName.ifBlank { "LUKRIS_STUDIO_Export" }}.mp4"
                }
                saveExportedAsLauncher.launch(safeName)
            }
        }

        @JavascriptInterface
        fun startVideoExport(configJson: String): String {
            return try {
                val cfg = JSONObject(configJson)
                val customUriStr = cfg.optString("customUri", "")
                val targetUri = if (customUriStr.isNotBlank()) Uri.parse(customUriStr) else null
                if (targetUri == null) {
                    selectedExportUri = null
                    selectedExportDisplayName = ""
                }
                if (::videoProxyWorker.isInitialized) {
                    videoProxyWorker.setExporting(true)
                }
                mp4Exporter.begin(
                    reqWidth = cfg.optInt("width", 1280),
                    reqHeight = cfg.optInt("height", 720),
                    reqFps = cfg.optInt("fps", 30),
                    bitrateMbps = cfg.optInt("bitrateMbps", 8),
                    totalFrames = cfg.optInt("totalFrames", 150),
                    includeAudio = cfg.optBoolean("includeAudio", false),
                    fileName = cfg.optString("fileName", "LUKRIS_STUDIO_Export.mp4"),
                    customUri = targetUri
                )
                JSONObject().put("ok", true).toString()
            } catch (e: Exception) {
                if (::videoProxyWorker.isInitialized) {
                    videoProxyWorker.setExporting(false)
                }
                JSONObject().put("ok", false).put("error", e.message ?: "Export init failed").toString()
            }
        }

        @JavascriptInterface
        fun pushExportFrame(frameIndex: Int, base64Png: String): String {
            return try {
                mp4Exporter.pushFrameBase64(frameIndex, base64Png)
                JSONObject().put("ok", true).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "Frame encode failed").toString()
            }
        }

        @JavascriptInterface
        fun pushExportAudioPcm(base64Pcm: String): String {
            return try {
                mp4Exporter.pushAudioPcmBase64(base64Pcm)
                JSONObject().put("ok", true).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "Audio encode failed").toString()
            }
        }

        @JavascriptInterface
        fun finishVideoExport(): String {
            return try {
                var lastPct = -1
                val res = mp4Exporter.finish { pct, stage ->
                    if (pct != lastPct) {
                        lastPct = pct
                        val stageLit = JSONObject.quote(stage)
                        evalJs("window.__mfNative && window.__mfNative.onExportProgress && window.__mfNative.onExportProgress($pct, $stageLit);")
                    }
                }
                JSONObject().put("ok", true).put("result", res).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "Export finalize failed").toString()
            } finally {
                if (::videoProxyWorker.isInitialized) {
                    videoProxyWorker.setExporting(false)
                }
            }
        }

        @JavascriptInterface
        fun finishVideoExportAsync(jobId: String) {
            ioScope.launch {
                val safeJobLit = JSONObject.quote(jobId)
                try {
                    var lastPct = -1
                    val res = withContext(Dispatchers.IO) {
                        mp4Exporter.finish { pct, stage ->
                            if (pct != lastPct) {
                                lastPct = pct
                                val stageLit = JSONObject.quote(stage)
                                evalJs("window.__mfNative && window.__mfNative.onExportProgress && window.__mfNative.onExportProgress($pct, $stageLit);")
                            }
                        }
                    }
                    if (::videoProxyWorker.isInitialized) {
                        videoProxyWorker.setExporting(false)
                    }
                    val payloadLit = JSONObject.quote(
                        JSONObject().put("ok", true).put("result", res).toString()
                    )
                    evalJs("window.__mfNative && window.__mfNative.onExportComplete && window.__mfNative.onExportComplete($safeJobLit, $payloadLit);")
                } catch (e: Exception) {
                    if (::videoProxyWorker.isInitialized) {
                        videoProxyWorker.setExporting(false)
                    }
                    val errLit = JSONObject.quote(e.message ?: "Export finalize failed")
                    evalJs("window.__mfNative && window.__mfNative.onExportError && window.__mfNative.onExportError($safeJobLit, $errLit);")
                }
            }
        }

        @JavascriptInterface
        fun cancelVideoExport() {
            mp4Exporter.cancel()
            if (::videoProxyWorker.isInitialized) {
                videoProxyWorker.setExporting(false)
            }
        }

        @JavascriptInterface
        fun startDirectExportSession(configJson: String): String {
            return try {
                val cfg = JSONObject(configJson)
                val customUriStr = cfg.optString("customUri", "")
                val targetUri = if (customUriStr.isNotBlank()) Uri.parse(customUriStr) else null
                if (targetUri == null) {
                    selectedExportUri = null
                    selectedExportDisplayName = ""
                }
                if (::videoProxyWorker.isInitialized) {
                    videoProxyWorker.setExporting(true)
                }
                mp4Exporter.beginDirectGl(
                    reqWidth = cfg.optInt("width", 1280),
                    reqHeight = cfg.optInt("height", 720),
                    reqFps = cfg.optInt("fps", 30),
                    bitrateMbps = cfg.optInt("bitrateMbps", 8),
                    totalFrames = cfg.optInt("totalFrames", 150),
                    includeAudio = cfg.optBoolean("includeAudio", false),
                    fileName = cfg.optString("fileName", "LUKRIS_STUDIO_Export.mp4"),
                    customUri = targetUri
                )
                JSONObject().put("ok", true).toString()
            } catch (e: Exception) {
                if (::videoProxyWorker.isInitialized) {
                    videoProxyWorker.setExporting(false)
                }
                JSONObject().put("ok", false).put("error", e.message ?: "Direct GL export init failed").toString()
            }
        }

        @JavascriptInterface
        fun uploadDirectExportTexture(texKey: String, token: String, dataUrlOrBase64: String) {
            try {
                mp4Exporter.uploadDirectTexture(texKey, token, dataUrlOrBase64)
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun uploadDirectExportLut(lutKey: String, size: Int, dataUrlOrBase64: String) {
            try {
                mp4Exporter.uploadDirectLut(lutKey, size, dataUrlOrBase64)
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun pushExportSceneFrame(frameIndex: Int, sceneJson: String): String {
            return try {
                mp4Exporter.pushDirectSceneFrame(frameIndex, sceneJson)
                JSONObject().put("ok", true).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "Direct frame render failed").toString()
            }
        }

        @JavascriptInterface
        fun mixExportAudioNative(mixSpecJson: String): String {
            return try {
                if (!::nativeAudioProcessor.isInitialized) {
                    return JSONObject().put("ok", false).put("error", "Audio processor not initialized").toString()
                }
                val totalEstBytes = try {
                    val sec = JSONObject(mixSpecJson).optDouble("durationSec", 5.0).coerceAtLeast(0.5)
                    (sec * 44100.0 * 4.0).toLong().coerceAtLeast(1L)
                } catch (_: Exception) {
                    44100L * 4L * 5L
                }
                var streamedBytes = 0L
                var lastAudioPct = -1
                nativeAudioProcessor.mixTimelineTracksToPcm16(mixSpecJson) { bytes, len ->
                    mp4Exporter.pushAudioPcmBytesChunk(bytes, len)
                    streamedBytes += len
                    val pct = (3 + ((streamedBytes.toDouble() / totalEstBytes.toDouble()) * 6.0)).toInt().coerceIn(3, 9)
                    if (pct != lastAudioPct) {
                        lastAudioPct = pct
                        evalJs("window.__mfNative && window.__mfNative.onExportProgress && window.__mfNative.onExportProgress($pct, \"Memproses track audio...\");")
                    }
                }
                mp4Exporter.finishDirectAudioStream()
                evalJs("window.__mfNative && window.__mfNative.onExportProgress && window.__mfNative.onExportProgress(9, \"Audio siap, memulai render video...\");")
                JSONObject().put("ok", true).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "Native audio mix failed").toString()
            }
        }

        @JavascriptInterface
        fun shareExportedFile(internalPath: String) {
            runOnUiThread {
                try {
                    val file = File(internalPath)
                    if (!file.exists()) return@runOnUiThread
                    val uri = FileProvider.getUriForFile(
                        this@MainActivity,
                        "${packageName}.fileprovider",
                        file
                    )
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "video/mp4"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(Intent.createChooser(intent, "Share Exported Video"))
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun openExportedFile(internalPath: String) {
            runOnUiThread {
                try {
                    val file = File(internalPath)
                    if (!file.exists()) return@runOnUiThread
                    val uri = FileProvider.getUriForFile(
                        this@MainActivity,
                        "${packageName}.fileprovider",
                        file
                    )
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(uri, "video/mp4")
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(intent)
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun setFullviewMode(enabled: Boolean, orientationMode: String) {
            runOnUiThread {
                isFullviewMode = enabled
                requestedOrientation = when {
                    !enabled -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                    orientationMode == "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    else -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                }
                val controller = WindowCompat.getInsetsController(window, window.decorView)
                controller.systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                if (enabled) {
                    controller.hide(WindowInsetsCompat.Type.systemBars())
                } else {
                    controller.show(WindowInsetsCompat.Type.systemBars())
                }
                val refreshAction = Runnable {
                    nativeGpuPreview?.refreshViewportRect()
                    evalJs("window.dispatchEvent(new Event('resize'));window.__mfNative && window.__mfNative.onViewportResized && window.__mfNative.onViewportResized();")
                }
                webView?.postDelayed(refreshAction, 100L)
                webView?.postDelayed(refreshAction, 280L)
            }
        }

        @JavascriptInterface
        fun setNativePreviewConfig(enabled: Boolean, preferGpu: Boolean, backdropHex: String) {
            runOnUiThread {
                val parsed = try {
                    Color.parseColor(backdropHex.ifBlank { "#0B0E14" })
                } catch (_: Exception) {
                    Color.parseColor("#0B0E14")
                }
                rootBackdropColor = ComposeColor(parsed)
                webView?.let { wv ->
                    wv.setBackgroundColor(if (enabled) Color.TRANSPARENT else parsed)
                    wv.setLayerType(if (enabled) View.LAYER_TYPE_NONE else View.LAYER_TYPE_HARDWARE, null)
                    wv.invalidate()
                }
                nativeGpuPreview?.setEngineConfig(enabled, preferGpu)
            }
        }

        @JavascriptInterface
        fun setNativePreviewQuality(quality: String) {
            nativeGpuPreview?.setPreviewQuality(quality)
        }

        @JavascriptInterface
        fun updateNativePreviewViewport(normX: Float, normY: Float, normW: Float, normH: Float, visible: Boolean) {
            nativeGpuPreview?.updateViewportRect(normX, normY, normW, normH, visible)
        }

        @JavascriptInterface
        fun renderNativePreviewScene(sceneJson: String) {
            nativeGpuPreview?.renderScene(sceneJson)
        }

        @JavascriptInterface
        fun uploadNativeTexture(texKey: String, token: String, dataUrlOrBase64: String) {
            nativeGpuPreview?.uploadTexture(texKey, token, dataUrlOrBase64)
        }

        @JavascriptInterface
        fun hasNativeTexture(texKey: String, token: String): Boolean {
            return nativeGpuPreview?.hasTexture(texKey, token) ?: false
        }

        @JavascriptInterface
        fun getNativeTextureEpoch(): Int {
            return nativeGpuPreview?.getTextureEpoch() ?: 0
        }

        @JavascriptInterface
        fun uploadNativeLut(lutKey: String, size: Int, dataUrlOrBase64: String) {
            nativeGpuPreview?.uploadLutAtlas(lutKey, size, dataUrlOrBase64)
        }

        @JavascriptInterface
        fun hasNativeLut(lutKey: String): Boolean {
            return nativeGpuPreview?.hasLutAtlas(lutKey) ?: false
        }

        @JavascriptInterface
        fun clearAiMaskCache() {
            if (::nativeAiProcessor.isInitialized) {
                nativeAiProcessor.clearMaskCache(clearRecurrentState = true)
            }
        }

        @JavascriptInterface
        fun getAiBgModelsStatusJson(): String {
            return try {
                if (!::nativeAiProcessor.isInitialized) {
                    "{\"onnxModels\":[],\"hasOpenCvFallback\":false,\"hasMlKitSubject\":true}"
                } else {
                    nativeAiProcessor.getModelsStatusJson()
                }
            } catch (_: Throwable) {
                "{\"onnxModels\":[],\"hasOpenCvFallback\":false,\"hasMlKitSubject\":true}"
            }
        }

        @JavascriptInterface
        fun downloadAiBgModelAsync(modelId: String) {
            if (!::nativeAiProcessor.isInitialized) return
            nativeAiProcessor.downloadModelAsync(modelId) { payload ->
                val lit = JSONObject.quote(payload.toString())
                evalJs("window.__mfNative && window.__mfNative.onAiModelDownloadProgress && window.__mfNative.onAiModelDownloadProgress(JSON.parse($lit));")
            }
        }

        @JavascriptInterface
        fun deleteAiBgModel(modelId: String): Boolean {
            return try {
                if (!::nativeAiProcessor.isInitialized) false
                else nativeAiProcessor.deleteModel(modelId)
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun precomputeVideoAiMasksAsync(reqId: String, paramsJson: String) {
            if (!::nativeAiProcessor.isInitialized) return
            try {
                val obj = JSONObject(paramsJson)
                val mediaId = obj.optString("mediaId", "")
                val fileName = obj.optString("fileName", "")
                val proxyFileName = obj.optString("proxyFileName", "")
                val trimStartMs = obj.optLong("trimStartMs", 0L)
                val trimEndMs = obj.optLong("trimEndMs", 0L)
                val modelId = obj.optString("modelId", "auto")
                nativeAiProcessor.precomputeVideoMasksAsync(
                    requestId = reqId,
                    mediaId = mediaId,
                    fileName = fileName,
                    proxyFileName = proxyFileName,
                    trimStartMs = trimStartMs,
                    trimEndMs = trimEndMs,
                    modelId = modelId
                ) { payload ->
                    val lit = JSONObject.quote(payload.toString())
                    evalJs("window.__mfNative && window.__mfNative.onAiMaskPrebakeProgress && window.__mfNative.onAiMaskPrebakeProgress(JSON.parse($lit));")
                }
            } catch (t: Throwable) {
                val errPayload = JSONObject()
                    .put("requestId", reqId)
                    .put("status", "error")
                    .put("message", t.message ?: "Parameter pre-bake tidak valid")
                val lit = JSONObject.quote(errPayload.toString())
                evalJs("window.__mfNative && window.__mfNative.onAiMaskPrebakeProgress && window.__mfNative.onAiMaskPrebakeProgress(JSON.parse($lit));")
            }
        }

        @JavascriptInterface
        fun extractVideoFilmstripAsync(reqId: String, fileName: String, proxyFileName: String, maxFrames: Int) {
            ioScope.launch(Dispatchers.IO) {
                val resJson = try {
                    storageHelper.extractVideoFilmstrip(fileName, proxyFileName, maxFrames).toString()
                } catch (t: Throwable) {
                    JSONObject().put("ok", false).put("error", t.message ?: "filmstrip_error").toString()
                }
                val idLit = JSONObject.quote(reqId)
                evalJs("window.__mfNative && window.__mfNative.onVideoFilmstripReady && window.__mfNative.onVideoFilmstripReady($idLit, $resJson);")
            }
        }

        @JavascriptInterface
        fun extractAudioWaveformAsync(reqId: String, fileName: String, mediaId: String, bins: Int) {
            ioScope.launch(Dispatchers.IO) {
                val resJson = try {
                    if (!::nativeAudioProcessor.isInitialized) {
                        "{\"ok\":false,\"error\":\"uninitialized\"}"
                    } else {
                        synchronized(audioDecodeLock) {
                            nativeAudioProcessor.extractWaveformPeaks(fileName, mediaId, bins).toString()
                        }
                    }
                } catch (t: Throwable) {
                    JSONObject().put("ok", false).put("error", t.message ?: "waveform_error").toString()
                }
                val idLit = JSONObject.quote(reqId)
                evalJs("window.__mfNative && window.__mfNative.onWaveformPeaksReady && window.__mfNative.onWaveformPeaksReady($idLit, $resJson);")
            }
        }

        @JavascriptInterface
        fun extractAudioWaveformNative(fileName: String, mediaId: String, bins: Int): String {
            return try {
                if (!::nativeAudioProcessor.isInitialized) return "{\"ok\":false}"
                synchronized(audioDecodeLock) {
                    nativeAudioProcessor.extractWaveformPeaks(fileName, mediaId, bins).toString()
                }
            } catch (t: Throwable) {
                JSONObject().put("ok", false).put("error", t.message ?: "waveform_error").toString()
            }
        }

        @JavascriptInterface
        fun startNativeAudioPreview(specJson: String): Boolean {
            return try {
                if (!::nativeAudioPlayer.isInitialized) return false
                nativeAudioPlayer.startPlayback(specJson)
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun syncNativeAudioPreview(currentFrame: Double, updatesJson: String) {
            try {
                if (::nativeAudioPlayer.isInitialized) {
                    nativeAudioPlayer.syncPlayback(updatesJson)
                }
            } catch (_: Throwable) {}
        }

        @JavascriptInterface
        fun stopNativeAudioPreview() {
            try {
                if (::nativeAudioPlayer.isInitialized) {
                    nativeAudioPlayer.stopAll()
                }
            } catch (_: Throwable) {}
        }

        @JavascriptInterface
        fun getNativeAudioMetricsJson(): String {
            return try {
                if (!::nativeAudioPlayer.isInitialized) "{}"
                else nativeAudioPlayer.getMetricsJson().toString()
            } catch (_: Throwable) {
                "{}"
            }
        }

        @JavascriptInterface
        fun getNativeAudioClockJson(): String {
            return try {
                if (!::nativeAudioPlayer.isInitialized) "{\"playing\":false}"
                else nativeAudioPlayer.getClockJson().toString()
            } catch (_: Throwable) {
                "{\"playing\":false}"
            }
        }

        @JavascriptInterface
        fun detectAudioBeatsNative(
            fileName: String,
            mediaId: String,
            sensitivity: Double,
            fps: Int,
            offsetSec: Double,
            maxDurSec: Double
        ): String {
            return try {
                if (!::nativeAudioProcessor.isInitialized) return "{\"ok\":false}"
                nativeAudioProcessor.detectAudioBeats(fileName, mediaId, sensitivity, fps, offsetSec, maxDurSec).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "beat_error").toString()
            }
        }

        @JavascriptInterface
        fun detectSpeechRegionsNative(fileName: String, mediaId: String, maxDurSec: Double): String {
            return try {
                if (!::nativeAudioProcessor.isInitialized) return "{\"ok\":false}"
                nativeAudioProcessor.detectSpeechSegments(fileName, mediaId, maxDurSec).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "speech_vad_error").toString()
            }
        }

        @JavascriptInterface
        fun startSpeechCaptions(langTag: String) {
            runOnUiThread {
                pendingMicPurpose = "speech"
                pendingSpeechLang = langTag.ifBlank { "id-ID" }
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
                if (granted) {
                    if (::nativeAiProcessor.isInitialized) {
                        nativeAiProcessor.startSpeechRecognition(pendingSpeechLang)
                    }
                } else {
                    requestMicPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        @JavascriptInterface
        fun stopSpeechCaptions() {
            if (::nativeAiProcessor.isInitialized) {
                nativeAiProcessor.stopSpeechRecognition()
            }
        }

        @JavascriptInterface
        fun pruneNativeTextures(activeKeysJson: String) {
            val activeSet = HashSet<String>()
            try {
                val arr = JSONArray(activeKeysJson)
                for (i in 0 until arr.length()) {
                    val key = arr.optString(i, "")
                    if (key.isNotBlank()) activeSet.add(key)
                }
            } catch (_: Exception) {}
            nativeGpuPreview?.pruneTextures(activeSet)
        }

        @JavascriptInterface
        fun captureNativePreviewSnapshot(maxW: Int, maxH: Int): String {
            return nativeGpuPreview?.captureSnapshotBase64(maxW, maxH) ?: ""
        }

        @JavascriptInterface
        fun sampleNativePreviewColor(normX: Float, normY: Float): String {
            return nativeGpuPreview?.sampleColorHexAt(normX, normY) ?: ""
        }

        @JavascriptInterface
        fun sampleNativePreviewLayerColor(normX: Float, normY: Float, layerId: String): String {
            return nativeGpuPreview?.sampleColorHexAt(normX, normY, layerId) ?: ""
        }

        @JavascriptInterface
        fun updateNativeChromaParams(layerId: String, chromaJson: String): Boolean {
            return nativeGpuPreview?.updateChromaParams(layerId, chromaJson) ?: false
        }

        @JavascriptInterface
        fun updateNativePreviewTimes(playing: Boolean, packedTimes: String) {
            nativeGpuPreview?.updateLayerTimes(playing, packedTimes)
        }

        @JavascriptInterface
        fun updateNativeParticleFrame(
            playing: Boolean,
            packedTimes: String,
            batchHeaderJson: String,
            packedFloatsBase64: String
        ): Boolean {
            return nativeGpuPreview?.updateParticleBatchesAndTimes(
                playing,
                packedTimes,
                batchHeaderJson,
                packedFloatsBase64
            ) ?: false
        }

        @JavascriptInterface
        fun setNativeBakedPlaybackChunk(headerJson: String, packedBase64: String): Boolean {
            return nativeGpuPreview?.setBakedPlaybackChunk(headerJson, packedBase64) ?: false
        }

        @JavascriptInterface
        fun stepNativeBakedFrame(frame: Double, playing: Boolean): Boolean {
            return nativeGpuPreview?.stepBakedFrame(frame, playing) ?: false
        }

        @JavascriptInterface
        fun pauseNativePreviewDecoders() {
            nativeGpuPreview?.pauseAndReleaseDecoders()
        }

        @JavascriptInterface
        fun getNativePlayerCapabilities(): String {
            return nativeGpuPreview?.getCapabilitiesJson()?.toString() ?: "{}"
        }

        @JavascriptInterface
        fun enqueueVideoProxies(itemsJson: String) {
            try {
                val arr = JSONArray(itemsJson)
                enqueueHdVideosFromJsonArray(arr)
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun getProxyWorkerStatusJson(): String {
            return if (::videoProxyWorker.isInitialized) {
                videoProxyWorker.getStatusJson().toString()
            } else {
                "{}"
            }
        }

        @JavascriptInterface
        fun setPreviewPlaybackActive(playing: Boolean) {
            nativeGpuPreview?.setPlaybackSessionActive(playing)
            if (::videoProxyWorker.isInitialized) {
                videoProxyWorker.setPlaybackActive(playing)
            }
        }

        @JavascriptInterface
        fun startNativeStabilizerAnalysis(paramsJson: String): Boolean {
            return try {
                if (!::nativeVideoAnalyzer.isInitialized) return false
                nativeVideoAnalyzer.startStabilizerJob(JSONObject(paramsJson))
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun startNativeSceneTrackAnalysis(paramsJson: String): Boolean {
            return try {
                if (!::nativeVideoAnalyzer.isInitialized) return false
                nativeVideoAnalyzer.startSceneTrackJob(JSONObject(paramsJson))
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun startNativePointTrackAnalysis(paramsJson: String): Boolean {
            return try {
                if (!::nativeVideoAnalyzer.isInitialized) return false
                nativeVideoAnalyzer.startPointTrackJob(JSONObject(paramsJson))
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun isOpenCvAvailable(): Boolean {
            return try {
                OpenCvVisionEngine.isAvailable()
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun startNativeDetectFeatures(paramsJson: String): Boolean {
            return try {
                if (!::nativeVideoAnalyzer.isInitialized) return false
                nativeVideoAnalyzer.startDetectFeaturesJob(JSONObject(paramsJson))
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun startNativeMultiPointTrackAnalysis(paramsJson: String): Boolean {
            return try {
                if (!::nativeVideoAnalyzer.isInitialized) return false
                nativeVideoAnalyzer.startPointTrackJob(JSONObject(paramsJson))
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun startNativePlanarTrackAnalysis(paramsJson: String): Boolean {
            return try {
                if (!::nativeVideoAnalyzer.isInitialized) return false
                nativeVideoAnalyzer.startPlanarTrackJob(JSONObject(paramsJson))
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun cancelNativeAnalysis(jobId: String) {
            try {
                if (::nativeVideoAnalyzer.isInitialized) {
                    nativeVideoAnalyzer.cancel(jobId)
                }
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun searchOpenverseAudioAsync(
            reqId: String,
            query: String,
            category: String,
            page: Int,
            licenseFilter: String
        ) {
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::audioLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Audio library belum siap")
                    } else {
                        audioLibraryManager.searchOpenverseAudio(query, category, page, licenseFilter)
                    }
                }
                val idLit = JSONObject.quote(reqId)
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onOpenverseSearchResult && window.__mfNative.onOpenverseSearchResult($idLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun downloadOpenverseAudioAsync(reqId: String, trackJson: String, category: String) {
            val ovId = try { JSONObject(trackJson).optString("id", "") } catch (_: Exception) { "" }
            val reqLit = JSONObject.quote(reqId)
            val ovLit = JSONObject.quote(ovId)
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::audioLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Audio library belum siap")
                    } else {
                        audioLibraryManager.downloadTrackToCategoryFolder(trackJson, category) { pct ->
                            evalJs("window.__mfNative && window.__mfNative.onAudioDownloadProgress && window.__mfNative.onAudioDownloadProgress($reqLit, $ovLit, $pct);")
                        }
                    }
                }
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onAudioDownloadComplete && window.__mfNative.onAudioDownloadComplete($reqLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun listDownloadedAudioJson(): String {
            return try {
                if (!::audioLibraryManager.isInitialized) {
                    "{\"ok\":false,\"musik\":[],\"effect\":[]}"
                } else {
                    audioLibraryManager.listDownloadedAudioByCategory().toString()
                }
            } catch (_: Exception) {
                "{\"ok\":false,\"musik\":[],\"effect\":[]}"
            }
        }

        @JavascriptInterface
        fun deleteDownloadedAudio(mediaId: String, category: String): String {
            return try {
                if (!::audioLibraryManager.isInitialized) {
                    "{\"ok\":false}"
                } else {
                    audioLibraryManager.deleteDownloadedAudio(mediaId, category).toString()
                }
            } catch (_: Exception) {
                "{\"ok\":false}"
            }
        }

        @JavascriptInterface
        fun fetchNotoAnimatedIndexAsync(reqId: String, forceRefresh: Boolean) {
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::stickerLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Stiker library belum siap")
                    } else {
                        stickerLibraryManager.fetchNotoAnimatedIndex(forceRefresh)
                    }
                }
                val idLit = JSONObject.quote(reqId)
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onStickerBridgeResult && window.__mfNative.onStickerBridgeResult($idLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun searchOpenverseGifStickersAsync(reqId: String, query: String, page: Int) {
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::stickerLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Stiker library belum siap")
                    } else {
                        stickerLibraryManager.searchOpenverseGifStickers(query, page)
                    }
                }
                val idLit = JSONObject.quote(reqId)
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onStickerBridgeResult && window.__mfNative.onStickerBridgeResult($idLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun downloadStickerAssetAsync(reqId: String, stickerJson: String) {
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::stickerLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Stiker library belum siap")
                    } else {
                        stickerLibraryManager.downloadStickerAsset(stickerJson)
                    }
                }
                val idLit = JSONObject.quote(reqId)
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onStickerBridgeResult && window.__mfNative.onStickerBridgeResult($idLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun searchPixabayMediaAsync(
            reqId: String,
            mediaType: String,
            query: String,
            orientation: String,
            page: Int,
            subType: String
        ) {
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::pixabayLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Pustaka Pixabay belum siap")
                    } else {
                        pixabayLibraryManager.searchPixabayMedia(mediaType, query, orientation, page, subType)
                    }
                }
                val idLit = JSONObject.quote(reqId)
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onPixabaySearchResult && window.__mfNative.onPixabaySearchResult($idLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun downloadPixabayAssetAsync(reqId: String, itemJson: String) {
            val pxId = try {
                val o = JSONObject(itemJson)
                o.optString("pixabayId", o.optString("id", ""))
            } catch (_: Exception) { "" }
            val reqLit = JSONObject.quote(reqId)
            val pxLit = JSONObject.quote(pxId)
            ioScope.launch {
                val resJson = withContext(Dispatchers.IO) {
                    if (!::pixabayLibraryManager.isInitialized) {
                        JSONObject().put("ok", false).put("error", "Pustaka Pixabay belum siap")
                    } else {
                        pixabayLibraryManager.downloadPixabayAsset(itemJson) { pct ->
                            evalJs("window.__mfNative && window.__mfNative.onPixabayDownloadProgress && window.__mfNative.onPixabayDownloadProgress($reqLit, $pxLit, $pct);")
                        }
                    }
                }
                val dataLit = resJson.toString()
                evalJs("window.__mfNative && window.__mfNative.onPixabayDownloadComplete && window.__mfNative.onPixabayDownloadComplete($reqLit, $dataLit);")
            }
        }

        @JavascriptInterface
        fun listDownloadedPixabayJson(): String {
            return try {
                if (!::pixabayLibraryManager.isInitialized) {
                    "{\"ok\":false,\"images\":[],\"videos\":[]}"
                } else {
                    pixabayLibraryManager.listDownloadedPixabayMedia().toString()
                }
            } catch (_: Exception) {
                "{\"ok\":false,\"images\":[],\"videos\":[]}"
            }
        }

        @JavascriptInterface
        fun deleteDownloadedPixabayMedia(mediaId: String): String {
            return try {
                if (!::pixabayLibraryManager.isInitialized) {
                    "{\"ok\":false}"
                } else {
                    pixabayLibraryManager.deleteDownloadedPixabayMedia(mediaId).toString()
                }
            } catch (_: Exception) {
                "{\"ok\":false}"
            }
        }

        @JavascriptInterface
        fun getSystemTelemetryJson(): String {
            val out = JSONObject()
            try {
                // RAM telemetry (real device & app memory via ActivityManager + Debug)
                val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                val mi = ActivityManager.MemoryInfo()
                var ramAvailMbVal = 0.0
                var ramThresholdMbVal = 0.0
                if (am != null) {
                    am.getMemoryInfo(mi)
                    val totalMb = (mi.totalMem / (1024.0 * 1024.0))
                    val availMb = (mi.availMem / (1024.0 * 1024.0))
                    val thresholdMb = (mi.threshold / (1024.0 * 1024.0))
                    ramAvailMbVal = availMb
                    ramThresholdMbVal = thresholdMb
                    val usedMb = (totalMb - availMb).coerceAtLeast(0.0)
                    val pct = if (totalMb > 0.0) ((usedMb / totalMb) * 100.0).coerceIn(0.0, 100.0) else 0.0
                    out.put("ramTotalMb", Math.round(totalMb))
                    out.put("ramUsedMb", Math.round(usedMb))
                    out.put("ramAvailMb", Math.round(availMb))
                    out.put("ramThresholdMb", Math.round(thresholdMb))
                    out.put("ramPercent", Math.round(pct * 10.0) / 10.0)
                    out.put("ramLowMemory", mi.lowMemory)
                }

                val memInfo = Debug.MemoryInfo()
                Debug.getMemoryInfo(memInfo)
                val appPssMb = memInfo.totalPss / 1024.0
                val nativePssMb = memInfo.nativePss / 1024.0
                val rt = Runtime.getRuntime()
                val heapUsedMb = (rt.totalMemory() - rt.freeMemory()) / (1024.0 * 1024.0)
                val heapMaxMb = rt.maxMemory() / (1024.0 * 1024.0)
                val nativeHeapAllocMb = Debug.getNativeHeapAllocatedSize() / (1024.0 * 1024.0)
                val nativeHeapSizeMb = Debug.getNativeHeapSize() / (1024.0 * 1024.0)
                val procState = ActivityManager.RunningAppProcessInfo()
                try { ActivityManager.getMyMemoryState(procState) } catch (_: Exception) {}
                val recentTrim = if (SystemClock.uptimeMillis() - lastTrimMemoryAtMs < 30_000L) lastTrimMemoryLevel else 0
                val effectiveTrim = maxOf(procState.lastTrimLevel, recentTrim)
                val memoryPressure = when {
                    mi.lowMemory ||
                        effectiveTrim >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE ||
                        effectiveTrim >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> "Critical"
                    effectiveTrim >= ComponentCallbacks2.TRIM_MEMORY_MODERATE ||
                        effectiveTrim >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW -> "High"
                    effectiveTrim >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE ||
                        effectiveTrim >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND ||
                        (ramThresholdMbVal > 0.0 && ramAvailMbVal <= ramThresholdMbVal * 1.15) -> "Moderate"
                    else -> "Normal"
                }

                out.put("appPssMb", Math.round(appPssMb * 10.0) / 10.0)
                out.put("nativePssMb", Math.round(nativePssMb * 10.0) / 10.0)
                out.put("jvmHeapUsedMb", Math.round(heapUsedMb * 10.0) / 10.0)
                out.put("jvmHeapMaxMb", Math.round(heapMaxMb))
                out.put("nativeHeapAllocatedMb", Math.round(nativeHeapAllocMb * 10.0) / 10.0)
                out.put("nativeHeapSizeMb", Math.round(nativeHeapSizeMb * 10.0) / 10.0)
                out.put("lastTrimLevel", effectiveTrim)
                out.put("memoryPressure", memoryPressure)
                out.put("cpuCores", rt.availableProcessors())
                out.put("activeThreads", Thread.activeCount())
                out.put("gpuUtilSupported", false)

                // CPU telemetry: try /proc/stat delta first, then fallback to Process CPU time delta
                var sysCpuPercent = -1.0
                try {
                    val line = File("/proc/stat").bufferedReader().use { it.readLine() }
                    if (line != null && line.startsWith("cpu ")) {
                        val parts = line.trim().split(Regex("\\s+"))
                        if (parts.size >= 5) {
                            var total = 0L
                            for (i in 1 until parts.size) {
                                total += parts[i].toLongOrNull() ?: 0L
                            }
                            val idle = (parts[4].toLongOrNull() ?: 0L) + (parts.getOrNull(5)?.toLongOrNull() ?: 0L)
                            if (prevSysCpuTotal >= 0L && total > prevSysCpuTotal) {
                                val dTotal = (total - prevSysCpuTotal).toDouble()
                                val dIdle = (idle - prevSysCpuIdle).coerceAtLeast(0L).toDouble()
                                sysCpuPercent = (((dTotal - dIdle) / dTotal) * 100.0).coerceIn(0.0, 100.0)
                            }
                            prevSysCpuTotal = total
                            prevSysCpuIdle = idle
                        }
                    }
                } catch (_: Exception) {}

                val nowWall = SystemClock.elapsedRealtime()
                val nowProcCpu = Process.getElapsedCpuTime()
                var appCpuPercent = 0.0
                if (prevProcWallMs > 0L && nowWall > prevProcWallMs && nowProcCpu >= prevProcCpuMs) {
                    val dWall = (nowWall - prevProcWallMs).toDouble() * rt.availableProcessors().coerceAtLeast(1)
                    val dProc = (nowProcCpu - prevProcCpuMs).toDouble()
                    appCpuPercent = ((dProc / dWall) * 100.0).coerceIn(0.0, 100.0)
                }
                prevProcWallMs = nowWall
                prevProcCpuMs = nowProcCpu

                out.put("cpuSystemPercent", if (sysCpuPercent >= 0.0) Math.round(sysCpuPercent * 10.0) / 10.0 else JSONObject.NULL)
                out.put("cpuAppPercent", Math.round(appCpuPercent * 10.0) / 10.0)
                out.put("cpuSource", if (sysCpuPercent >= 0.0) "system_proc_stat" else "app_process_time")

                // Thermal status (API 29+) + Hardware temperature detectors (only real API data, no estimates)
                var thermalSupported = false
                var headroomSupported = false
                var thermalLabel = "Unsupported"
                var thermalCode = -1
                var thermalHeadroom = -1f
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                    if (pm != null) {
                        thermalSupported = true
                        thermalCode = pm.currentThermalStatus
                        thermalLabel = when (thermalCode) {
                            PowerManager.THERMAL_STATUS_NONE -> "None (Cool)"
                            PowerManager.THERMAL_STATUS_LIGHT -> "Light"
                            PowerManager.THERMAL_STATUS_MODERATE -> "Moderate"
                            PowerManager.THERMAL_STATUS_SEVERE -> "Severe"
                            PowerManager.THERMAL_STATUS_CRITICAL -> "Critical"
                            PowerManager.THERMAL_STATUS_EMERGENCY -> "Emergency"
                            PowerManager.THERMAL_STATUS_SHUTDOWN -> "Shutdown"
                            else -> "Unknown"
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            try {
                                val hr = pm.getThermalHeadroom(0)
                                if (!hr.isNaN() && hr >= 0f) {
                                    thermalHeadroom = hr
                                    headroomSupported = true
                                }
                            } catch (_: Exception) {}
                        }
                    }
                }
                val isThrottling = (thermalSupported && thermalCode >= PowerManager.THERMAL_STATUS_SEVERE) ||
                    (headroomSupported && thermalHeadroom >= 1.0f)
                val throttlingReason = when {
                    thermalSupported && thermalCode >= PowerManager.THERMAL_STATUS_SEVERE -> "OS Thermal Status: $thermalLabel"
                    headroomSupported && thermalHeadroom >= 1.0f -> "Thermal Headroom >= 100%"
                    !thermalSupported && !headroomSupported -> "Unsupported"
                    else -> "None"
                }

                val tempSensors = JSONArray()
                var batteryTempC: Double? = null
                var cpuTempC: Double? = null
                var gpuTempC: Double? = null
                var maxSensorTempC: Double? = null

                fun recordTempSensor(label: String, tempC: Double, zone: String, source: String) {
                    if (!tempC.isFinite() || tempC < -10.0 || tempC > 130.0) return
                    val rounded = Math.round(tempC * 10.0) / 10.0
                    tempSensors.put(JSONObject().apply {
                        put("label", label)
                        put("tempC", rounded)
                        put("zone", zone)
                        put("source", source)
                    })
                    if (maxSensorTempC == null || rounded > maxSensorTempC!!) maxSensorTempC = rounded
                    val low = "${label} ${zone}".lowercase(Locale.US)
                    if (cpuTempC == null && (low.contains("cpu") || low.contains("soc") || low.contains("ap"))) {
                        cpuTempC = rounded
                    }
                    if (gpuTempC == null && (low.contains("gpu") || low.contains("g3d"))) {
                        gpuTempC = rounded
                    }
                }

                try {
                    val battIntent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                    val rawTemp = battIntent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
                    if (rawTemp != Int.MIN_VALUE && rawTemp > 0) {
                        val bTemp = rawTemp / 10.0
                        if (bTemp in 0.0..100.0) {
                            batteryTempC = Math.round(bTemp * 10.0) / 10.0
                            recordTempSensor("Baterai", bTemp, "battery", "BatteryManager")
                        }
                    }
                } catch (_: Exception) {}

                // Read /sys/class/thermal/thermal_zone* if readable by app UID
                try {
                    for (zi in 0..24) {
                        val zoneDir = File("/sys/class/thermal/thermal_zone$zi")
                        if (!zoneDir.exists() || !zoneDir.canRead()) continue
                        val typeFile = File(zoneDir, "type")
                        val tempFile = File(zoneDir, "temp")
                        if (!tempFile.canRead()) continue
                        val rawVal = tempFile.readText().trim().toDoubleOrNull() ?: continue
                        val cVal = if (rawVal > 200.0 || rawVal < -200.0) rawVal / 1000.0 else rawVal
                        if (cVal <= 0.5 || cVal >= 130.0) continue
                        val zType = try { typeFile.readText().trim() } catch (_: Exception) { "zone$zi" }
                        val low = zType.lowercase(Locale.US)
                        val friendly = when {
                            low.contains("cpu") || low.contains("tsens") -> "CPU (${zType})"
                            low.contains("gpu") || low.contains("g3d") -> "GPU (${zType})"
                            low.contains("batt") -> "Baterai (${zType})"
                            low.contains("skin") || low.contains("xo") || low.contains("pmic") -> "Bodi/PMIC (${zType})"
                            else -> "Sensor ${zType}"
                        }
                        recordTempSensor(friendly, cVal, zType, "sysfs")
                        if (tempSensors.length() >= 8) break
                    }
                } catch (_: Exception) {}

                // Fallback: HardwarePropertiesManager if allowed by OS/device
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    try {
                        val hpm = getSystemService(Context.HARDWARE_PROPERTIES_SERVICE) as? HardwarePropertiesManager
                        if (hpm != null) {
                            val types = listOf(
                                HardwarePropertiesManager.DEVICE_TEMPERATURE_CPU to "CPU",
                                HardwarePropertiesManager.DEVICE_TEMPERATURE_GPU to "GPU",
                                HardwarePropertiesManager.DEVICE_TEMPERATURE_BATTERY to "Baterai",
                                HardwarePropertiesManager.DEVICE_TEMPERATURE_SKIN to "Bodi/Skin"
                            )
                            for ((tCode, tName) in types) {
                                val vals = hpm.getDeviceTemperatures(tCode, HardwarePropertiesManager.TEMPERATURE_CURRENT)
                                for (v in vals) {
                                    if (!v.isNaN() && v != HardwarePropertiesManager.UNDEFINED_TEMPERATURE && v in 1f..125f) {
                                        recordTempSensor(tName, v.toDouble(), tName.lowercase(Locale.US), "HardwarePropertiesManager")
                                        break
                                    }
                                }
                            }
                        }
                    } catch (_: Exception) {}
                }

                out.put("thermalSupported", thermalSupported)
                out.put("headroomSupported", headroomSupported)
                out.put("thermalCode", thermalCode)
                out.put("thermalLabel", thermalLabel)
                out.put("thermalHeadroom", if (thermalHeadroom >= 0f) Math.round(thermalHeadroom * 100.0) / 100.0 else JSONObject.NULL)
                out.put("isThrottling", if (thermalSupported || headroomSupported) isThrottling else JSONObject.NULL)
                out.put("throttlingReason", throttlingReason)
                out.put("batteryTempC", batteryTempC ?: JSONObject.NULL)
                out.put("cpuTempC", cpuTempC ?: JSONObject.NULL)
                out.put("gpuTempC", gpuTempC ?: JSONObject.NULL)
                out.put("maxSensorTempC", maxSensorTempC ?: JSONObject.NULL)
                out.put("temperatures", tempSensors)
                out.put("tempAvailable", tempSensors.length() > 0 || headroomSupported)
                out.put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
                out.put("sdkInt", Build.VERSION.SDK_INT)

                // GPU telemetry from NativeGpuPreviewView & MediaCodec capabilities
                val gpuMetrics = nativeGpuPreview?.getRuntimeMetrics() ?: JSONObject()
                val caps = nativeGpuPreview?.getCapabilitiesJson() ?: JSONObject()
                out.put("gpu", gpuMetrics)
                out.put("hwDecoders", caps.optInt("hwVideoDecoders", 0))
                out.put("swDecoders", caps.optInt("swVideoDecoders", 0))
                if (::videoProxyWorker.isInitialized) {
                    out.put("proxy", videoProxyWorker.getStatusJson())
                }
            } catch (e: Exception) {
                out.put("error", e.message ?: "telemetry_error")
            }
            return out.toString()
        }

        @JavascriptInterface
        fun getRuntimeLogsJson(): String {
            return try {
                NativeRuntimeLogStore.toJsonArrayString()
            } catch (_: Exception) {
                "[]"
            }
        }

        @JavascriptInterface
        fun clearRuntimeLogsNative() {
            NativeRuntimeLogStore.clear()
        }

        @JavascriptInterface
        fun copyTextToClipboard(text: String): Boolean {
            return try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return false
                cm.setPrimaryClip(ClipData.newPlainText("Lukris Diagnostic Report", text))
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun exportDiagnosticReportFile(suggestedName: String, content: String) {
            runOnUiThread {
                try {
                    pendingDiagnosticToExport = content
                    val safeName = suggestedName.ifBlank { "lukris_diagnostic_report.txt" }
                    createDiagnosticReportLauncher.launch(safeName)
                } catch (_: Exception) {
                    pendingDiagnosticToExport = null
                    evalJs("window.__mfNative && window.__mfNative.onDiagnosticReportExported && window.__mfNative.onDiagnosticReportExported(false);")
                }
            }
        }
    }
}
