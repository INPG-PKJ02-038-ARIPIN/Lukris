/**
 * Sequential Heavy-Job Task Queue with live percentage progress reporting.
 * Ensures heavy media/audio/CV operations execute in predictable order
 * with accurate HUD spinner + percentage state.
 */
export class TaskQueueManager {
  constructor(onStateChange = null) {
    this._queue = [];
    this._activeJob = null;
    this._running = false;
    this._nextId = 1;
    this._onStateChange = typeof onStateChange === 'function' ? onStateChange : null;
  }

  setListener(fn) {
    this._onStateChange = typeof fn === 'function' ? fn : null;
    this._emit();
  }

  getSnapshot() {
    return {
      active: Boolean(this._activeJob),
      jobId: this._activeJob?.id || null,
      label: this._activeJob?.label || '',
      progress: this._activeJob ? Math.max(0, Math.min(100, Math.round(this._activeJob.progress || 0))) : 0,
      detail: this._activeJob?.detail || '',
      pendingCount: this._queue.length,
      totalActiveAndPending: (this._activeJob ? 1 : 0) + this._queue.length
    };
  }

  _emit() {
    if (this._onStateChange) {
      try {
        this._onStateChange(this.getSnapshot());
      } catch {}
    }
  }

  /**
   * Enqueues an async task `(reportProgress) => Promise<T>`.
   * `reportProgress(pct, detail?)` updates the active job progress percentage (0-100).
   */
  enqueue(label, taskFn, initialDetail = '', timeoutMs = 25000) {
    const safeTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 25000;
    return new Promise((resolve, reject) => {
      const entry = {
        id: this._nextId++,
        label: String(label || 'Memproses...'),
        detail: String(initialDetail || ''),
        progress: 0,
        taskFn,
        timeoutMs: safeTimeout,
        resolve,
        reject
      };
      this._queue.push(entry);
      this._emit();
      if (!this._running) {
        this._drain();
      }
    });
  }

  async _drain() {
    if (this._running) return;
    this._running = true;
    try {
      while (this._queue.length > 0) {
        const job = this._queue.shift();
        this._activeJob = job;
        job.progress = 2;
        this._emit();

        const reportProgress = (pct, detail) => {
          if (this._activeJob !== job) return;
          if (Number.isFinite(Number(pct))) {
            job.progress = Math.max(0, Math.min(100, Math.round(Number(pct))));
          }
          if (detail !== undefined && detail !== null) {
            job.detail = String(detail);
          }
          this._emit();
        };

        let timeoutId = null;
        try {
          if (typeof window !== 'undefined' && typeof window.__mfPushRuntimeLog === 'function') {
            window.__mfPushRuntimeLog('queue', 'info', `Mulai tugas: ${job.label}`, 'TaskQueue');
          }
          const taskPromise = Promise.resolve().then(() => job.taskFn(reportProgress));
          const timeoutPromise = new Promise((_, rejectTimeout) => {
            timeoutId = setTimeout(() => {
              rejectTimeout(new Error(`Task timed out after ${Math.round((job.timeoutMs || 25000) / 1000)}s: ${job.label}`));
            }, job.timeoutMs || 25000);
          });
          const result = await Promise.race([taskPromise, timeoutPromise]);
          job.progress = 100;
          this._emit();
          if (typeof window !== 'undefined' && typeof window.__mfPushRuntimeLog === 'function') {
            window.__mfPushRuntimeLog('queue', 'ok', `Selesai tugas: ${job.label}`, 'TaskQueue');
          }
          job.resolve(result);
        } catch (err) {
          if (typeof window !== 'undefined' && typeof window.__mfPushRuntimeLog === 'function') {
            window.__mfPushRuntimeLog('queue', 'error', `Gagal tugas (${job.label}): ${err?.message || err}`, 'TaskQueue');
          }
          job.reject(err);
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
          this._activeJob = null;
          this._emit();
        }
      }
    } finally {
      this._running = false;
      this._activeJob = null;
      this._emit();
    }
  }
}
