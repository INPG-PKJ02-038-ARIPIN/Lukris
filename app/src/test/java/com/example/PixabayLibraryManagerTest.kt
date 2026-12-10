package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class PixabayLibraryManagerTest {

  @Test
  fun orientationMatchingAndUrlSecurityGuard() {
    assertTrue(PixabayLibraryManager.matchesOrientation(1920, 1080, "landscape"))
    assertFalse(PixabayLibraryManager.matchesOrientation(1080, 1920, "landscape"))
    assertFalse(PixabayLibraryManager.matchesOrientation(1080, 1080, "landscape"))

    assertTrue(PixabayLibraryManager.matchesOrientation(1080, 1920, "portrait"))
    assertFalse(PixabayLibraryManager.matchesOrientation(1920, 1080, "portrait"))
    assertFalse(PixabayLibraryManager.matchesOrientation(1080, 1080, "portrait"))
    assertFalse(PixabayLibraryManager.matchesOrientation(0, 1080, "portrait"))

    assertEquals("all", PixabayLibraryManager.normalizeOrientation("all"))
    assertEquals("all", PixabayLibraryManager.normalizeOrientation(""))
    assertTrue(PixabayLibraryManager.matchesOrientation(1920, 1080, "all"))
    assertTrue(PixabayLibraryManager.matchesOrientation(1080, 1920, "all"))
    assertTrue(PixabayLibraryManager.matchesOrientation(1080, 1080, "all"))
    assertFalse(PixabayLibraryManager.matchesOrientation(0, 1080, "all"))

    assertEquals("Documents/Lukris/Media/Images", PixabayLibraryManager.relativeFolderForType("image"))
    assertEquals("Documents/Lukris/Media/Videos", PixabayLibraryManager.relativeFolderForType("video"))

    assertEquals("abc-123", PixabayLibraryManager.sanitizeApiKey("  \"abc-123\"  "))
    assertEquals("abc-123", PixabayLibraryManager.sanitizeApiKey("`abc-123`"))
    assertEquals("abc-123", PixabayLibraryManager.sanitizeApiKey("PIXABAY_API_KEY=abc-123"))
    assertEquals("testkey1234567890", PixabayLibraryManager.sanitizeApiKey("https://pixabay.com/api/?key=testkey1234567890&q=nature"))
    assertEquals("", PixabayLibraryManager.sanitizeApiKey("your_pixabay_api_key_hereyour_pixabay_api_key_here"))
    assertEquals("test-key-value-1234", PixabayLibraryManager.sanitizeApiKey("test-key-value-1234test-key-value-1234"))
    assertEquals("test-key-value-1234", PixabayLibraryManager.sanitizeApiKey("test-key-value-1234your_pixabay_api_key_here"))
    assertFalse(PixabayLibraryManager.isValidApiKey(""))
    assertFalse(PixabayLibraryManager.isValidApiKey("your_pixabay_api_key_here"))
    assertFalse(PixabayLibraryManager.isValidApiKey("your_pixabay_api_key_hereyour_pixabay_api_key_here"))
    assertFalse(PixabayLibraryManager.isValidApiKey("null"))
    assertFalse(PixabayLibraryManager.isValidApiKey("undefined"))
    assertTrue(PixabayLibraryManager.isValidApiKey("test-key-value"))

    val keyErr = PixabayLibraryManager.formatPixabayHttpError(400, "[ERROR 400] Invalid or missing API key.")
    assertTrue(keyErr.contains("HTTP 400"))
    assertTrue(keyErr.contains("Invalid or missing API key"))
    val paramErr = PixabayLibraryManager.formatPixabayHttpError(400, "[ERROR 400] \"page\" is out of valid range.")
    assertTrue(paramErr.contains("Permintaan Pixabay ditolak"))
    assertTrue(paramErr.contains("out of valid range"))
    val cfErr = PixabayLibraryManager.formatPixabayHttpError(403, "<!DOCTYPE html><html><body>Just a moment...</body></html>")
    assertTrue(cfErr.contains("Cloudflare"))
    assertFalse(cfErr.contains("<html>"))

    assertTrue(PixabayLibraryManager.isSafeHttpsRemoteUrl("https://cdn.pixabay.com/photo/2024/01/01/sample.jpg"))
    assertFalse(PixabayLibraryManager.isSafeHttpsRemoteUrl("http://cdn.pixabay.com/photo/2024/01/01/sample.jpg"))
    assertFalse(PixabayLibraryManager.isSafeHttpsRemoteUrl("https://localhost/secret"))
    assertFalse(PixabayLibraryManager.isSafeHttpsRemoteUrl("https://127.0.0.1/internal"))
    assertFalse(PixabayLibraryManager.isSafeHttpsRemoteUrl("https://192.168.1.50/lan"))
    assertFalse(PixabayLibraryManager.isSafeHttpsRemoteUrl("https://10.0.0.5/internal"))
  }

  @Test
  fun parseImageAndVideoResponsesStrictlyFilterByOrientation() {
    val imagePayload = """
      {
        "totalHits": 3,
        "hits": [
          {
            "id": 101,
            "tags": "mountain, landscape",
            "user": "alice",
            "imageWidth": 1920,
            "imageHeight": 1080,
            "webformatURL": "https://pixabay.com/get/land_640.jpg",
            "largeImageURL": "https://pixabay.com/get/land_1280.jpg"
          },
          {
            "id": 102,
            "tags": "waterfall, portrait",
            "user": "bob",
            "imageWidth": 1080,
            "imageHeight": 1920,
            "webformatURL": "https://pixabay.com/get/port_640.jpg",
            "largeImageURL": "https://pixabay.com/get/port_1280.jpg"
          },
          {
            "id": 103,
            "tags": "square",
            "user": "carol",
            "imageWidth": 1000,
            "imageHeight": 1000,
            "webformatURL": "https://pixabay.com/get/sq_640.jpg"
          }
        ]
      }
    """.trimIndent()

    val portImages = PixabayLibraryManager.parseImageSearchResponse(imagePayload, "portrait", 1)
    assertTrue(portImages.optBoolean("ok"))
    assertEquals(1, portImages.getJSONArray("results").length())
    assertEquals("102", portImages.getJSONArray("results").getJSONObject(0).getString("id"))

    val landImages = PixabayLibraryManager.parseImageSearchResponse(imagePayload, "landscape", 1)
    assertEquals(1, landImages.getJSONArray("results").length())
    assertEquals("101", landImages.getJSONArray("results").getJSONObject(0).getString("id"))

    val allImages = PixabayLibraryManager.parseImageSearchResponse(imagePayload, "all", 1)
    assertEquals(3, allImages.getJSONArray("results").length())

    val videoPayload = """
      {
        "totalHits": 2,
        "hits": [
          {
            "id": 201,
            "tags": "ocean, waves",
            "user": "dave",
            "duration": 14,
            "videos": {
              "small": { "url": "https://cdn.pixabay.com/video/201_small.mp4", "width": 640, "height": 360, "thumbnail": "https://cdn.pixabay.com/201_thumb.jpg" },
              "medium": { "url": "https://cdn.pixabay.com/video/201_med.mp4", "width": 1280, "height": 720, "thumbnail": "https://cdn.pixabay.com/201_thumb.jpg", "size": 409600 }
            }
          },
          {
            "id": 202,
            "tags": "neon, vertical",
            "user": "eve",
            "duration": 9,
            "videos": {
              "small": { "url": "https://cdn.pixabay.com/video/202_small.mp4", "width": 360, "height": 640, "thumbnail": "https://cdn.pixabay.com/202_thumb.jpg" },
              "medium": { "url": "https://cdn.pixabay.com/video/202_med.mp4", "width": 720, "height": 1280, "thumbnail": "https://cdn.pixabay.com/202_thumb.jpg", "size": 310000 }
            }
          }
        ]
      }
    """.trimIndent()

    val (portVideos, _, _) = PixabayLibraryManager.parseVideoSearchPage(videoPayload, "portrait")
    assertEquals(1, portVideos.size)
    assertEquals("202", portVideos[0].getString("id"))
    assertEquals(720, portVideos[0].getInt("width"))
    assertEquals(1280, portVideos[0].getInt("height"))

    val (landVideos, _, _) = PixabayLibraryManager.parseVideoSearchPage(videoPayload, "landscape")
    assertEquals(1, landVideos.size)
    assertEquals("201", landVideos[0].getString("id"))
    assertNotNull(landVideos[0].optString("thumbUrl"))

    val (allVideos, _, _) = PixabayLibraryManager.parseVideoSearchPage(videoPayload, "all")
    assertEquals(2, allVideos.size)
  }

  @Test
  fun missingApiKeyReturnsNeedsApiKeyError() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val storage = MediaStorageHelper(context)
    val mgr = PixabayLibraryManager(context, storage) { "" }
    mgr.clearCustomApiKey()
    val res = mgr.searchPixabayMedia("image", "mountain", "landscape", 1)
    assertFalse(res.optBoolean("ok"))
    assertTrue(res.optBoolean("needsApiKey"))
  }

  @Test
  fun saveAndClearCustomApiKeyInSharedPreferences() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val storage = MediaStorageHelper(context)
    val mgr = PixabayLibraryManager(context, storage) { "" }

    val badSave = mgr.saveCustomApiKey("your_pixabay_api_key_here")
    assertFalse(badSave.optBoolean("ok"))
    assertEquals("", mgr.getSavedCustomApiKey())

    val goodSave = mgr.saveCustomApiKey("  \"12345678-abcdef1234567890\"  ")
    assertTrue(goodSave.optBoolean("ok"))
    assertTrue(goodSave.optBoolean("hasKey"))
    assertEquals("12345678-abcdef1234567890", mgr.getSavedCustomApiKey())

    val cleared = mgr.clearCustomApiKey()
    assertTrue(cleared.optBoolean("ok"))
    assertFalse(cleared.optBoolean("hasKey"))
    assertEquals("", mgr.getSavedCustomApiKey())

    assertTrue(PixabayLibraryManager.isApiKeyErrorResponse(400, "[ERROR 400] Invalid or missing API key."))
    assertFalse(PixabayLibraryManager.isApiKeyErrorResponse(400, "[ERROR 400] \"page\" is out of valid range."))
    assertFalse(PixabayLibraryManager.isApiKeyErrorResponse(403, "<!DOCTYPE html><html>Just a moment</html>"))
  }
}
