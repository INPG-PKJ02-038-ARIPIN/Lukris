package com.example

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/**
 * Menyelaraskan project (.mfproj.json) beserta media & font referensinya ke folder
 * penyimpanan HP agar tetap tersimpan saat APK di-uninstall dan otomatis muncul lagi
 * setelah instal ulang selama file masih ada di penyimpanan HP.
 *
 * Menggunakan zero-permission Storage Access Framework (DocumentsContract) +
 * auto-mirror MediaStore.Downloads (API 29+) agar sepenuhnya patuh Google Play Policy.
 */
class ProjectFolderSyncHelper(
    private val context: Context,
    private val storageHelper: MediaStorageHelper
) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val syncLock = Any()

    companion object {
        private const val PREFS_NAME = "lukris_project_folder_sync"
        private const val KEY_TREE_URI = "tree_uri"
        private const val KEY_TREE_LABEL = "tree_label"
        private const val FOLDER_BRAND = "LUKRIS Studio"
        private const val SUBDIR_PROJECTS = "projects"
        private const val SUBDIR_MEDIA = "media"
        private const val SUBDIR_FONTS = "fonts"
        private const val PROJ_EXT = ".mfproj.json"
        private const val MAX_JSON_BYTES = 16L * 1024L * 1024L
    }

    private data class DocEntry(
        val docId: String,
        val uri: Uri,
        val displayName: String,
        val mimeType: String,
        val sizeBytes: Long
    ) {
        val isDir: Boolean get() = mimeType == DocumentsContract.Document.MIME_TYPE_DIR
    }

    fun getPersistedTreeUri(): Uri? {
        val raw = prefs.getString(KEY_TREE_URI, null)?.trim() ?: return null
        if (raw.isEmpty()) return null
        val uri = try { Uri.parse(raw) } catch (_: Exception) { return null }
        val hasPerm = try {
            context.contentResolver.persistedUriPermissions.any {
                it.uri == uri && it.isReadPermission && it.isWritePermission
            }
        } catch (_: Exception) {
            false
        }
        if (!hasPerm) return null
        return if (canAccessTree(uri)) uri else null
    }

    private fun canAccessTree(treeUri: Uri): Boolean {
        return try {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId)
            context.contentResolver.query(
                docUri,
                arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                null,
                null,
                null
            )?.use { it.moveToFirst() } ?: false
        } catch (_: Exception) {
            false
        }
    }

    fun getStatusJson(): JSONObject {
        val treeUri = getPersistedTreeUri()
        val label = if (treeUri != null) {
            prefs.getString(KEY_TREE_LABEL, null)?.takeIf { it.isNotBlank() }
                ?: formatTreeLabel(treeUri)
        } else {
            ""
        }
        return JSONObject().apply {
            put("connected", treeUri != null)
            put("folderUri", treeUri?.toString() ?: "")
            put("folderLabel", label)
            put("defaultMirrorPath", "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND")
        }
    }

    fun onTreeUriPicked(uri: Uri?): JSONObject {
        if (uri == null) return getStatusJson()
        synchronized(syncLock) {
            try {
                val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                context.contentResolver.takePersistableUriPermission(uri, flags)
            } catch (_: Exception) {}

            val label = formatTreeLabel(uri)
            prefs.edit()
                .putString(KEY_TREE_URI, uri.toString())
                .putString(KEY_TREE_LABEL, label)
                .apply()

            // Pastikan struktur subfolder tersedia di folder yang dipilih
            try {
                val rootDocId = DocumentsContract.getTreeDocumentId(uri)
                val rootDocUri = DocumentsContract.buildDocumentUriUsingTree(uri, rootDocId)
                getOrCreateDir(uri, rootDocId, rootDocUri, SUBDIR_PROJECTS)
                getOrCreateDir(uri, rootDocId, rootDocUri, SUBDIR_MEDIA)
                getOrCreateDir(uri, rootDocId, rootDocUri, SUBDIR_FONTS)
            } catch (_: Exception) {}
        }
        return getStatusJson()
    }

    fun clearFolderConnection(): JSONObject {
        synchronized(syncLock) {
            val raw = prefs.getString(KEY_TREE_URI, null)
            if (!raw.isNullOrBlank()) {
                try {
                    val uri = Uri.parse(raw)
                    context.contentResolver.releasePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    )
                } catch (_: Exception) {}
            }
            prefs.edit().remove(KEY_TREE_URI).remove(KEY_TREE_LABEL).apply()
        }
        return getStatusJson()
    }

    fun getSuggestedInitialUri(): Uri? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
        val candidates = listOf(
            "primary:${Environment.DIRECTORY_DOCUMENTS}/$FOLDER_BRAND",
            "primary:${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND",
            "primary:${Environment.DIRECTORY_DOCUMENTS}"
        )
        for (docId in candidates) {
            if (docId.endsWith(FOLDER_BRAND)) {
                val rel = docId.removePrefix("primary:")
                @Suppress("DEPRECATION")
                val fileCheck = File(Environment.getExternalStorageDirectory(), rel)
                if (fileCheck.exists() && fileCheck.isDirectory) {
                    return DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", docId)
                }
            } else {
                return DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", docId)
            }
        }
        return null
    }

    fun syncProjectToExternal(rawProjectJson: String) {
        if (rawProjectJson.isBlank()) return
        val projObj = try { JSONObject(rawProjectJson) } catch (_: Exception) { return }
        val projId = projObj.optString("id", "").trim()
        if (projId.isEmpty()) return

        val safeTitle = sanitizeFileSegment(projObj.optString("name", "Untitled_Project"))
        val targetFileName = "${safeTitle}__${projId}${PROJ_EXT}"

        // Strip manifest sementara yang hanya dipakai untuk referensi salinan media,
        // atau simpan lengkap agar mempermudah restore metadata media setelah instal ulang.
        val cleanPayloadText = projObj.toString(2)
        val referencedMedia = collectReferencedMediaFiles(projObj)
        val referencedFonts = collectReferencedFontFiles(projObj)

        synchronized(syncLock) {
            val treeUri = getPersistedTreeUri()
            if (treeUri != null) {
                syncProjectToSafTree(
                    treeUri = treeUri,
                    projId = projId,
                    targetFileName = targetFileName,
                    jsonText = cleanPayloadText,
                    referencedMedia = referencedMedia,
                    referencedFonts = referencedFonts
                )
            } else {
                syncProjectToMediaStoreMirror(
                    projId = projId,
                    targetFileName = targetFileName,
                    jsonText = cleanPayloadText,
                    referencedMedia = referencedMedia,
                    referencedFonts = referencedFonts
                )
            }
        }
    }

    fun deleteExternalProject(projectId: String) {
        val cleanId = projectId.trim()
        if (cleanId.isEmpty()) return
        synchronized(syncLock) {
            val treeUri = getPersistedTreeUri()
            if (treeUri != null) {
                try {
                    val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
                    val projectsDir = findDir(treeUri, rootDocId, SUBDIR_PROJECTS)
                    if (projectsDir != null) {
                        for (child in listChildren(treeUri, projectsDir.docId)) {
                            if (!child.isDir && isProjectFileForId(child.displayName, cleanId)) {
                                try {
                                    DocumentsContract.deleteDocument(context.contentResolver, child.uri)
                                } catch (_: Exception) {}
                            }
                        }
                    }
                    // Cek root jika ada file project lama diletakkan langsung di root
                    for (child in listChildren(treeUri, rootDocId)) {
                        if (!child.isDir && isProjectFileForId(child.displayName, cleanId)) {
                            try {
                                DocumentsContract.deleteDocument(context.contentResolver, child.uri)
                            } catch (_: Exception) {}
                        }
                    }
                } catch (_: Exception) {}
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                deleteFromMediaStoreMirror(cleanId)
            }
            deleteFromDirectFallbackDir(cleanId)
        }
    }

    fun scanAndRestoreExternalProjects(): JSONObject {
        synchronized(syncLock) {
            val status = getStatusJson()
            val treeUri = getPersistedTreeUri()
            val projectsArr = JSONArray()
            val externalIdsArr = JSONArray()
            val seenIds = HashSet<String>()
            val restoredMediaMap = LinkedHashMap<String, JSONObject>()
            val restoredFontsMap = LinkedHashMap<String, JSONObject>()
            var source = "none"

            if (treeUri != null) {
                source = "saf"
                scanFromSafTree(
                    treeUri = treeUri,
                    seenIds = seenIds,
                    externalIdsArr = externalIdsArr,
                    projectsArr = projectsArr,
                    restoredMediaMap = restoredMediaMap,
                    restoredFontsMap = restoredFontsMap
                )
            } else {
                val foundDirect = scanFromDirectDirectories(
                    seenIds = seenIds,
                    externalIdsArr = externalIdsArr,
                    projectsArr = projectsArr,
                    restoredMediaMap = restoredMediaMap,
                    restoredFontsMap = restoredFontsMap
                )
                val foundMediaStore = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    scanFromMediaStore(
                        seenIds = seenIds,
                        externalIdsArr = externalIdsArr,
                        projectsArr = projectsArr,
                        restoredMediaMap = restoredMediaMap,
                        restoredFontsMap = restoredFontsMap
                    )
                } else false

                source = when {
                    foundDirect && foundMediaStore -> "direct+mediastore"
                    foundDirect -> "direct"
                    foundMediaStore -> "mediastore"
                    else -> "none"
                }
            }

            val restoredMediaArr = JSONArray()
            for (item in restoredMediaMap.values) restoredMediaArr.put(item)
            val restoredFontsArr = JSONArray()
            for (item in restoredFontsMap.values) restoredFontsArr.put(item)

            return JSONObject().apply {
                put("connected", status.optBoolean("connected", false))
                put("folderUri", status.optString("folderUri", ""))
                put("folderLabel", status.optString("folderLabel", ""))
                put("defaultMirrorPath", status.optString("defaultMirrorPath", ""))
                put("source", source)
                put("externalIds", externalIdsArr)
                put("projects", projectsArr)
                put("restoredMediaItems", restoredMediaArr)
                put("restoredFonts", restoredFontsArr)
            }
        }
    }

    private fun syncProjectToSafTree(
        treeUri: Uri,
        projId: String,
        targetFileName: String,
        jsonText: String,
        referencedMedia: List<String>,
        referencedFonts: List<String>
    ) {
        try {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId)
            val projectsDir = getOrCreateDir(treeUri, rootDocId, rootDocUri, SUBDIR_PROJECTS) ?: return

            val existingFiles = listChildren(treeUri, projectsDir.docId)
                .filter { !it.isDir && isProjectFileForId(it.displayName, projId) }

            var targetDocUri: Uri? = null
            for (entry in existingFiles) {
                if (entry.displayName == targetFileName && targetDocUri == null) {
                    targetDocUri = entry.uri
                } else {
                    try {
                        DocumentsContract.deleteDocument(context.contentResolver, entry.uri)
                    } catch (_: Exception) {}
                }
            }

            if (targetDocUri == null) {
                targetDocUri = DocumentsContract.createDocument(
                    context.contentResolver,
                    projectsDir.uri,
                    "application/json",
                    targetFileName
                )
            }
            if (targetDocUri != null) {
                context.contentResolver.openOutputStream(targetDocUri, "wt")?.use { out ->
                    out.write(jsonText.toByteArray(Charsets.UTF_8))
                    out.flush()
                }
            }

            if (referencedMedia.isNotEmpty()) {
                val mediaSafDir = getOrCreateDir(treeUri, rootDocId, rootDocUri, SUBDIR_MEDIA)
                if (mediaSafDir != null) {
                    val existingMedia = listChildren(treeUri, mediaSafDir.docId)
                        .filter { !it.isDir }
                        .associateBy { it.displayName }
                    for (fileName in referencedMedia) {
                        val localFile = File(storageHelper.mediaDir, File(fileName).name)
                        if (!localFile.exists() || !localFile.isFile) continue
                        val existing = existingMedia[localFile.name]
                        if (existing != null && existing.sizeBytes == localFile.length()) continue
                        val docUri = existing?.uri ?: DocumentsContract.createDocument(
                            context.contentResolver,
                            mediaSafDir.uri,
                            guessMime(localFile.name),
                            localFile.name
                        ) ?: continue
                        copyLocalFileToUri(localFile, docUri)
                    }
                }
            }

            if (referencedFonts.isNotEmpty()) {
                val fontsSafDir = getOrCreateDir(treeUri, rootDocId, rootDocUri, SUBDIR_FONTS)
                if (fontsSafDir != null) {
                    val existingFonts = listChildren(treeUri, fontsSafDir.docId)
                        .filter { !it.isDir }
                        .associateBy { it.displayName }
                    for (fileName in referencedFonts) {
                        val localFile = File(storageHelper.fontsDir, File(fileName).name)
                        if (!localFile.exists() || !localFile.isFile) continue
                        val existing = existingFonts[localFile.name]
                        if (existing != null && existing.sizeBytes == localFile.length()) continue
                        val docUri = existing?.uri ?: DocumentsContract.createDocument(
                            context.contentResolver,
                            fontsSafDir.uri,
                            guessMime(localFile.name),
                            localFile.name
                        ) ?: continue
                        copyLocalFileToUri(localFile, docUri)
                    }
                }
            }
        } catch (e: Exception) {
            NativeRuntimeLogStore.log("storage", "warn", "Sync SAF gagal: ${e.message}", "ProjectFolderSync")
        }
    }

    private fun syncProjectToMediaStoreMirror(
        projId: String,
        targetFileName: String,
        jsonText: String,
        referencedMedia: List<String>,
        referencedFonts: List<String>
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            syncProjectToDirectFallbackDir(projId, targetFileName, jsonText, referencedMedia, referencedFonts)
            return
        }
        try {
            val resolver = context.contentResolver
            val relProjects = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_PROJECTS"
            val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI

            // Hapus versi nama lama untuk projectId yang sama jika berganti nama
            val oldMatches = queryMediaStoreEntriesByRelPath(collection, relProjects)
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
                    put(MediaStore.Downloads.DISPLAY_NAME, targetFileName)
                    put(MediaStore.Downloads.MIME_TYPE, "application/json")
                    put(MediaStore.Downloads.RELATIVE_PATH, relProjects)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                targetUri = resolver.insert(collection, values)
                if (targetUri != null) {
                    resolver.openOutputStream(targetUri, "wt")?.use { out ->
                        out.write(jsonText.toByteArray(Charsets.UTF_8))
                        out.flush()
                    }
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(targetUri, values, null, null)
                }
            } else {
                resolver.openOutputStream(targetUri, "wt")?.use { out ->
                    out.write(jsonText.toByteArray(Charsets.UTF_8))
                    out.flush()
                }
            }

            // Mirror media & fonts ke Download/LUKRIS Studio/media & fonts
            val relMedia = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_MEDIA"
            val existingMirrorMedia = queryMediaStoreEntriesByRelPath(collection, relMedia)
                .associateBy { it.second }
            for (fileName in referencedMedia) {
                val localFile = File(storageHelper.mediaDir, File(fileName).name)
                if (!localFile.exists() || !localFile.isFile) continue
                val existing = existingMirrorMedia[localFile.name]
                if (existing != null && existing.third == localFile.length()) continue
                if (existing != null) {
                    try { resolver.delete(existing.first, null, null) } catch (_: Exception) {}
                }
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, localFile.name)
                    put(MediaStore.Downloads.MIME_TYPE, guessMime(localFile.name))
                    put(MediaStore.Downloads.RELATIVE_PATH, relMedia)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(collection, values) ?: continue
                copyLocalFileToUri(localFile, uri)
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }

            val relFonts = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_FONTS"
            val existingMirrorFonts = queryMediaStoreEntriesByRelPath(collection, relFonts)
                .associateBy { it.second }
            for (fileName in referencedFonts) {
                val localFile = File(storageHelper.fontsDir, File(fileName).name)
                if (!localFile.exists() || !localFile.isFile) continue
                val existing = existingMirrorFonts[localFile.name]
                if (existing != null && existing.third == localFile.length()) continue
                if (existing != null) {
                    try { resolver.delete(existing.first, null, null) } catch (_: Exception) {}
                }
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, localFile.name)
                    put(MediaStore.Downloads.MIME_TYPE, guessMime(localFile.name))
                    put(MediaStore.Downloads.RELATIVE_PATH, relFonts)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(collection, values) ?: continue
                copyLocalFileToUri(localFile, uri)
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }
        } catch (e: Exception) {
            NativeRuntimeLogStore.log("storage", "warn", "Mirror MediaStore gagal: ${e.message}", "ProjectFolderSync")
        }
    }

    private fun syncProjectToDirectFallbackDir(
        projId: String,
        targetFileName: String,
        jsonText: String,
        referencedMedia: List<String>,
        referencedFonts: List<String>
    ) {
        try {
            @Suppress("DEPRECATION")
            val root = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), FOLDER_BRAND)
            val projectsDir = File(root, SUBDIR_PROJECTS).apply { mkdirs() }
            if (!projectsDir.canWrite()) return
            projectsDir.listFiles()?.forEach { f ->
                if (f.isFile && isProjectFileForId(f.name, projId) && f.name != targetFileName) {
                    try { f.delete() } catch (_: Exception) {}
                }
            }
            File(projectsDir, targetFileName).writeText(jsonText, Charsets.UTF_8)

            val mediaOut = File(root, SUBDIR_MEDIA).apply { mkdirs() }
            for (fileName in referencedMedia) {
                val src = File(storageHelper.mediaDir, File(fileName).name)
                val dst = File(mediaOut, src.name)
                if (src.exists() && src.isFile && (!dst.exists() || dst.length() != src.length())) {
                    src.copyTo(dst, overwrite = true)
                }
            }
            val fontsOut = File(root, SUBDIR_FONTS).apply { mkdirs() }
            for (fileName in referencedFonts) {
                val src = File(storageHelper.fontsDir, File(fileName).name)
                val dst = File(fontsOut, src.name)
                if (src.exists() && src.isFile && (!dst.exists() || dst.length() != src.length())) {
                    src.copyTo(dst, overwrite = true)
                }
            }
        } catch (_: Exception) {}
    }

    private fun scanFromSafTree(
        treeUri: Uri,
        seenIds: MutableSet<String>,
        externalIdsArr: JSONArray,
        projectsArr: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>,
        restoredFontsMap: MutableMap<String, JSONObject>
    ) {
        val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
        val projectsDir = findDir(treeUri, rootDocId, SUBDIR_PROJECTS)
        val mediaSafDir = findDir(treeUri, rootDocId, SUBDIR_MEDIA)
        val fontsSafDir = findDir(treeUri, rootDocId, SUBDIR_FONTS)

        val mediaSafFiles = if (mediaSafDir != null) {
            listChildren(treeUri, mediaSafDir.docId).filter { !it.isDir }.associateBy { it.displayName }
        } else emptyMap()
        val fontSafFiles = if (fontsSafDir != null) {
            listChildren(treeUri, fontsSafDir.docId).filter { !it.isDir }.associateBy { it.displayName }
        } else emptyMap()

        val candidates = ArrayList<DocEntry>()
        if (projectsDir != null) {
            candidates.addAll(listChildren(treeUri, projectsDir.docId).filter { !it.isDir && isProjectJsonFileName(it.displayName) })
        }
        // Dukung pula file .mfproj.json yang diletakkan langsung di root folder terpilih
        candidates.addAll(listChildren(treeUri, rootDocId).filter { !it.isDir && isProjectJsonFileName(it.displayName) })

        for (entry in candidates) {
            if (entry.sizeBytes > MAX_JSON_BYTES) continue
            val text = try {
                context.contentResolver.openInputStream(entry.uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            } catch (_: Exception) { null } ?: continue

            val projObj = try { JSONObject(text) } catch (_: Exception) { continue }
            val projId = projObj.optString("id", "").trim()
            val layers = projObj.optJSONArray("layers") ?: continue
            if (projId.isEmpty() || seenIds.contains(projId)) continue

            seenIds.add(projId)
            externalIdsArr.put(projId)

            restoreMediaFromManifestOrRefs(
                projObj = projObj,
                layers = layers,
                restoredMediaMap = restoredMediaMap,
                restoredFontsMap = restoredFontsMap,
                copyMediaFn = { fileName ->
                    val safeName = File(fileName).name
                    val localTarget = File(storageHelper.mediaDir, safeName)
                    if (localTarget.exists() && localTarget.length() > 0L) return@restoreMediaFromManifestOrRefs true
                    val srcEntry = mediaSafFiles[safeName] ?: return@restoreMediaFromManifestOrRefs false
                    copyUriToLocalFile(srcEntry.uri, localTarget)
                },
                copyFontFn = { fileName ->
                    val safeName = File(fileName).name
                    val localTarget = File(storageHelper.fontsDir, safeName)
                    if (localTarget.exists() && localTarget.length() > 0L) return@restoreMediaFromManifestOrRefs true
                    val srcEntry = fontSafFiles[safeName] ?: return@restoreMediaFromManifestOrRefs false
                    copyUriToLocalFile(srcEntry.uri, localTarget)
                }
            )

            projectsArr.put(projObj)
        }
    }

    private fun scanFromDirectDirectories(
        seenIds: MutableSet<String>,
        externalIdsArr: JSONArray,
        projectsArr: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>,
        restoredFontsMap: MutableMap<String, JSONObject>
    ): Boolean {
        var foundAny = false
        @Suppress("DEPRECATION")
        val roots = listOf(
            File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), FOLDER_BRAND),
            File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER_BRAND)
        )
        for (root in roots) {
            if (!root.exists() || !root.isDirectory) continue
            val mediaDir = File(root, SUBDIR_MEDIA)
            val fontsDir = File(root, SUBDIR_FONTS)
            val scanDirs = listOf(File(root, SUBDIR_PROJECTS), root)
            for (dir in scanDirs) {
                val files = dir.listFiles() ?: continue
                for (f in files) {
                    if (!f.isFile || !isProjectJsonFileName(f.name) || f.length() > MAX_JSON_BYTES) continue
                    val text = try { f.readText(Charsets.UTF_8) } catch (_: Exception) { null } ?: continue
                    val projObj = try { JSONObject(text) } catch (_: Exception) { continue }
                    val projId = projObj.optString("id", "").trim()
                    val layers = projObj.optJSONArray("layers") ?: continue
                    if (projId.isEmpty() || seenIds.contains(projId)) continue
                    seenIds.add(projId)
                    externalIdsArr.put(projId)
                    foundAny = true
                    restoreMediaFromManifestOrRefs(
                        projObj = projObj,
                        layers = layers,
                        restoredMediaMap = restoredMediaMap,
                        restoredFontsMap = restoredFontsMap,
                        copyMediaFn = { fileName ->
                            val safeName = File(fileName).name
                            val dst = File(storageHelper.mediaDir, safeName)
                            if (dst.exists() && dst.length() > 0L) return@restoreMediaFromManifestOrRefs true
                            val src = File(mediaDir, safeName)
                            if (!src.exists() || !src.isFile) return@restoreMediaFromManifestOrRefs false
                            try { src.copyTo(dst, overwrite = true); true } catch (_: Exception) { false }
                        },
                        copyFontFn = { fileName ->
                            val safeName = File(fileName).name
                            val dst = File(storageHelper.fontsDir, safeName)
                            if (dst.exists() && dst.length() > 0L) return@restoreMediaFromManifestOrRefs true
                            val src = File(fontsDir, safeName)
                            if (!src.exists() || !src.isFile) return@restoreMediaFromManifestOrRefs false
                            try { src.copyTo(dst, overwrite = true); true } catch (_: Exception) { false }
                        }
                    )
                    projectsArr.put(projObj)
                }
            }
        }
        return foundAny
    }

    private fun scanFromMediaStore(
        seenIds: MutableSet<String>,
        externalIdsArr: JSONArray,
        projectsArr: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>,
        restoredFontsMap: MutableMap<String, JSONObject>
    ): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        var foundAny = false
        val relProjects = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_PROJECTS"
        val relMedia = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_MEDIA"
        val relFonts = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_FONTS"
        val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI

        val jsonRows = queryMediaStoreEntriesByRelPath(collection, relProjects)
            .filter { isProjectJsonFileName(it.second) }
        if (jsonRows.isEmpty()) return false

        val mediaRows = queryMediaStoreEntriesByRelPath(collection, relMedia).associateBy { it.second }
        val fontRows = queryMediaStoreEntriesByRelPath(collection, relFonts).associateBy { it.second }

        for ((uri, _, size) in jsonRows) {
            if (size > MAX_JSON_BYTES) continue
            val text = try {
                context.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            } catch (_: Exception) { null } ?: continue

            val projObj = try { JSONObject(text) } catch (_: Exception) { continue }
            val projId = projObj.optString("id", "").trim()
            val layers = projObj.optJSONArray("layers") ?: continue
            if (projId.isEmpty() || seenIds.contains(projId)) continue
            seenIds.add(projId)
            externalIdsArr.put(projId)
            foundAny = true

            restoreMediaFromManifestOrRefs(
                projObj = projObj,
                layers = layers,
                restoredMediaMap = restoredMediaMap,
                restoredFontsMap = restoredFontsMap,
                copyMediaFn = { fileName ->
                    val safeName = File(fileName).name
                    val dst = File(storageHelper.mediaDir, safeName)
                    if (dst.exists() && dst.length() > 0L) return@restoreMediaFromManifestOrRefs true
                    val src = mediaRows[safeName] ?: return@restoreMediaFromManifestOrRefs false
                    copyUriToLocalFile(src.first, dst)
                },
                copyFontFn = { fileName ->
                    val safeName = File(fileName).name
                    val dst = File(storageHelper.fontsDir, safeName)
                    if (dst.exists() && dst.length() > 0L) return@restoreMediaFromManifestOrRefs true
                    val src = fontRows[safeName] ?: return@restoreMediaFromManifestOrRefs false
                    copyUriToLocalFile(src.first, dst)
                }
            )
            projectsArr.put(projObj)
        }
        return foundAny
    }

    private fun restoreMediaFromManifestOrRefs(
        projObj: JSONObject,
        layers: JSONArray,
        restoredMediaMap: MutableMap<String, JSONObject>,
        restoredFontsMap: MutableMap<String, JSONObject>,
        copyMediaFn: (String) -> Boolean,
        copyFontFn: (String) -> Boolean
    ) {
        val manifestMedia = projObj.optJSONArray("_externalMediaManifest")
        if (manifestMedia != null) {
            for (i in 0 until manifestMedia.length()) {
                val m = manifestMedia.optJSONObject(i) ?: continue
                val id = m.optString("id", "").trim()
                val fileName = m.optString("fileName", "").trim().ifEmpty {
                    extractFileNameFromAppUrl(m.optString("url", ""))
                }
                if (fileName.isNotEmpty()) {
                    copyMediaFn(fileName)
                }
                val thumbName = extractFileNameFromAppUrl(m.optString("thumbUrl", ""))
                if (thumbName.isNotEmpty()) {
                    copyMediaFn(thumbName)
                }
                if (id.isNotEmpty()) {
                    restoredMediaMap[id] = m
                }
            }
        }

        val mediaRefs = projObj.optJSONArray("mediaRefs")
        if (mediaRefs != null) {
            for (i in 0 until mediaRefs.length()) {
                val r = mediaRefs.optJSONObject(i) ?: continue
                val id = r.optString("id", "").trim()
                val fileName = r.optString("fileName", "").trim().ifEmpty {
                    extractFileNameFromAppUrl(r.optString("url", ""))
                }
                if (fileName.isNotEmpty()) copyMediaFn(fileName)
                val thumbName = extractFileNameFromAppUrl(r.optString("thumbUrl", ""))
                if (thumbName.isNotEmpty()) copyMediaFn(thumbName)
                if (id.isNotEmpty() && !restoredMediaMap.containsKey(id) && fileName.isNotEmpty()) {
                    restoredMediaMap[id] = JSONObject().apply {
                        put("id", id)
                        put("name", r.optString("name", fileName))
                        put("type", r.optString("type", guessTypeFromName(fileName)))
                        put("mimeType", r.optString("mimeType", guessMime(fileName)))
                        put("fileName", fileName)
                        put("url", "https://${MediaStorageHelper.APP_HOST}/media/$fileName")
                        put("thumbUrl", if (thumbName.isNotEmpty()) "https://${MediaStorageHelper.APP_HOST}/media/$thumbName" else "")
                        put("width", r.optInt("width", 1280))
                        put("height", r.optInt("height", 720))
                        put("durationMs", r.optLong("durationMs", 5000L))
                    }
                }
            }
        }

        for (i in 0 until layers.length()) {
            val layer = layers.optJSONObject(i) ?: continue
            val mediaId = layer.optString("mediaId", "").trim()
            val fileName = layer.optString("fileName", "").trim().ifEmpty {
                extractFileNameFromAppUrl(layer.optString("mediaUrl", ""))
            }
            if (fileName.isNotEmpty()) {
                copyMediaFn(fileName)
                val thumbName = extractFileNameFromAppUrl(layer.optString("thumbUrl", ""))
                if (thumbName.isNotEmpty()) copyMediaFn(thumbName)
                if (mediaId.isNotEmpty() && !restoredMediaMap.containsKey(mediaId)) {
                    restoredMediaMap[mediaId] = JSONObject().apply {
                        put("id", mediaId)
                        put("name", layer.optString("name", fileName))
                        put("type", layer.optString("type", guessTypeFromName(fileName)))
                        put("mimeType", guessMime(fileName))
                        put("fileName", fileName)
                        put("url", "https://${MediaStorageHelper.APP_HOST}/media/$fileName")
                        put("thumbUrl", if (thumbName.isNotEmpty()) "https://${MediaStorageHelper.APP_HOST}/media/$thumbName" else "")
                        put("width", layer.optInt("naturalWidth", 1280))
                        put("height", layer.optInt("naturalHeight", 720))
                        put("durationMs", layer.optLong("mediaDurationMs", 5000L))
                    }
                }
            }
        }

        val manifestFonts = projObj.optJSONArray("_externalFontManifest")
        if (manifestFonts != null) {
            for (i in 0 until manifestFonts.length()) {
                val f = manifestFonts.optJSONObject(i) ?: continue
                val id = f.optString("id", "").trim()
                val fileName = f.optString("fileName", "").trim().ifEmpty {
                    extractFileNameFromAppUrl(f.optString("url", ""))
                }
                if (fileName.isNotEmpty()) copyFontFn(fileName)
                if (id.isNotEmpty()) restoredFontsMap[id] = f
            }
        }
    }

    private fun collectReferencedMediaFiles(projObj: JSONObject): List<String> {
        val out = LinkedHashSet<String>()
        val manifest = projObj.optJSONArray("_externalMediaManifest")
        if (manifest != null) {
            for (i in 0 until manifest.length()) {
                val m = manifest.optJSONObject(i) ?: continue
                m.optString("fileName", "").trim().takeIf { it.isNotEmpty() }?.let { out.add(File(it).name) }
                extractFileNameFromAppUrl(m.optString("url", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
                extractFileNameFromAppUrl(m.optString("thumbUrl", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
            }
        }
        val refs = projObj.optJSONArray("mediaRefs")
        if (refs != null) {
            for (i in 0 until refs.length()) {
                val r = refs.optJSONObject(i) ?: continue
                r.optString("fileName", "").trim().takeIf { it.isNotEmpty() }?.let { out.add(File(it).name) }
                extractFileNameFromAppUrl(r.optString("url", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
                extractFileNameFromAppUrl(r.optString("thumbUrl", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
            }
        }
        val layers = projObj.optJSONArray("layers")
        if (layers != null) {
            for (i in 0 until layers.length()) {
                val l = layers.optJSONObject(i) ?: continue
                l.optString("fileName", "").trim().takeIf { it.isNotEmpty() }?.let { out.add(File(it).name) }
                extractFileNameFromAppUrl(l.optString("mediaUrl", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
                extractFileNameFromAppUrl(l.optString("thumbUrl", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
            }
        }
        return out.toList()
    }

    private fun collectReferencedFontFiles(projObj: JSONObject): List<String> {
        val out = LinkedHashSet<String>()
        val manifest = projObj.optJSONArray("_externalFontManifest")
        if (manifest != null) {
            for (i in 0 until manifest.length()) {
                val f = manifest.optJSONObject(i) ?: continue
                f.optString("fileName", "").trim().takeIf { it.isNotEmpty() }?.let { out.add(File(it).name) }
                extractFileNameFromAppUrl(f.optString("url", "")).takeIf { it.isNotEmpty() }?.let { out.add(it) }
            }
        }
        return out.toList()
    }

    private fun deleteFromMediaStoreMirror(projectId: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        try {
            val relProjects = "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_BRAND/$SUBDIR_PROJECTS"
            val rows = queryMediaStoreEntriesByRelPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, relProjects)
            for ((uri, name, _) in rows) {
                if (isProjectFileForId(name, projectId)) {
                    try { context.contentResolver.delete(uri, null, null) } catch (_: Exception) {}
                }
            }
        } catch (_: Exception) {}
    }

    private fun deleteFromDirectFallbackDir(projectId: String) {
        try {
            @Suppress("DEPRECATION")
            val dir = File(
                File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), FOLDER_BRAND),
                SUBDIR_PROJECTS
            )
            dir.listFiles()?.forEach { f ->
                if (f.isFile && isProjectFileForId(f.name, projectId)) {
                    try { f.delete() } catch (_: Exception) {}
                }
            }
        } catch (_: Exception) {}
    }

    private fun queryMediaStoreEntriesByRelPath(collection: Uri, relPath: String): List<Triple<Uri, String, Long>> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return emptyList()
        val out = ArrayList<Triple<Uri, String, Long>>()
        val normalized = relPath.trimEnd('/') + "/"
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
                    if (!rowRel.trimEnd('/').equals(relPath.trimEnd('/'), ignoreCase = true)) continue
                    val rowId = if (idIdx >= 0) cursor.getLong(idIdx) else continue
                    val name = if (nameIdx >= 0) (cursor.getString(nameIdx) ?: "") else ""
                    val size = if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L
                    out.add(Triple(ContentUris.withAppendedId(collection, rowId), name, size))
                }
            }
        } catch (_: Exception) {}
        return out
    }

    private fun listChildren(treeUri: Uri, parentDocId: String): List<DocEntry> {
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val out = ArrayList<DocEntry>()
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE
        )
        try {
            context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                val sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                while (cursor.moveToNext()) {
                    val docId = if (idIdx >= 0) (cursor.getString(idIdx) ?: continue) else continue
                    val name = if (nameIdx >= 0) (cursor.getString(nameIdx) ?: "") else ""
                    val mime = if (mimeIdx >= 0) (cursor.getString(mimeIdx) ?: "") else ""
                    val size = if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) cursor.getLong(sizeIdx) else 0L
                    val uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                    out.add(DocEntry(docId, uri, name, mime, size))
                }
            }
        } catch (_: Exception) {}
        return out
    }

    private fun findDir(treeUri: Uri, parentDocId: String, dirName: String): DocEntry? {
        return listChildren(treeUri, parentDocId).firstOrNull {
            it.isDir && it.displayName.equals(dirName, ignoreCase = true)
        }
    }

    private fun getOrCreateDir(treeUri: Uri, parentDocId: String, parentDocUri: Uri, dirName: String): DocEntry? {
        findDir(treeUri, parentDocId, dirName)?.let { return it }
        val createdUri = try {
            DocumentsContract.createDocument(
                context.contentResolver,
                parentDocUri,
                DocumentsContract.Document.MIME_TYPE_DIR,
                dirName
            )
        } catch (_: Exception) {
            null
        } ?: return null
        val createdId = try { DocumentsContract.getDocumentId(createdUri) } catch (_: Exception) { return null }
        return DocEntry(createdId, createdUri, dirName, DocumentsContract.Document.MIME_TYPE_DIR, 0L)
    }

    private fun copyLocalFileToUri(src: File, dstUri: Uri): Boolean {
        return try {
            context.contentResolver.openOutputStream(dstUri, "wt")?.use { out ->
                FileInputStream(src).use { inp ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = inp.read(buf)
                        if (n <= 0) break
                        out.write(buf, 0, n)
                    }
                    out.flush()
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun copyUriToLocalFile(srcUri: Uri, dstFile: File): Boolean {
        val tmp = File(dstFile.parentFile, "${dstFile.name}.part")
        return try {
            dstFile.parentFile?.mkdirs()
            val ok = context.contentResolver.openInputStream(srcUri)?.use { inp ->
                FileOutputStream(tmp).use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = inp.read(buf)
                        if (n <= 0) break
                        out.write(buf, 0, n)
                    }
                    out.flush()
                }
                true
            } ?: false
            if (!ok) {
                try { tmp.delete() } catch (_: Exception) {}
                return false
            }
            if (dstFile.exists()) dstFile.delete()
            tmp.renameTo(dstFile)
        } catch (_: Exception) {
            try { tmp.delete() } catch (_: Exception) {}
            false
        }
    }

    private fun formatTreeLabel(uri: Uri): String {
        val docId = try { DocumentsContract.getTreeDocumentId(uri) } catch (_: Exception) { "" }
        if (docId.startsWith("primary:")) {
            return docId.removePrefix("primary:").ifBlank { "Penyimpanan Internal" }
        }
        if (docId.contains(':')) {
            val parts = docId.split(':', limit = 2)
            return parts.getOrNull(1)?.ifBlank { parts[0] } ?: docId
        }
        return uri.lastPathSegment?.substringAfterLast(':') ?: "Folder Penyimpanan HP"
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
            "ttf" -> "font/ttf"
            "otf" -> "font/otf"
            "woff" -> "font/woff"
            "woff2" -> "font/woff2"
            else -> "application/octet-stream"
        }
    }
}
