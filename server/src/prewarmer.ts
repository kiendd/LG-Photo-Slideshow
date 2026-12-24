import { normalize, resolve, sep } from 'node:path';
import type { CacheProgress } from '../../shared/types.js';
import type { ImageResizer } from './resizer.js';
import type { SettingsStore } from './settings-store.js';
import type { UsbWatcher } from './watcher.js';

export interface CachePrewarmerOptions {
  watcher: UsbWatcher;
  settingsStore: SettingsStore;
  resizer: ImageResizer;
  yieldMs?: number;
  progressThrottleMs?: number;
  onProgress?: (progress: CacheProgress) => void;
}

function safeJoin(baseDir: string, relPath: string): string | null {
  const resolvedBase = resolve(baseDir);
  const cleaned = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = resolve(resolvedBase, cleaned);
  if (full !== resolvedBase && !full.startsWith(resolvedBase + sep)) {
    return null;
  }
  return full;
}

export class CachePrewarmer {
  private readonly watcher: UsbWatcher;
  private readonly settingsStore: SettingsStore;
  private readonly resizer: ImageResizer;
  private readonly yieldMs: number;
  private readonly progressThrottleMs: number;
  private readonly onProgress?: (progress: CacheProgress) => void;

  private progress: CacheProgress = { cached: 0, total: 0, warming: false };
  private runId = 0;
  private running = false;
  private stopped = false;
  private lastEmitMs = 0;

  private readonly onLibrary = () => this.trigger();
  private readonly onStatus = () => {
    if (this.watcher.getStatus().state === 'disconnected') {
      this.runId += 1;
      this.updateProgress({ cached: 0, total: 0, warming: false }, true);
    } else if (this.watcher.getStatus().state === 'ready' && !this.running) {
      this.trigger();
    }
  };

  constructor(options: CachePrewarmerOptions) {
    this.watcher = options.watcher;
    this.settingsStore = options.settingsStore;
    this.resizer = options.resizer;
    this.yieldMs = options.yieldMs ?? 150;
    this.progressThrottleMs = options.progressThrottleMs ?? 1500;
    this.onProgress = options.onProgress;
  }

  getProgress(): CacheProgress {
    return { ...this.progress };
  }

  start(): void {
    this.stopped = false;
    this.watcher.on('library', this.onLibrary);
    this.watcher.on('status', this.onStatus);
    this.trigger();
  }

  stop(): void {
    this.stopped = true;
    this.runId += 1;
    this.watcher.off('library', this.onLibrary);
    this.watcher.off('status', this.onStatus);
    this.updateProgress({ ...this.progress, warming: false }, true);
  }

  trigger(): void {
    if (this.stopped) return;
    this.runId += 1;
    const currentRun = this.runId;
    void this.runPass(currentRun);
  }

  private updateProgress(next: CacheProgress, force: boolean): void {
    const changed =
      this.progress.cached !== next.cached ||
      this.progress.total !== next.total ||
      this.progress.warming !== next.warming;
    this.progress = next;

    if (!this.onProgress || !changed) return;
    const now = Date.now();
    if (force || now - this.lastEmitMs >= this.progressThrottleMs) {
      this.lastEmitMs = now;
      this.onProgress(this.getProgress());
    }
  }

  private async runPass(currentRun: number): Promise<void> {
    this.running = true;
    try {
      const status = this.watcher.getStatus();
      if (status.state !== 'ready') {
        this.updateProgress({ cached: 0, total: 0, warming: false }, true);
        return;
      }

      const snapshot = this.watcher.getSnapshot();
      const maxRes = this.settingsStore.get().maxResolution;
      const total = snapshot.photos.length;
      if (total === 0) {
        this.updateProgress({ cached: 0, total: 0, warming: false }, true);
        return;
      }

      let cached = 0;
      const pending = snapshot.photos.filter((p) => {
        const keyBase = `${p.id}:${Math.floor(p.mtimeMs)}:${p.sizeBytes}`;
        if (this.resizer.isCached(keyBase, maxRes, p.exifOrientation)) {
          cached += 1;
          return false;
        }
        return true;
      });

      if (pending.length === 0) {
        this.updateProgress({ cached, total, warming: false }, true);
        return;
      }

      this.updateProgress({ cached, total, warming: true }, true);

      for (const photo of pending) {
        if (this.stopped || currentRun !== this.runId) return;
        const srcPath = safeJoin(status.usbRoot, photo.relPath);
        if (!srcPath) continue;

        const keyBase = `${photo.id}:${Math.floor(photo.mtimeMs)}:${photo.sizeBytes}`;
        try {
          await this.resizer.getOrCreate(
            keyBase,
            srcPath,
            maxRes,
            photo.exifOrientation,
            'low'
          );
          if (this.stopped || currentRun !== this.runId) return;
          cached += 1;
          this.updateProgress({ cached, total, warming: true }, false);
        } catch {
          // Corrupt/unreadable images are already logged by ImageResizer
        }

        if (this.yieldMs > 0 && !this.stopped && currentRun === this.runId) {
          await new Promise((r) => setTimeout(r, this.yieldMs));
        }
      }

      if (!this.stopped && currentRun === this.runId) {
        this.updateProgress({ cached, total, warming: false }, true);
      }
    } finally {
      if (currentRun === this.runId) {
        this.running = false;
      }
    }
  }
}
