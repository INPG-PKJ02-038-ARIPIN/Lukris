package com.example

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Mengelola folder otomatis `Internal/Documents/Lukris`:
 * - Memastikan folder `Documents/Lukris` tersedia tanpa membuat file penanda ganda.
 * - Mendukung akses SAF `OpenDocumentTree` persisten (Android 10-15) agar project lama di
 *   `Documents/Lukris` tetap terbaca otomatis setelah uninstall lalu install ulang.
 * - Menjaga cerminan JSON ringan di `filesDir/lukris_projects_mirror` (ikut Auto Backup)
 *   dan menggabungkan kandidat project berdasarkan `updatedAt` terbaru tanpa menduplikasi file media.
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
        const val PREFS_NAME = "lukris_project_folder_prefs"
        const val PREF_SAF_TREE_URI = "saf_tree_uri"
        private const val PREF_FIRST_INSTALL_TIME = "first_install_time"
        private const val PREF_IS_REINSTALL_NEEDS_RECOVERY = "is_reinstall_needs_recovery"
        private const val PREF_AUTO_PROMPT_SHOWN = "auto_prompt_folder_shown"
        const val MIRROR_DIR_NAME = "lukris_projects_mirror"
        private const val PROJ_EXT = ".mfproj.json"
        private const val WORKSPACE_MARKER_NAME = "lukris_workspace.txt"
        private const val MAX_JSON_BYTES = 16L * 1024L * 1024L
        private const val MAX_SAF_SCAN_DEPTH = 2

        internal data class ProjectCandidate(
            val id: String,
            val updatedAt: Long,
            val jsonObj: JSONObject,
            val sourceUri: Uri? = null,
            val sourceFileName: String? = null,
            val fromExternalFolder: Boolean = false
        )

        internal fun buildTargetProjectFileName(title: String, projectId: String): String {
            val safeTitle = sanitizeFileSegment(title)
            return "${safeTitle}__${projectId}${PROJ_EXT}"
        }

        internal fun sanitizeFileSegment(raw: String): String {
            val clean = raw.trim().replace(Regex("[^a-zA-Z0-9._ -]"), "_").replace(Regex("\\s+"), "_").trim('_', '.')
            return clean.take(40).ifEmpty { "Project" }
        }

        internal fun isProjectJsonFileName(name: String): Boolean {
            val lower = name.lowercase()
            return lower.endsWith(PROJ_EXT) || lower.endsWith(".json")
        }

        internal fun isProjectFileForId(fileName: String, projectId: String): Boolean {
            val lower = fileName.lowercase()
            val idLower = projectId.lowercase()
            return lower == "${idLower}${PROJ_EXT}" ||
                lower.endsWith("__${idLower}${PROJ_EXT}") ||
                lower == "${idLower}.json" ||
                lower.endsWith("__${idLower}.json")
        }

        internal fun mergeCandidateIntoMap(
            candidates: MutableMap<String, ProjectCandidate>,
            rawJsonText: String,
            sourceUri: Uri? = null,
            sourceFileName: String? = null,
            fromExternalFolder: Boolean = true
        ): String? {
            val projObj = try { JSONObject(rawJsonText) } catch (_: Exception) { return null }
            val projId = projObj.optString("id", "").trim()
            val layers = projObj.optJSONArray("layers") ?: return null
            if (projId.isEmpty() || layers.length() < 0) return null

            val updatedAt = projObj.optLong("updatedAt", projObj.optLong("createdAt", 0L))
            val prev = candidates[projId]
            val shouldReplace = prev == null ||
                updatedAt > prev.updatedAt ||
                (updatedAt == prev.updatedAt && fromExternalFolder && !prev.fromExternalFolder) ||
                (updatedAt == prev.updatedAt && sourceUri != null && prev.sourceUri == null)

            if (shouldReplace) {
                candidates[projId] = ProjectCandidate(
                    id = projId,
                    updatedAt = updatedAt,
                    jsonObj = projObj,
                    sourceUri = sourceUri ?: prev?.sourceUri,
                    sourceFileName = sourceFileName ?: prev?.sourceFileName,
                    fromExternalFolder = fromExternalFolder || (prev?.fromExternalFolder == true)
                )
            }
            return projId
        }

        internal fun scanProjectDirectoryFiles(
            dir: File,
            candidates: MutableMap<String, ProjectCandidate>,
            fromExternalFolder: Boolean
        ): Boolean {
            if (!dir.exists() || !dir.isDirectory) return false
            val files = dir.listFiles() ?: return false
            var foundAny = false
            for (f in files) {
                if (!f.isFile || !isProjectJsonFileName(f.name) || f.length() > MAX_JSON_BYTES) continue
                val text = try { f.readText(Charsets.UTF_8) } catch (_: Exception) { null } ?: continue
                if (mergeCandidateIntoMap(candidates, text, null, f.name, fromExternalFolder) != null) {
                    foundAny = true
                }
            }
            return foundAny
        }

        internal fun writeProjectFileToDir(
            dir: File,
            projId: String,
            targetFileName: String,
            jsonText: String
        ): Boolean {
            return try {
                if (!dir.exists()) dir.mkdirs()
                if (!dir.isDirectory || !dir.canWrite()) return false
                dir.listFiles()?.forEach { f ->
                    if (f.isFile && isProjectFileForId(f.name, projId) && f.name != targetFileName) {
                        try { f.delete() } catch (_: Exception) {}
                    }
                }
                File(dir, targetFileName).writeText(jsonText, Charsets.UTF_8)
                true
            } catch (_: Exception) {
                false
            }
        }

        internal fun deleteProjectFilesFromDir(dir: File, cleanId: String) {
            try {
                if (!dir.exists() || !dir.isDirectory) return
                dir.listFiles()?.forEach { f ->
                    if (f.isFile && isProjectFileForId(f.name, cleanId)) {
                        try { f.delete() } catch (_: Exception) {}
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun getPrefs() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun getCurrentFirstInstallTime(): Long {
        return try {
            val pm = context.packageManager
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(context.packageName, 0)
            }
            info.firstInstallTime
        } catch (_: Exception) {
            0L
        }
    }

    /**
     * Membedakan instalasi pertama vs install ulang (ke-2 dst).
     * Wajib dipanggil SEBELUM `ensureLukrisFolderExists()` membuat folder `Documents/Lukris`.
     * Jika folder `Documents/Lukris` sudah ada di perangkat atau `firstInstallTime` berubah dari
     * data backup lama, maka dianggap install ulang sehingga fitur Pulihkan Project aktif.
     */
    private fun evaluateInstallStateLocked() {
        val prefs = getPrefs()
        val currentInstallTime = getCurrentFirstInstallTime()
        val savedInstallTime = prefs.getLong(PREF_FIRST_INSTALL_TIME, -1L)
        if (savedInstallTime == currentInstallTime && currentInstallTime > 0L) {
            return
        }
        val directDir = getDirectLukrisDir()
        val folderPreExisted = try {
            directDir.exists() && directDir.isDirectory
        } catch (_: Exception) {
            false
        }
        val restoredFromOldInstall = savedInstallTime > 0L && currentInstallTime > 0L && savedInstallTime != currentInstallTime
        val isReinstall = folderPreExisted || restoredFromOldInstall
        prefs.edit()
            .putLong(PREF_FIRST_INSTALL_TIME, if (currentInstallTime > 0L) currentInstallTime else 1L)
            .putBoolean(PREF_IS_REINSTALL_NEEDS_RECOVERY, isReinstall)
            .putBoolean(PREF_AUTO_PROMPT_SHOWN, false)
            .apply()
    }

    private fun isReinstallPendingRecovery(): Boolean {
        synchronized(syncLock) {
            evaluateInstallStateLocked()
            return getPrefs().getBoolean(PREF_IS_REINSTALL_NEEDS_RECOVERY, false)
        }
    }

    fun markAutoPromptShown() {
        try {
            getPrefs().edit().putBoolean(PREF_AUTO_PROMPT_SHOWN, true).apply()
        } catch (_: Exception) {}
    }

    private fun getInternalMirrorDir(): File {
        return File(context.filesDir, MIRROR_DIR_NAME).apply {
            if (!exists()) mkdirs()
        }
    }

    @Suppress("DEPRECATION")
    private fun getDirectLukrisDir(): File {
        val docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
        return File(docs, FOLDER_NAME)
    }

    fun buildInitialLukrisDocumentsUri(): Uri? {
        return try {
            DocumentsContract.buildDocumentUri(
                "com.android.externalstorage.documents",
                "primary:Documents/$FOLDER_NAME"
            )
        } catch (_: Exception) {
            null
        }
    }

    fun getPersistedSafTreeUri(): Uri? {
        val raw = try {
            getPrefs().getString(PREF_SAF_TREE_URI, null)?.trim()
        } catch (_: Exception) {
            null
        }
        if (raw.isNullOrEmpty()) return null
        val uri = try { Uri.parse(raw) } catch (_: Exception) { return null }
        val perms = try {
            context.contentResolver.persistedUriPermissions
        } catch (_: Exception) {
            emptyList()
        }
        val hasRead = perms.any { it.uri == uri && it.isReadPermission }
        if (!hasRead) {
            clearSafTreeUri()
            return null
        }
        return uri
    }

    fun persistSafTreeUri(uri: Uri?): Boolean {
        if (uri == null) return false
        return try {
            try {
                val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                context.contentResolver.takePersistableUriPermission(uri, flags)
            } catch (_: SecurityException) {
                try {
                    context.contentResolver.takePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                } catch (_: Exception) {}
            }
            getPrefs().edit()
                .putString(PREF_SAF_TREE_URI, uri.toString())
                .putBoolean(PREF_IS_REINSTALL_NEEDS_RECOVERY, false)
                .putBoolean(PREF_AUTO_PROMPT_SHOWN, true)
                .apply()
            true
        } catch (e: Exception) {
            NativeRuntimeLogStore.log("storage", "warn", "Simpan izin folder SAF gagal: ${e.message}", "ProjectFolderSync")
            false
        }
    }

    fun clearSafTreeUri() {
        try {
            getPrefs().edit().remove(PREF_SAF_TREE_URI).apply()
        } catch (_: Exception) {}
    }

    fun hasPersistedSafTreeAccess(): Boolean {
        val treeUri = getPersistedSafTreeUri() ?: return false
        return try {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId)
            context.contentResolver.query(
                rootDocUri,
                arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                null,
                null,
                null
            )?.use { cursor ->
                cursor.moveToFirst()
            } ?: false
        } catch (_: Exception) {
            clearSafTreeUri()
            false
        }
    }

    fun hasReadableExternalAccess(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return true
        if (hasPersistedSafTreeAccess()) return true
        val dir = getDirectLukrisDir()
        return dir.exists() && dir.isDirectory && dir.canRead()
    }

    fun getStatusJson(): JSONObject {
        val isReinstallPending = isReinstallPendingRecovery()
        val safUri = getPersistedSafTreeUri()
        val hasSaf = safUri != null && hasPersistedSafTreeAccess()
        val hasAccess = hasSaf || hasReadableExternalAccess()
        val exists = hasSaf || isLukrisFolderPresent()
        val needsGrant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !hasAccess && isReinstallPending
        val shouldAutoPrompt = needsGrant && !getPrefs().getBoolean(PREF_AUTO_PROMPT_SHOWN, false)
        return JSONObject().apply {
            put("folderPresent", exists)
            put("hasFolderAccess", hasAccess)
            put("hasReadableListing", hasAccess)
            put("needsFolderGrant", needsGrant)
            put("isReinstallDetected", isReinstallPending)
            put("shouldAutoPromptFolderGrant", shouldAutoPrompt)
            put("safTreeUri", safUri?.toString() ?: "")
            put("folderLabel", DISPLAY_FOLDER_PATH)
            put("defaultMirrorPath", DISPLAY_FOLDER_PATH)
        }
    }

    fun isLukrisFolderPresent(): Boolean {
        if (hasPersistedSafTreeAccess()) return true
        val dir = getDirectLukrisDir()
        if (dir.exists() && dir.isDirectory) return true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return queryMediaStoreDocumentsLukris().isNotEmpty()
        }
        return false
    }

    /**
     * Memastikan folder `Internal/Documents/Lukris` tersedia tanpa menduplikasi file penanda.
     */
    fun ensureLukrisFolderExists(): Boolean {
        synchronized(syncLock) {
            evaluateInstallStateLocked()
            if (hasPersistedSafTreeAccess()) return true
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
        val targetFileName = buildTargetProjectFileName(projObj.optString("name", "Untitled_Project"), projId)
        val cleanPayloadText = projObj.toString()

        synchronized(syncLock) {
            writeProjectFileToDir(getInternalMirrorDir(), projId, targetFileName, cleanPayloadText)

            val safTreeUri = getPersistedSafTreeUri()
            if (safTreeUri != null && writeProjectViaSafTree(safTreeUri, projId, targetFileName, cleanPayloadText)) {
                return
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                if (writeProjectViaMediaStore(projId, targetFileName, cleanPayloadText)) {
                    return
                }
            }
            writeProjectFileToDir(getDirectLukrisDir(), projId, targetFileName, cleanPayloadText)
        }
    }

    fun deleteExternalProject(projectId: String) {
        val cleanId = projectId.trim()
        if (cleanId.isEmpty()) return
        cachedExternalUrisByProjId.remove(cleanId)
        synchronized(syncLock) {
            deleteProjectFilesFromDir(getInternalMirrorDir(), cleanId)

            val safTreeUri = getPersistedSafTreeUri()
            if (safTreeUri != null) {
                deleteProjectFromSafTree(safTreeUri, cleanId)
            }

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
            deleteProjectFilesFromDir(getDirectLukrisDir(), cleanId)
        }
    }

    fun scanAndRestoreExternalProjects(): JSONObject {
        synchronized(syncLock) {
            val safTreeUri = getPersistedSafTreeUri()?.takeIf { hasPersistedSafTreeAccess() }
            val hasSaf = safTreeUri != null
            val folderPresent = hasSaf || ensureLukrisFolderExists()
            val candidates = LinkedHashMap<String, ProjectCandidate>()

            val foundSaf = if (safTreeUri != null) {
                scanFromSafTree(safTreeUri, candidates)
            } else {
                false
            }
            val foundDirect = scanProjectDirectoryFiles(getDirectLukrisDir(), candidates, fromExternalFolder = true)
            val foundMediaStore = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                scanFromMediaStoreLukris(candidates)
            } else {
                false
            }
            val foundMirror = scanProjectDirectoryFiles(getInternalMirrorDir(), candidates, fromExternalFolder = false)

            val projectsArr = JSONArray()
            val externalIdsArr = JSONArray()
            val restoredMediaMap = LinkedHashMap<String, JSONObject>()

            for (candidate in candidates.values) {
                if (candidate.sourceUri != null && !candidate.sourceFileName.isNullOrEmpty()) {
                    cachedExternalUrisByProjId[candidate.id] = candidate.sourceFileName to candidate.sourceUri
                }
                val layers = candidate.jsonObj.optJSONArray("layers") ?: continue
                externalIdsArr.put(candidate.id)
                extractMediaRefsWithoutCopying(candidate.jsonObj, layers, restoredMediaMap)
                projectsArr.put(candidate.jsonObj)

                // Pastikan file hasil scan eksternal juga dicerminkan di mirror internal agar ikut Auto Backup
                val targetName = buildTargetProjectFileName(candidate.jsonObj.optString("name", "Project"), candidate.id)
                val mirrorFile = File(getInternalMirrorDir(), targetName)
                if (!mirrorFile.exists() || candidate.fromExternalFolder) {
                    writeProjectFileToDir(getInternalMirrorDir(), candidate.id, targetName, candidate.jsonObj.toString())
                }
            }

            evaluateInstallStateLocked()
            val isReinstallPending = getPrefs().getBoolean(PREF_IS_REINSTALL_NEEDS_RECOVERY, false)
            val hasReadableAccess = hasSaf || foundSaf || foundDirect || (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q)
            val hasReadableListing = hasReadableAccess || candidates.values.any { it.fromExternalFolder }
            val needsGrant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !hasReadableAccess && isReinstallPending
            val shouldAutoPrompt = needsGrant && !getPrefs().getBoolean(PREF_AUTO_PROMPT_SHOWN, false)

            val source = when {
                foundSaf -> "documents_lukris_saf"
                foundDirect && foundMediaStore -> "documents_lukris"
                foundDirect -> "documents_lukris_direct"
                foundMediaStore -> "documents_lukris_mediastore"
                foundMirror -> "internal_backup_mirror"
                folderPresent -> "documents_lukris_empty"
                else -> "none"
            }

            val restoredMediaArr = JSONArray()
            for (item in restoredMediaMap.values) restoredMediaArr.put(item)

            return JSONObject().apply {
                put("folderPresent", folderPresent)
                put("hasFolderAccess", hasReadableAccess)
                put("hasReadableListing", hasReadableListing)
                put("needsFolderGrant", needsGrant)
                put("isReinstallDetected", isReinstallPending)
                put("shouldAutoPromptFolderGrant", shouldAutoPrompt)
                put("safTreeUri", if (hasSaf) safTreeUri.toString() else "")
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

    private fun resolveSafWriteTargetFolderDocId(treeUri: Uri): String {
        val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
        if (rootDocId.endsWith("/$FOLDER_NAME", ignoreCase = true) || rootDocId.equals(FOLDER_NAME, ignoreCase = true)) {
            return rootDocId
        }
        val resolver = context.contentResolver
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, rootDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        )
        try {
            resolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                while (cursor.moveToNext()) {
                    val mime = if (mimeIdx >= 0) (cursor.getString(mimeIdx) ?: "") else ""
                    val name = if (nameIdx >= 0) (cursor.getString(nameIdx) ?: "") else ""
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR && name.equals(FOLDER_NAME, ignoreCase = true)) {
                        val subId = if (idIdx >= 0) cursor.getString(idIdx) else null
                        if (!subId.isNullOrBlank()) return subId
                    }
                }
            }
        } catch (_: Exception) {}
        return rootDocId
    }

    private fun collectSafProjectDocs(
        treeUri: Uri,
        docId: String,
        depth: Int,
        out: MutableList<Triple<Uri, String, Long>>
    ) {
        if (depth > MAX_SAF_SCAN_DEPTH) return
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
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
                    val childId = if (idIdx >= 0) (cursor.getString(idIdx) ?: "") else ""
                    if (childId.isEmpty()) continue
                    val name = if (nameIdx >= 0) (cursor.getString(nameIdx) ?: "") else ""
                    val mime = if (mimeIdx >= 0) (cursor.getString(mimeIdx) ?: "") else ""
                    val size = if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                        collectSafProjectDocs(treeUri, childId, depth + 1, out)
                    } else if (isProjectJsonFileName(name)) {
                        val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId)
                        out.add(Triple(docUri, name, size))
                    }
                }
            }
        } catch (_: Exception) {}
    }

    private fun scanFromSafTree(
        treeUri: Uri,
        candidates: MutableMap<String, ProjectCandidate>
    ): Boolean {
        val rootDocId = try {
            DocumentsContract.getTreeDocumentId(treeUri)
        } catch (_: Exception) {
            return false
        }
        val docs = ArrayList<Triple<Uri, String, Long>>()
        collectSafProjectDocs(treeUri, rootDocId, 0, docs)
        var foundAny = false
        for ((docUri, name, size) in docs) {
            if (size > MAX_JSON_BYTES) continue
            val text = try {
                context.contentResolver.openInputStream(docUri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            } catch (_: Exception) {
                null
            } ?: continue
            if (mergeCandidateIntoMap(candidates, text, docUri, name, fromExternalFolder = true) != null) {
                foundAny = true
            }
        }
        return foundAny
    }

    private fun writeProjectViaSafTree(
        treeUri: Uri,
        projId: String,
        targetFileName: String,
        jsonText: String
    ): Boolean {
        return try {
            val resolver = context.contentResolver
            val targetFolderDocId = resolveSafWriteTargetFolderDocId(treeUri)
            val existingDocs = ArrayList<Triple<Uri, String, Long>>()
            collectSafProjectDocs(treeUri, targetFolderDocId, 0, existingDocs)

            var targetDocUri: Uri? = null
            for ((docUri, name, _) in existingDocs) {
                if (isProjectFileForId(name, projId)) {
                    if (name == targetFileName && targetDocUri == null) {
                        targetDocUri = docUri
                    } else {
                        try { DocumentsContract.deleteDocument(resolver, docUri) } catch (_: Exception) {}
                    }
                }
            }

            if (targetDocUri == null) {
                val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, targetFolderDocId)
                targetDocUri = DocumentsContract.createDocument(resolver, parentUri, "application/json", targetFileName)
            }
            if (targetDocUri == null) return false

            val wrote = resolver.openOutputStream(targetDocUri, "wt")?.use { out ->
                out.write(jsonText.toByteArray(Charsets.UTF_8))
                out.flush()
                true
            } ?: false
            if (wrote) {
                cachedExternalUrisByProjId[projId] = targetFileName to targetDocUri
            }
            wrote
        } catch (e: Exception) {
            NativeRuntimeLogStore.log("storage", "warn", "Simpan SAF Documents/Lukris gagal: ${e.message}", "ProjectFolderSync")
            false
        }
    }

    private fun deleteProjectFromSafTree(treeUri: Uri, cleanId: String) {
        try {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val existingDocs = ArrayList<Triple<Uri, String, Long>>()
            collectSafProjectDocs(treeUri, rootDocId, 0, existingDocs)
            for ((docUri, name, _) in existingDocs) {
                if (isProjectFileForId(name, cleanId)) {
                    try { DocumentsContract.deleteDocument(context.contentResolver, docUri) } catch (_: Exception) {}
                }
            }
        } catch (_: Exception) {}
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

    private fun scanFromMediaStoreLukris(
        candidates: MutableMap<String, ProjectCandidate>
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
            if (mergeCandidateIntoMap(candidates, text, uri, name, fromExternalFolder = true) != null) {
                foundAny = true
            }
        }
        return foundAny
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
