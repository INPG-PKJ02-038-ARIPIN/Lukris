package com.example

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.lang.ref.WeakReference
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Pure JVM unit & stress tests for [TextureDecodeQueue] and the bitmap staging/cleanup protocol
 * used by [NativeGpuPreviewView] (runs offline without requiring Android Emulator or Robolectric SDK downloads).
 */
class TextureDecodeQueueTest {

    private class FakeBitmap(val id: Int, val byteCount: Int) {
        @Volatile var isRecycled: Boolean = false
            private set

        fun recycleInternal(): Boolean {
            synchronized(this) {
                if (isRecycled) return false
                isRecycled = true
                return true
            }
        }
    }

    private class TrackedBitmapPool {
        private val seq = AtomicInteger(0)
        val allocated = AtomicInteger(0)
        val recycled = AtomicInteger(0)
        val doubleRecycleAttempts = AtomicInteger(0)

        fun create(w: Int = 16, h: Int = 16): FakeBitmap {
            allocated.incrementAndGet()
            return FakeBitmap(seq.incrementAndGet(), w * h * 4)
        }

        fun safeRecycle(bmp: FakeBitmap?) {
            if (bmp == null) return
            if (!bmp.isRecycled) {
                if (bmp.recycleInternal()) {
                    recycled.incrementAndGet()
                } else {
                    doubleRecycleAttempts.incrementAndGet()
                }
            }
        }

        fun activeCount(): Int = allocated.get() - recycled.get()
    }

    private class FakeTexEntry(
        @Volatile var token: String,
        @Volatile var latestRequestedToken: String = token,
        @Volatile var pendingBmp: FakeBitmap? = null,
        @Volatile var dirty: Boolean = false,
        var texId: Int = 0
    )

    @Test
    fun rapidScrubbing_coalescesSameKeyAndKeepsQueueBounded() {
        val queue = TextureDecodeQueue(workerCount = 1, maxPendingKeys = 8, threadNamePrefix = "ScrubTest")
        val gate = CountDownLatch(1)
        val started = CountDownLatch(1)
        val executedTokens = Collections.synchronizedList(mutableListOf<String>())
        val cancelledCount = AtomicInteger(0)

        queue.submit("tex:layer1", {
            started.countDown()
            gate.await(5, TimeUnit.SECONDS)
            executedTokens.add("tok_0")
        })
        assertTrue(started.await(2, TimeUnit.SECONDS))

        for (i in 1..200) {
            val tok = "tok_$i"
            queue.submit(
                key = "tex:layer1",
                work = { executedTokens.add(tok) },
                onCancel = { cancelledCount.incrementAndGet() }
            )
        }

        val midStats = queue.getStats()
        assertEquals("Coalescing must keep at most 1 pending slot per key", 1, midStats.currentPendingSize)
        assertTrue("Queue never exceeds capacity", midStats.maxObservedQueueSize <= 8)
        assertEquals(199, cancelledCount.get())

        gate.countDown()
        assertTrue(queue.awaitIdle(5000))
        queue.shutdownNow()

        assertEquals(listOf("tok_0", "tok_200"), executedTokens)
    }

    @Test
    fun repeatedUploads_latestTokenWinsAndStaleBitmapsRecycled() {
        val queue = TextureDecodeQueue(workerCount = 2, maxPendingKeys = 32, threadNamePrefix = "RepeatTest")
        val pool = TrackedBitmapPool()
        val entry = FakeTexEntry("")
        val gate = CountDownLatch(1)
        val firstStarted = CountDownLatch(1)

        // Start a slow decode for tok_old
        synchronized(entry) { entry.latestRequestedToken = "tok_old" }
        queue.submit("tex:hero", {
            var bmp: FakeBitmap? = null
            try {
                bmp = pool.create(64, 64)
                firstStarted.countDown()
                gate.await(5, TimeUnit.SECONDS)
                synchronized(entry) {
                    if (entry.latestRequestedToken != "tok_old") {
                        pool.safeRecycle(bmp)
                    } else {
                        val prev = entry.pendingBmp
                        entry.token = "tok_old"
                        entry.pendingBmp = bmp
                        entry.dirty = true
                        pool.safeRecycle(prev)
                    }
                }
                bmp = null
            } finally {
                pool.safeRecycle(bmp)
            }
        })
        assertTrue(firstStarted.await(2, TimeUnit.SECONDS))

        // Enqueue newer requests while tok_old is mid-decode
        for (i in 1..15) {
            val tok = "tok_new_$i"
            synchronized(entry) { entry.latestRequestedToken = tok }
            queue.submit("tex:hero", {
                if (entry.latestRequestedToken != tok) return@submit
                var bmp: FakeBitmap? = pool.create(64, 64)
                var prev: FakeBitmap? = null
                try {
                    synchronized(entry) {
                        if (entry.latestRequestedToken != tok) {
                            pool.safeRecycle(bmp)
                        } else {
                            prev = entry.pendingBmp
                            entry.token = tok
                            entry.pendingBmp = bmp
                            entry.dirty = true
                        }
                    }
                    bmp = null
                    pool.safeRecycle(prev)
                } finally {
                    pool.safeRecycle(bmp)
                }
            })
        }

        gate.countDown()
        assertTrue(queue.awaitIdle(5000))
        queue.shutdownNow()

        assertEquals("tok_new_15", entry.token)
        assertTrue(entry.pendingBmp != null && !entry.pendingBmp!!.isRecycled)
        assertEquals("Only the single staged bitmap should remain active", 1, pool.activeCount())

        // Simulate GL upload + finally recycle
        pool.safeRecycle(entry.pendingBmp)
        entry.pendingBmp = null
        assertEquals(0, pool.activeCount())
        assertEquals(0, pool.doubleRecycleAttempts.get())
    }

    @Test
    fun distinctTextureKeys_allPreservedWithinCapacity() {
        val queue = TextureDecodeQueue(workerCount = 2, maxPendingKeys = 32, threadNamePrefix = "DistinctTest")
        val completedKeys = ConcurrentHashMap.newKeySet<String>()
        val cancelled = AtomicInteger(0)

        val totalDistinct = 20
        for (i in 1..totalDistinct) {
            val key = "tex:unique_$i"
            queue.submit(
                key = key,
                work = {
                    Thread.sleep(3)
                    completedKeys.add(key)
                },
                onCancel = { cancelled.incrementAndGet() }
            )
        }

        assertTrue(queue.awaitIdle(5000))
        val stats = queue.getStats()
        queue.shutdownNow()

        assertEquals(0, cancelled.get())
        assertEquals(totalDistinct, completedKeys.size)
        assertEquals(0L, stats.evicted)
    }

    @Test
    fun queueOverflow_evictsOldestWithoutCrashAndRunsNewestFirst() {
        val queue = TextureDecodeQueue(workerCount = 1, maxPendingKeys = 4, threadNamePrefix = "OverflowTest")
        val gate = CountDownLatch(1)
        val started = CountDownLatch(1)
        val order = Collections.synchronizedList(mutableListOf<String>())
        val evictedKeys = Collections.synchronizedList(mutableListOf<String>())

        queue.submit("tex:blocker", {
            started.countDown()
            gate.await(5, TimeUnit.SECONDS)
        })
        assertTrue(started.await(2, TimeUnit.SECONDS))

        for (i in 1..10) {
            val k = "tex:k$i"
            val accepted = queue.submit(
                key = k,
                work = { order.add(k) },
                onCancel = { evictedKeys.add(k) }
            )
            assertTrue(accepted)
        }

        val midStats = queue.getStats()
        assertEquals(4, midStats.currentPendingSize)
        assertEquals(4, midStats.maxObservedQueueSize)
        assertEquals(6L, midStats.evicted)
        assertEquals(listOf("tex:k1", "tex:k2", "tex:k3", "tex:k4", "tex:k5", "tex:k6"), evictedKeys)

        gate.countDown()
        assertTrue(queue.awaitIdle(5000))
        queue.shutdownNow()

        assertEquals(listOf("tex:k10", "tex:k9", "tex:k8", "tex:k7"), order)
    }

    @Test
    fun decodeAndScalingFailures_recycleTemporaryBitmapsAndResetToken() {
        val queue = TextureDecodeQueue(workerCount = 1, maxPendingKeys = 8, threadNamePrefix = "FailTest")
        val pool = TrackedBitmapPool()
        val entryDecodeFail = FakeTexEntry("tok_bad", "tok_bad")
        val entryScaleFail = FakeTexEntry("tok_oom", "tok_oom")

        // Decode failure (returns null / throws)
        queue.submit("tex:bad", {
            try {
                throw IllegalArgumentException("Bad base64")
            } catch (_: Exception) {
                synchronized(entryDecodeFail) {
                    if (entryDecodeFail.latestRequestedToken == "tok_bad" && entryDecodeFail.texId == 0 && entryDecodeFail.pendingBmp == null) {
                        entryDecodeFail.token = ""
                        entryDecodeFail.latestRequestedToken = ""
                    }
                }
            }
        })

        // Scaling failure (decoded allocated, createScaledBitmap throws OOM)
        queue.submit("tex:oom", {
            var decoded: FakeBitmap? = null
            var scaled: FakeBitmap? = null
            try {
                decoded = pool.create(256, 256)
                scaled = run { throw OutOfMemoryError("Simulated scaling OOM") }
            } catch (_: OutOfMemoryError) {
                synchronized(entryScaleFail) {
                    if (entryScaleFail.latestRequestedToken == "tok_oom" && entryScaleFail.texId == 0 && entryScaleFail.pendingBmp == null) {
                        entryScaleFail.token = ""
                        entryScaleFail.latestRequestedToken = ""
                    }
                }
            } finally {
                if (scaled != null && scaled !== decoded) pool.safeRecycle(scaled)
                pool.safeRecycle(decoded)
            }
        })

        assertTrue(queue.awaitIdle(5000))
        queue.shutdownNow()

        assertEquals("", entryDecodeFail.token)
        assertEquals("", entryDecodeFail.latestRequestedToken)
        assertEquals("", entryScaleFail.token)
        assertEquals("", entryScaleFail.latestRequestedToken)
        assertEquals("Zero active bitmaps after scaling OOM", 0, pool.activeCount())
        assertEquals(1, pool.recycled.get())
        assertEquals(0, pool.doubleRecycleAttempts.get())
    }

    @Test
    fun explicitCancellation_dropsPendingPayloadAndInvokesOnCancel() {
        val queue = TextureDecodeQueue(workerCount = 1, maxPendingKeys = 8, threadNamePrefix = "CancelTest")
        val gate = CountDownLatch(1)
        val started = CountDownLatch(1)
        val ran = AtomicBoolean(false)
        val onCancelCalled = AtomicBoolean(false)

        queue.submit("tex:hold", {
            started.countDown()
            gate.await(5, TimeUnit.SECONDS)
        })
        assertTrue(started.await(2, TimeUnit.SECONDS))

        var payload: ByteArray? = ByteArray(512 * 1024) { 3 }
        val weakRef = WeakReference(payload)
        val captured = payload
        queue.submit(
            key = "tex:pruned",
            work = { if (captured != null && captured.isNotEmpty()) ran.set(true) },
            onCancel = { onCancelCalled.set(true) }
        )
        payload = null

        assertTrue(queue.cancel("tex:pruned"))
        assertTrue(onCancelCalled.get())
        assertEquals(0, queue.getStats().currentPendingSize)
        assertFalse(queue.cancel("tex:pruned"))

        gate.countDown()
        assertTrue(queue.awaitIdle(5000))
        queue.shutdownNow()

        assertFalse(ran.get())
        assertEquals(1L, queue.getStats().cancelledExplicitly)
        System.gc()
        // weakRef collection is JVM-dependent; informational only
        if (weakRef.get() == null) {
            System.out.println("CANCEL_GC_VERIFIED=true")
        }
    }

    @Test
    fun viewShutdown_drainsQueueAndRejectsNewSubmitsWithoutException() {
        val queue = TextureDecodeQueue(workerCount = 1, maxPendingKeys = 8, threadNamePrefix = "ShutdownTest")
        val gate = CountDownLatch(1)
        val started = CountDownLatch(1)
        val cancelledHooks = AtomicInteger(0)

        queue.submit("tex:running", {
            started.countDown()
            try {
                gate.await(5, TimeUnit.SECONDS)
            } catch (_: InterruptedException) {
            }
        })
        assertTrue(started.await(2, TimeUnit.SECONDS))

        for (i in 1..5) {
            queue.submit("tex:queued_$i", {}, onCancel = { cancelledHooks.incrementAndGet() })
        }

        queue.shutdownNow()
        assertTrue(queue.isShutdown())
        assertEquals(5, cancelledHooks.get())
        assertEquals(0, queue.getStats().currentPendingSize)

        // Post-shutdown submit must return false, invoke onCancel, and NEVER throw
        val postAccepted = queue.submit("tex:after", {}, onCancel = { cancelledHooks.incrementAndGet() })
        assertFalse(postAccepted)
        assertEquals(6, cancelledHooks.get())
        assertEquals(1L, queue.getStats().rejectedAfterShutdown)

        // Idempotent second shutdown
        queue.shutdownNow()
    }

    @Test
    fun concurrentStressTest_500LargeRequestsDuringSimulatedPlayback() {
        val queue = TextureDecodeQueue(workerCount = 3, maxPendingKeys = 32, threadNamePrefix = "StressDecode")
        val pool = TrackedBitmapPool()
        val isReleased = AtomicBoolean(false)
        val entries = ConcurrentHashMap<String, FakeTexEntry>()

        val producerPool = Executors.newFixedThreadPool(4)
        val totalRequests = 500
        val distinctKeys = 16
        val producerDone = CountDownLatch(totalRequests)
        val latestSubmitNs = AtomicLong(0L)
        val latestCompleteNs = AtomicLong(0L)
        val lastKey = "tex:layer_${distinctKeys - 1}"
        val lastExpectedToken = "final_latest_token"

        // Simulated concurrent GL playback consumer draining dirty pendingBitmaps
        val glRunning = AtomicBoolean(true)
        val glUploadedCount = AtomicInteger(0)
        val glSawRecycled = AtomicBoolean(false)
        val glThread = Thread({
            while (glRunning.get() || entries.values.any { it.dirty }) {
                for (entry in entries.values) {
                    if (!entry.dirty) continue
                    val bmpToUpload: FakeBitmap?
                    synchronized(entry) {
                        bmpToUpload = entry.pendingBmp
                        entry.pendingBmp = null
                        entry.dirty = false
                    }
                    if (bmpToUpload != null) {
                        try {
                            if (bmpToUpload.isRecycled) {
                                glSawRecycled.set(true)
                            }
                            glUploadedCount.incrementAndGet()
                        } finally {
                            pool.safeRecycle(bmpToUpload)
                        }
                    }
                }
                Thread.sleep(1)
            }
        }, "SimGlConsumer").apply { isDaemon = true; start() }

        val sharedLargeBase64 = "A".repeat(96 * 1024) // ~96 KB payload per request
        for (i in 0 until totalRequests) {
            val key = "tex:layer_${i % distinctKeys}"
            val token = "tok_$i"
            producerPool.execute {
                try {
                    val payload = sharedLargeBase64
                    val entry = entries.computeIfAbsent(key) { FakeTexEntry(token) }
                    synchronized(entry) { entry.latestRequestedToken = token }
                    queue.submit(
                        key = key,
                        work = {
                            if (isReleased.get() || entry.latestRequestedToken != token || payload.isEmpty()) return@submit
                            var decoded: FakeBitmap? = null
                            var scaled: FakeBitmap? = null
                            try {
                                decoded = pool.create(32, 32)
                                if (isReleased.get() || entry.latestRequestedToken != token) return@submit
                                scaled = pool.create(16, 16)
                                pool.safeRecycle(decoded)
                                decoded = null
                                val finalBmp = scaled!!
                                var prev: FakeBitmap? = null
                                synchronized(entry) {
                                    if (isReleased.get() || entry.latestRequestedToken != token) {
                                        pool.safeRecycle(finalBmp)
                                    } else {
                                        prev = entry.pendingBmp
                                        entry.token = token
                                        entry.pendingBmp = finalBmp
                                        entry.dirty = true
                                    }
                                }
                                scaled = null
                                pool.safeRecycle(prev)
                            } finally {
                                if (scaled != null && scaled !== decoded) pool.safeRecycle(scaled)
                                pool.safeRecycle(decoded)
                            }
                        }
                    )
                } finally {
                    producerDone.countDown()
                }
            }
        }

        assertTrue(producerDone.await(10, TimeUnit.SECONDS))
        producerPool.shutdownNow()

        // Submit explicit final newest request & measure completion latency
        val finalEntry = entries.computeIfAbsent(lastKey) { FakeTexEntry(lastExpectedToken) }
        synchronized(finalEntry) { finalEntry.latestRequestedToken = lastExpectedToken }
        latestSubmitNs.set(System.nanoTime())
        queue.submit(lastKey, {
            val bmp = pool.create(16, 16)
            var prev: FakeBitmap? = null
            synchronized(finalEntry) {
                if (!isReleased.get() && finalEntry.latestRequestedToken == lastExpectedToken) {
                    prev = finalEntry.pendingBmp
                    finalEntry.token = lastExpectedToken
                    finalEntry.pendingBmp = bmp
                    finalEntry.dirty = true
                    latestCompleteNs.set(System.nanoTime())
                } else {
                    pool.safeRecycle(bmp)
                }
            }
            pool.safeRecycle(prev)
        })

        assertTrue(queue.awaitIdle(10_000))
        glRunning.set(false)
        glThread.join(5000)

        isReleased.set(true)
        val stats = queue.getStats()
        queue.shutdownNow()

        val latencyMs = (latestCompleteNs.get() - latestSubmitNs.get()) / 1_000_000.0
        System.out.println(
            "STRESS_METRICS | submitted=${stats.submitted} | totalCancelled=${stats.totalCancelled} " +
                "(superseded=${stats.superseded}, evicted=${stats.evicted}, explicit=${stats.cancelledExplicitly}, rejected=${stats.rejectedAfterShutdown}) " +
                "| completed=${stats.completed} | failed=${stats.failed} " +
                "| maxQueue=${stats.maxObservedQueueSize} | createdWorkers=${stats.createdWorkers} " +
                "| bmpAllocated=${pool.allocated.get()} | bmpRecycled=${pool.recycled.get()} " +
                "| bmpActive=${pool.activeCount()} | doubleRecycle=${pool.doubleRecycleAttempts.get()} " +
                "| glUploaded=${glUploadedCount.get()} | latestLatencyMs=${"%.3f".format(latencyMs)}"
        )

        assertEquals(501L, stats.submitted)
        assertTrue("Max queue size must stay <= 32", stats.maxObservedQueueSize <= 32)
        assertTrue("Worker threads must stay <= 3", stats.createdWorkers <= 3)
        assertEquals("Zero failed tasks", 0L, stats.failed)
        assertFalse("GL consumer must never see a recycled bitmap", glSawRecycled.get())
        assertEquals("Zero leaked active bitmaps", 0, pool.activeCount())
        assertEquals("Zero double-recycle attempts", 0, pool.doubleRecycleAttempts.get())
        assertEquals(lastExpectedToken, finalEntry.token)
        assertTrue("Latest request must complete", latestCompleteNs.get() >= latestSubmitNs.get())
    }
}
