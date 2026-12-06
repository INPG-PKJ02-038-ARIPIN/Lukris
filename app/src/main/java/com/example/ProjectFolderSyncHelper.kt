package com.example

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Mengelola folder otomatis `Internal/Documents/Lukris`:
 * - Pada peluncuran / instalasi pertama, otomatis membuat folder `Documents/Lukris` jika belum ada.
 * - Jika sudah ada file project (`.mfproj.json` / `.json`) di `Documents/Lukris`, otomatis memindai dan menampilkannya.
 * - Menyimpan data JSON timeline & lokasi media referensinya tanpa menggandakan file media pengguna.
 */
class ProjectFolderSyncHelper(
    private val context: Context,
    @Suppress("UNUSED_PARAMETER") private val storageHelper: MediaStorageHelper
) {
    private val syncLock = Any()
    private val cachedExternalUrisByProjId = ConcurrentHashMap<String, Pair<String, Uri>>()

    companion object {
        const val FOLDER_NAME = "Lukris"
        const val DISPLAY_FOLDER_PATH = "Documents/Lukris"
        private const val PROJ_EXT = ".mfproj.json"
        private const val WORKSPACE_MARKER_NAME = "lukris_workspace.txt"
        private const val MAX_JSON_BYTES = 16L * 1024L * 1024L
    }

    @Suppress("DEPRECATION")
    private fun getDirectLukrisDir(): File {
        val docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
        return File(docs, FOLDER_NAME)
    }

    fun getStatusJson(): JSONObject {
        val exists = isLukrisFolderPresent()
        return JSONObject().apply {
            put("folderPresent", exists)
            put("folderLabel", DISPLAY_FOLDER_PATH)
            put("defaultMirrorPath", DISPLAY_FOLDER_PATH)
        }
    }

    fun isLukrisFolderPresent(): Boolean {
        val dir = getDirectLukrisDir()
        if (dir.exists() && dir.isDirectory) return true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return queryMediaStoreDocumentsLukris().isNotEmpty()
        }
        return false
    }

    /**
     * Memastikan folder `Internal/Documents/Lukris` tersedia.
     * Jika belum ada, otomatis dibuat lewat File.mkdirs() dan/atau MediaStore.Files (Android 10+).
     */
    fun ensureLukrisFolderExists(): Boolean {
        synchronized(syncLock) {
            val dir = getDirectLukrisDir()
            if (dir.exists() && dir.isDirectory) return true

            try {
                if (dir.mkdirs() || (dir.exists() && dir.isDirectory)) {
                    return true
                }
            } catch (_: Exception) {}

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    val existing = queryMediaStoreDocumentsLukris()
                    if (existing.isNotEmpty() || (dir.exists() && dir.isDirectory)) {
                        return true
                    }
                    val resolver = context.contentResolver
                    val collection = MediaStore.Files.getContentUri("external")
                    val values = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, WORKSPACE_MARKER_NAME)
                        put(MediaStore.MediaColumns.MIME_TYPE, "text/plain")
                        put(MediaStore.MediaColumns.RELATIVE_PATH, DISPLAY_FOLDER_PATH)
                        put(MediaStore.MediaColumns.IS_PENDING, 1)
                    }
                    val uri = resolver.insert(collection, values)
                    if (uri != null) {
                        resolver.openOutputStream(uri, "wt")?.use { out ->
                            val note = "LUKRIS Studio Project Folder (Internal/Documents/Lukris)\n"
                            out.write(note.toByteArray(Charsets.UTF_8))
                            out.flush()
                        }
                        values.clear()
                        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                        resolver.update(uri, values, null, null)
                        return true
                    }
                } catch (e: Exception) {
                    NativeRuntimeLogStore.log("storage", "warn", "Buat Documents/Lukris MediaStore gagal: ${e.message}", "ProjectFolderSync")
                }
            }
            return dir.exists() && dir.isDirectory
        }
    }

    fun syncProjectToExternal(rawProjectJson: String) {
        if (rawProjectJson.isBlank()) return
        val projObj = try { JSONObject(rawProjectJson) } catch (_: Exception) { return }
        val projId = projObj.optString("id", "").trim()
        if (projId.isEmpty()) return

        ensureLukrisFolderExists()
        val safeTitle = sanitizeFileSegment(projObj.optString("name", "Untitled_Project"))
        val targetFileName = "${safeTitle}__${projId}${PROJ_EXT}"
        val cleanPayloadText = projObj.toString()

        synchronized(syncLock) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                if (writeProjectViaMediaStore(projId, targetFileName, cleanPayloadText)) {
                    return
                }
            }
            writeProjectDirect(projId, targetFileName, cleanPayloadText)
        }
    }

    fun deleteExternalProject(projectId: String) {
        val cleanId = projectId.trim()
        if (cleanId.isEmpty()) return
        cachedExternalUrisByProjId.remove(cleanId)
        synchronized(syncLock) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    val rows = queryMediaStoreDocumentsLukris()
                    for ((uri, name, _) in rows) {
                        if (isProjectFileForId(name, cleanId)) {
                            try { context.contentResolver.delete(uri, null, null) } catch (_: Exception) {}
                        }
                    }
                } catch (_: Exception) {}
            }
            try {
                val dir = getDirectLukrisDir()
                dir.listFiles()?.forEach { f ->
                    if (f.isFile && isProjectFileForId(f.name, cleanId)) {
                        try { f.delete() } catch (_: Exception) {}
                    }
                }
            } catch (_: Exception) {}
        }
    }

    fun scanAndRestoreExternalProjects(): JSONObject {
        synchronized(syncLock) {
            val folderPresent = ensureLukrisFolderExists()
            val projectsArr = JSONArray()
            val externalIdsArr = JSONArray()
            val seenIds = HashSet<String>()
            val restoredMediaMap = LinkedHashMap<String, JSONObject>()

            val foundDirect = scanFromDirectLukrisDir(seenIds, externalIdsArr, projectsArr, restoredMediaMap)
            val foundMediaStore = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                scanFromMediaStoreLukris(seenIds, externalIdsArr, projectsArr, restoredMediaMap)
            } else {
                false
            }

            val source = when {
                foundDirect && foundMediaStore -> "documents_lukris"
                foundDirect -> "documents_lukris_direct"
                foundMediaStore -> "documents_lukris_mediastore"
                folderPresent -> "documents_lukris_empty"
                else -> "none"
            }

            val restoredMediaArr = JSONArray()
            for (item in restoredMediaMap.values) restoredMediaArr.put(item)

            return JSONObject().apply {
                put("folderPresent", folderPresent)
                put("folderLabel", DISPLAY_FOLDER_PATH)
                put("defaultMirrorPath", DISPLAY_FOLDER_PATH)
                put("source", source)
                put("externalIds", externalIdsArr)
                put("projects", projectsArr)
                put("restoredMediaItems", restoredMediaArr)
                put("restoredFonts", JSONArray())
            }
        }
    }

    private fun writeProjectViaMediaStore(
        projId: String,
        targetFileName: String,
        jsonText: String
    ): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        return try {
            val resolver = context.contentResolver
            val cached = cachedExternalUrisByProjId[projId]
            if (cached != null && cached.first == targetFileName) {
                val directOk = try {
                    resolver.openOutputStream(cached.second, "wt")?.use { out ->
                        out.write(jsonText.toByteArray(Charsets.UTF_8))
                        out.flush()
                        true
                    } ?: false
                } catch (_: Exception) {
                    false
                }
                if (directOk) {
                    return true
                }
                cachedExternalUrisByProjId.remove(projId)
            }

            val collection = MediaStore.Files.getContentUri("external")
            val oldMatches = queryMediaStoreDocumentsLukris()
                .filter { isProjectFileForId(it.second, projId) }

            var targetUri: Uri? = null
            for ((uri, name, _) in oldMatches) {
                if (name == targetFileName && targetUri == null) {
                    targetUri = uri
                } else {
                    try { resolver.delete(uri, null, null) } catch (_: Exception) {}
                }
            }

            if (targetUri == null) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, targetFileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, DISPLAY_FOLDER_PATH)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                targetUri = resolver.insert(collection, values)
                if (targetUri != null) {
                    resolver.openOutputStream(targetUri, "wt")?.use { out ->
                        out.write(jsonText.toByteArray(Charsets.UTF_8))
                        out.flush()
                    }
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    resolver.update(targetUri, values, null, null)
                    cachedExternalUrisByProjId[projId] = targetFileName to targetUri
                    true
                } else {
                    false
                }
            } else {
                resolver.openOutputStream(targetUri, "wt")?.use { out ->
                    out.write(jsonText.toByteArray(Charsets.UTF_8))
                    out.flush()
                }
                cachedExternalUrisByProjId[projId] = targetFileName to targetUri
                true
            }
        } catch (e: Exception) {
            cachedExternalUrisByProjId.remove(projId)
            NativeRuntimeLogStore.log("storage", "warn", "Simpan project Documents/Lukris gagal: ${e.message}", "ProjectFolderSync")
            false
        }
    }

    private fun writeProjectDirect(projId: String, targetFileName: String, jsonText: String) {
        try {
            val dir = getDirectLukrisDir().apply { mkdirs() }
            if (!dir.canWrite()) return
            dir.listFiles()?.forEach { f ->
                if (f.isFile && isProjectFileForId(f.name, projId) && f.name != targetFileName) {
                    try { f.delete() } catch (_: Exception) {}
                }
            }
            File(dir, targetFileName).writeText(jsonText, Charsets.UTF_8)
        } catch (_: Exception) {}
    }

    private fun scanFromDirectLukrisDir(
        seenIds: MutableSet<String>,
        externalIdsArr: JSONArray,
        projectsArr: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>
    ): Boolean {
        val dir = getDirectLukrisDir()
        if (!dir.exists() || !dir.isDirectory) return false
        val files = dir.listFiles() ?: return false
        var foundAny = false
        for (f in files) {
            if (!f.isFile || !isProjectJsonFileName(f.name) || f.length() > MAX_JSON_BYTES) continue
            val text = try { f.readText(Charsets.UTF_8) } catch (_: Exception) { null } ?: continue
            if (ingestProjectJsonText(text, seenIds, externalIdsArr, projectsArr, restoredMediaMap)) {
                foundAny = true
            }
        }
        return foundAny
    }

    private fun scanFromMediaStoreLukris(
        seenIds: MutableSet<String>,
        externalIdsArr: JSONArray,
        projectsArr: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>
    ): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        val rows = queryMediaStoreDocumentsLukris().filter { isProjectJsonFileName(it.second) }
        if (rows.isEmpty()) return false
        var foundAny = false
        for ((uri, name, size) in rows) {
            if (size > MAX_JSON_BYTES) continue
            val text = try {
                context.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            } catch (_: Exception) { null } ?: continue
            if (ingestProjectJsonText(text, seenIds, externalIdsArr, projectsArr, restoredMediaMap, uri, name)) {
                foundAny = true
            }
        }
        return foundAny
    }

    private fun ingestProjectJsonText(
        text: String,
        seenIds: MutableSet<String>,
        externalIdsArr: JSONArray,
        projectsArr: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>,
        sourceUri: Uri? = null,
        sourceFileName: String? = null
    ): Boolean {
        val projObj = try { JSONObject(text) } catch (_: Exception) { return false }
        val projId = projObj.optString("id", "").trim()
        val layers = projObj.optJSONArray("layers") ?: return false
        if (projId.isEmpty() || seenIds.contains(projId)) return false
        if (sourceUri != null && !sourceFileName.isNullOrEmpty()) {
            cachedExternalUrisByProjId[projId] = sourceFileName to sourceUri
        }
        seenIds.add(projId)
        externalIdsArr.put(projId)
        extractMediaRefsWithoutCopying(projObj, layers, restoredMediaMap)
        projectsArr.put(projObj)
        return true
    }

    /**
     * Membaca metadata & lokasi referensi file media dari project JSON TANPA menyalin/menduplikat file aslinya.
     */
    private fun extractMediaRefsWithoutCopying(
        projObj: JSONObject,
        layers: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>
    ) {
        val refs = projObj.optJSONArray("mediaRefs") ?: projObj.optJSONArray("_externalMediaManifest")
        if (refs != null) {
            for (i in 0 until refs.length()) {
                val r = refs.optJSONObject(i) ?: continue
                val id = r.optString("id", "").trim()
                if (id.isNotEmpty() && !restoredMediaMap.containsKey(id)) {
                    restoredMediaMap[id] = r
                }
            }
        }
        for (i in 0 until layers.length()) {
            val layer = layers.optJSONObject(i) ?: continue
            val mediaId = layer.optString("mediaId", "").trim()
            if (mediaId.isEmpty() || restoredMediaMap.containsKey(mediaId)) continue
            val fileName = layer.optString("fileName", "").trim().ifEmpty {
                extractFileNameFromAppUrl(layer.optString("mediaUrl", ""))
            }
            if (fileName.isNotEmpty() || layer.has("sourceUri") || layer.has("sourcePath")) {
                restoredMediaMap[mediaId] = JSONObject().apply {
                    put("id", mediaId)
                    put("name", layer.optString("name", fileName.ifEmpty { "Media" }))
                    put("type", layer.optString("type", guessTypeFromName(fileName)))
                    put("mimeType", guessMime(fileName))
                    put("fileName", fileName)
                    put("url", layer.optString("mediaUrl", if (fileName.isNotEmpty()) "https://${MediaStorageHelper.APP_HOST}/media/$fileName" else ""))
                    put("sourceUri", layer.optString("sourceUri", ""))
                    put("sourcePath", layer.optString("sourcePath", ""))
                    put("displayPath", layer.optString("displayPath", layer.optString("sourcePath", "")))
                    put("width", layer.optInt("naturalWidth", 1280))
                    put("height", layer.optInt("naturalHeight", 720))
                    put("durationMs", layer.optLong("mediaDurationMs", 5000L))
                }
            }
        }
    }

    private fun queryMediaStoreDocumentsLukris(): List<Triple<Uri, String, Long>> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return emptyList()
        val out = ArrayList<Triple<Uri, String, Long>>()
        val collection = MediaStore.Files.getContentUri("external")
        val normalized = "$DISPLAY_FOLDER_PATH/"
        val projection = arrayOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.RELATIVE_PATH
        )
        try {
            context.contentResolver.query(
                collection,
                projection,
                "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                arrayOf("$normalized%"),
                null
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(MediaStore.MediaColumns._ID)
                val nameIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
                val relIdx = cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
                while (cursor.moveToNext()) {
                    val rowRel = if (relIdx >= 0) (cursor.getString(relIdx) ?: "") else ""
                    if (!rowRel.trimEnd('/').equals(DISPLAY_FOLDER_PATH, ignoreCase = true)) continue
                    val rowId = if (idIdx >= 0) cursor.getLong(idIdx) else continue
                    val name = if (nameIdx >= 0) (cursor.getString(nameIdx) ?: "") else ""
                    val size = if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L
                    out.add(Triple(ContentUris.withAppendedId(collection, rowId), name, size))
                }
            }
        } catch (_: Exception) {}
        return out
    }

    private fun sanitizeFileSegment(raw: String): String {
        val clean = raw.trim().replace(Regex("[^a-zA-Z0-9._ -]"), "_").replace(Regex("\\s+"), "_").trim('_', '.')
        return clean.take(40).ifEmpty { "Project" }
    }

    private fun isProjectJsonFileName(name: String): Boolean {
        val lower = name.lowercase()
        return lower.endsWith(PROJ_EXT) || lower.endsWith(".json")
    }

    private fun isProjectFileForId(fileName: String, projectId: String): Boolean {
        val lower = fileName.lowercase()
        val idLower = projectId.lowercase()
        return lower == "${idLower}${PROJ_EXT}" ||
            lower.endsWith("__${idLower}${PROJ_EXT}") ||
            lower == "${idLower}.json" ||
            lower.endsWith("__${idLower}.json")
    }

    private fun extractFileNameFromAppUrl(url: String): String {
        if (url.isBlank() || url.startsWith("blob:") || url.startsWith("data:")) return ""
        val clean = url.substringBefore('?').substringBefore('#')
        val segment = clean.substringAfterLast('/', "")
        return if (segment.contains('.')) File(segment).name else ""
    }

    private fun guessTypeFromName(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "mp4", "mov", "webm", "mkv", "3gp" -> "video"
            "mp3", "wav", "aac", "m4a", "ogg", "flac", "opus" -> "audio"
            else -> "image"
        }
    }

    private fun guessMime(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "json" -> "application/json"
            "mp4" -> "video/mp4"
            "mov" -> "video/quicktime"
            "webm" -> "video/webm"
            "mkv" -> "video/x-matroska"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "m4a", "aac" -> "audio/mp4"
            "ogg" -> "audio/ogg"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            else -> "application/octet-stream"
        }
    }
}
