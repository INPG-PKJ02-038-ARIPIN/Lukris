package com.example

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

  @Test
  fun `read string from context`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val appName = context.getString(R.string.app_name)
    assertEquals("LUKRIS", appName)
  }

  @Test
  fun `mediaStorageHelper serves index html and byte range requests`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val helper = MediaStorageHelper(context)

    val indexResp = helper.interceptRequest(fakeRequest("https://${MediaStorageHelper.APP_HOST}/"))
    assertNotNull(indexResp)
    assertEquals("text/html", indexResp!!.mimeType)
    assertEquals(200, indexResp.statusCode)
    val htmlText = indexResp.data.bufferedReader().use { it.readText() }
    assertTrue(htmlText.contains("LUKRIS"))

    val missingResp = helper.interceptRequest(fakeRequest("https://${MediaStorageHelper.APP_HOST}/media/nonexistent.mp4"))
    assertNotNull(missingResp)
    assertEquals(404, missingResp!!.statusCode)

    val sampleMedia = File(helper.mediaDir, "sample_clip.mp4")
    sampleMedia.writeBytes("0123456789ABCDEF".toByteArray())
    val rangeResp = helper.interceptRequest(
      fakeRequest("https://${MediaStorageHelper.APP_HOST}/media/sample_clip.mp4", mapOf("Range" to "bytes=4-9"))
    )
    assertNotNull(rangeResp)
    assertEquals(206, rangeResp!!.statusCode)
    assertEquals("video/mp4", rangeResp.mimeType)
    assertEquals("bytes 4-9/16", rangeResp.responseHeaders["Content-Range"])
    val slice = rangeResp.data.readBytes().decodeToString()
    assertEquals("456789", slice)

    val suffixResp = helper.interceptRequest(
      fakeRequest("https://${MediaStorageHelper.APP_HOST}/media/sample_clip.mp4", mapOf("Range" to "bytes=-4"))
    )
    assertNotNull(suffixResp)
    assertEquals(206, suffixResp!!.statusCode)
    assertEquals("bytes 12-15/16", suffixResp.responseHeaders["Content-Range"])
    assertEquals("CDEF", suffixResp.data.readBytes().decodeToString())
    sampleMedia.delete()
  }

  @Test
  fun `nativeMp4Exporter reports baseline capabilities cleanly`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val exporter = NativeMp4Exporter(context, File(context.filesDir, "exports"))
    val caps = exporter.getMaxSupportedResolution()
    assertTrue(caps.getInt("maxWidth") >= 1920)
    assertTrue(caps.getInt("maxHeight") >= 1080)
  }

  @Test
  fun `stickerLibraryManager normalizes openverse gif results and https thumbnails`() {
    val raw = """
      {
        "page_count": 3,
        "results": [
          {
            "id": "abc-123",
            "title": "Sparkle Star",
            "creator": "artist",
            "license": "cc0",
            "url": "https://cdn.example.org/sparkle.gif",
            "thumbnail": "http://api.openverse.org/v1/images/abc-123/thumb/",
            "width": 320,
            "height": 320
          },
          {
            "id": "def-456",
            "url": "https://cdn.example.org/pop.gif"
          }
        ]
      }
    """.trimIndent()
    val parsed = StickerLibraryManager.parseOpenverseImagesJson(raw, 1)
    assertTrue(parsed.getBoolean("ok"))
    assertTrue(parsed.getBoolean("hasMore"))
    val results = parsed.getJSONArray("results")
    assertEquals(2, results.length())
    val first = results.getJSONObject(0)
    assertEquals("ov_abc-123", first.getString("id"))
    assertEquals("https://api.openverse.org/v1/images/abc-123/thumb/", first.getString("thumbnail"))
    val second = results.getJSONObject(1)
    assertEquals("https://api.openverse.org/v1/images/def-456/thumb/", second.getString("thumbnail"))
  }

  @Test
  fun `projectFolderSyncHelper merges candidates and recovers via internal mirror`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val storageHelper = MediaStorageHelper(context)
    val helper = ProjectFolderSyncHelper(context, storageHelper)

    assertEquals(
      "My_Vlog__p123.mfproj.json",
      ProjectFolderSyncHelper.buildTargetProjectFileName("My Vlog", "p123")
    )
    assertTrue(ProjectFolderSyncHelper.isProjectFileForId("My_Vlog__p123.mfproj.json", "p123"))
    assertTrue(ProjectFolderSyncHelper.isProjectFileForId("p123.json", "p123"))

    val tempDir = File(context.cacheDir, "lukris_test_proj_scan").apply {
      deleteRecursively()
      mkdirs()
    }
    val olderJson = """{"id":"p_merge","name":"Old Name","updatedAt":1000,"layers":[]}"""
    val newerJson = """{"id":"p_merge","name":"Newest Name","updatedAt":5000,"layers":[]}"""
    assertTrue(ProjectFolderSyncHelper.writeProjectFileToDir(tempDir, "p_merge", "Old_Name__p_merge.mfproj.json", olderJson))

    val candidates = LinkedHashMap<String, ProjectFolderSyncHelper.Companion.ProjectCandidate>()
    assertTrue(ProjectFolderSyncHelper.scanProjectDirectoryFiles(tempDir, candidates, fromExternalFolder = false))
    ProjectFolderSyncHelper.mergeCandidateIntoMap(candidates, newerJson, null, "Newest__p_merge.mfproj.json", fromExternalFolder = true)
    assertEquals(1, candidates.size)
    assertEquals("Newest Name", candidates["p_merge"]?.jsonObj?.getString("name"))
    assertTrue(candidates["p_merge"]?.fromExternalFolder == true)
    tempDir.deleteRecursively()

    val projJson = """{"id":"proj_mirror_recover","name":"Recovered Month Later","updatedAt":9000,"layers":[],"fps":60,"width":1080,"height":1920}"""
    helper.syncProjectToExternal(projJson)
    val syncResult = helper.scanAndRestoreExternalProjects()
    val projects = syncResult.getJSONArray("projects")
    var found = false
    for (i in 0 until projects.length()) {
      if (projects.getJSONObject(i).optString("id") == "proj_mirror_recover") {
        found = true
      }
    }
    assertTrue("Project must be recoverable from internal mirror / external scan", found)
    assertTrue(syncResult.has("needsFolderGrant"))
    assertTrue(syncResult.has("hasReadableListing"))

    val status = helper.getStatusJson()
    assertEquals("Documents/Lukris", status.getString("folderLabel"))

    helper.deleteExternalProject("proj_mirror_recover")
    val afterDelete = helper.scanAndRestoreExternalProjects().getJSONArray("projects")
    var stillPresent = false
    for (i in 0 until afterDelete.length()) {
      if (afterDelete.getJSONObject(i).optString("id") == "proj_mirror_recover") {
        stillPresent = true
      }
    }
    assertTrue("Deleted project should be removed from mirror and external stores", !stillPresent)
  }

  private fun fakeRequest(urlStr: String, headers: Map<String, String> = emptyMap()): WebResourceRequest {
    val parsed = Uri.parse(urlStr)
    return object : WebResourceRequest {
      override fun getUrl(): Uri = parsed
      override fun isForMainFrame(): Boolean = false
      override fun isRedirect(): Boolean = false
      override fun hasGesture(): Boolean = false
      override fun getMethod(): String = "GET"
      override fun getRequestHeaders(): Map<String, String> = headers
    }
  }
}
