package com.example

import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.math.max

/**
 * Bounded, keyed latest-request-wins decode queue designed for video preview texture decoding.
 *
 * - Per-key coalescing: submitting a new task for an existing pending [key] immediately replaces
 *   and drops the older pending task (releasing any captured Base64 payload reference right away)
 *   without consuming an additional queue slot and without affecting other texture keys.
 * - Bounded capacity ([maxPendingKeys]): if more than [maxPendingKeys] distinct keys are queued
 *   simultaneously, the oldest pending key (FIFO head) is evicted cleanly via its [onCancel] hook
 *   so the newest request is never rejected or dropped with an exception.
 * - Newest-first priority: workers dequeue the most recently submitted/updated pending key (LIFO
 *   tail) so active scrubbing/visible preview textures finish first.
 * - Fixed worker count: creates at most [workerCount] reusable daemon threads on demand and blocks
 *   efficiently via [ReentrantLock] + [java.util.concurrent.locks.Condition] (zero busy-waiting).
 */
internal class TextureDecodeQueue(
    private val workerCount: Int = 2,
    val maxPendingKeys: Int = DEFAULT_MAX_PENDING_KEYS,
    private val threadNamePrefix: String = "LukrisTexDecode"
) {
    companion object {
        /**
         * Active preview scenes hold visible layers (video/image/text/sticker/mask overlays + LUTs).
         * 32 distinct pending keys covers multi-layer preview bursts with headroom while capping
         * retained in-queue Base64/file decode payloads strictly.
         */
        const val DEFAULT_MAX_PENDING_KEYS = 32
    }

    data class Stats(
        val submitted: Long,
        val superseded: Long,
        val evicted: Long,
        val cancelledExplicitly: Long,
        val rejectedAfterShutdown: Long,
        val completed: Long,
        val failed: Long,
        val maxObservedQueueSize: Int,
        val currentPendingSize: Int,
        val activeWorkers: Int,
        val createdWorkers: Int
    ) {
        val totalCancelled: Long
            get() = superseded + evicted + cancelledExplicitly + rejectedAfterShutdown
    }

    private class PendingTask(
        val key: String,
        var work: (() -> Unit)?,
        var onCancel: (() -> Unit)?
    ) {
        fun detachAndCancel() {
            work = null
            val cancelHook = onCancel
            onCancel = null
            if (cancelHook != null) {
                try {
                    cancelHook.invoke()
                } catch (_: Throwable) {
                }
            }
        }
    }

    private val effectiveWorkers = max(1, workerCount)
    private val effectiveCapacity = max(1, maxPendingKeys)

    private val lock = ReentrantLock()
    private val notEmpty = lock.newCondition()
    private val idleCondition = lock.newCondition()
    private val pending = LinkedHashMap<String, PendingTask>(effectiveCapacity, 0.75f, false)
    private val workerThreads = ArrayList<Thread>(effectiveWorkers)
    private val shutdown = AtomicBoolean(false)

    private val submittedCount = AtomicLong(0L)
    private val supersededCount = AtomicLong(0L)
    private val evictedCount = AtomicLong(0L)
    private val cancelledExplicitlyCount = AtomicLong(0L)
    private val rejectedAfterShutdownCount = AtomicLong(0L)
    private val completedCount = AtomicLong(0L)
    private val failedCount = AtomicLong(0L)
    private val maxObservedQueue = AtomicInteger(0)
    private val activeWorkerCount = AtomicInteger(0)

    fun isShutdown(): Boolean = shutdown.get()

    /**
     * Submits a decode task keyed by [key]. Never throws [java.util.concurrent.RejectedExecutionException].
     * Returns `true` if queued, `false` if already shut down (in which case [onCancel] is invoked).
     */
    fun submit(key: String, work: () -> Unit, onCancel: (() -> Unit)? = null): Boolean {
        submittedCount.incrementAndGet()
        val replacedTask: PendingTask?
        val evictedTask: PendingTask?
        var shouldReject = false

        lock.withLock {
            if (shutdown.get()) {
                shouldReject = true
                replacedTask = null
                evictedTask = null
            } else {
                // Remove first so re-insertion moves this key to the newest tail position.
                replacedTask = pending.remove(key)
                if (replacedTask != null) {
                    supersededCount.incrementAndGet()
                }
                if (pending.size >= effectiveCapacity) {
                    val oldestIter = pending.entries.iterator()
                    if (oldestIter.hasNext()) {
                        evictedTask = oldestIter.next().value
                        oldestIter.remove()
                        evictedCount.incrementAndGet()
                    } else {
                        evictedTask = null
                    }
                } else {
                    evictedTask = null
                }
                pending[key] = PendingTask(key, work, onCancel)
                val curSize = pending.size
                updateMaxObserved(curSize)
                ensureWorkerAvailableLocked()
                notEmpty.signal()
            }
        }

        // Invoke cancellation callbacks outside the lock to prevent lock-order inversions / deadlocks.
        if (shouldReject) {
            rejectedAfterShutdownCount.incrementAndGet()
            try {
                onCancel?.invoke()
            } catch (_: Throwable) {
            }
            return false
        }
        replacedTask?.detachAndCancel()
        evictedTask?.detachAndCancel()
        return true
    }

    /**
     * Cancels and drops any queued (not yet running) task for [key], releasing its references immediately.
     */
    fun cancel(key: String): Boolean {
        val removed = lock.withLock {
            val task = pending.remove(key)
            if (task != null) {
                cancelledExplicitlyCount.incrementAndGet()
                if (pending.isEmpty() && activeWorkerCount.get() == 0) {
                    idleCondition.signalAll()
                }
            }
            task
        }
        if (removed != null) {
            removed.detachAndCancel()
            return true
        }
        return false
    }

    /**
     * Cancels all queued pending tasks (releasing payloads immediately), signals shutdown,
     * and interrupts active worker threads. Safe to call multiple times.
     */
    fun shutdownNow() {
        val drained: List<PendingTask>
        val threadsToInterrupt: List<Thread>
        lock.withLock {
            shutdown.set(true)
            drained = ArrayList(pending.values)
            if (drained.isNotEmpty()) {
                cancelledExplicitlyCount.addAndGet(drained.size.toLong())
            }
            pending.clear()
            threadsToInterrupt = ArrayList(workerThreads)
            notEmpty.signalAll()
            if (activeWorkerCount.get() == 0) {
                idleCondition.signalAll()
            }
        }
        for (task in drained) {
            task.detachAndCancel()
        }
        for (t in threadsToInterrupt) {
            try {
                t.interrupt()
            } catch (_: SecurityException) {
            }
        }
    }

    /**
     * Waits until all queued and active tasks have finished (useful for deterministic tests).
     */
    fun awaitIdle(timeoutMs: Long): Boolean {
        var remainingNs = TimeUnit.MILLISECONDS.toNanos(max(0L, timeoutMs))
        lock.withLock {
            while (pending.isNotEmpty() || activeWorkerCount.get() > 0) {
                if (remainingNs <= 0L) return false
                remainingNs = idleCondition.awaitNanos(remainingNs)
            }
            return true
        }
    }

    fun getStats(): Stats = lock.withLock {
        Stats(
            submitted = submittedCount.get(),
            superseded = supersededCount.get(),
            evicted = evictedCount.get(),
            cancelledExplicitly = cancelledExplicitlyCount.get(),
            rejectedAfterShutdown = rejectedAfterShutdownCount.get(),
            completed = completedCount.get(),
            failed = failedCount.get(),
            maxObservedQueueSize = maxObservedQueue.get(),
            currentPendingSize = pending.size,
            activeWorkers = activeWorkerCount.get(),
            createdWorkers = workerThreads.size
        )
    }

    private fun updateMaxObserved(current: Int) {
        while (true) {
            val prev = maxObservedQueue.get()
            if (current <= prev) return
            if (maxObservedQueue.compareAndSet(prev, current)) return
        }
    }

    private fun ensureWorkerAvailableLocked() {
        if (workerThreads.size >= effectiveWorkers) return
        val busy = activeWorkerCount.get()
        if (workerThreads.isEmpty() || busy + pending.size > workerThreads.size) {
            val idx = workerThreads.size + 1
            val t = Thread({ workerLoop() }, "$threadNamePrefix-$idx").apply {
                isDaemon = true
            }
            workerThreads.add(t)
            t.start()
        }
    }

    private fun removeNewestLocked(): PendingTask? {
        if (pending.isEmpty()) return null
        var lastKey: String? = null
        for (k in pending.keys) {
            lastKey = k
        }
        return if (lastKey != null) pending.remove(lastKey) else null
    }

    private fun workerLoop() {
        while (true) {
            val task: PendingTask = lock.withLock<PendingTask?> {
                while (pending.isEmpty()) {
                    if (shutdown.get()) return
                    try {
                        notEmpty.await()
                    } catch (_: InterruptedException) {
                        if (shutdown.get()) return
                    }
                }
                if (shutdown.get()) return
                val next = removeNewestLocked() ?: return@withLock null
                activeWorkerCount.incrementAndGet()
                next
            } ?: continue

            val runnable = task.work
            // Immediately release closure references on the PendingTask holder before running.
            task.work = null
            task.onCancel = null
            try {
                runnable?.invoke()
                completedCount.incrementAndGet()
            } catch (_: Throwable) {
                failedCount.incrementAndGet()
            } finally {
                lock.withLock {
                    if (activeWorkerCount.decrementAndGet() == 0 && pending.isEmpty()) {
                        idleCondition.signalAll()
                    }
                }
            }
        }
    }
}
