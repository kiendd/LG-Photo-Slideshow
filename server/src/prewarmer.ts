import { normalize, resolve, sep } from 'node:path';
import type {
  CacheProgress,
  ImageResolution,
  PhotoItem,
  PlannedSlideFrame
} from '../../shared/types.js';
import { filterPhotosBySettings } from './app.js';
import { planSlideFrames } from './layout-planner.js';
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

interface DevicePrewarmPlan {
  frames: PlannedSlideFrame[];
  needBlur: boolean;
  cursorIndex: number;
  updatedAt: number;
}

const MAX_TRACKED_DEVICES = 8;
const PRIORITY_LOOKAHEAD_FRAMES = 15;

export class CachePrewarmer {
  private readonly watcher: UsbWatcher;
  private readonly settingsStore: SettingsStore;
  private readonly resizer: ImageResizer;
  private readonly yieldMs: number;
  private readonly progressThrottleMs: number;
  private readonly onProgress?: (progress: CacheProgress) => void;

  private readonly devicePlans = new Map<string, DevicePrewarmPlan>();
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

  setDevicePlan(deviceId: string, frames: PlannedSlideFrame[], needBlur: boolean): void {
    const id = deviceId && deviceId.trim() ? deviceId.trim() : 'default';
    const existing = this.devicePlans.get(id);
    const sameHead =
      existing &&
      existing.frames.length === frames.length &&
      frames.length > 0 &&
      existing.frames[0]?.photos[0]?.id === frames[0]?.photos[0]?.id;
    const cursorIndex =
      sameHead && existing.cursorIndex < frames.length ? existing.cursorIndex : 0;

    this.devicePlans.delete(id);
    this.devicePlans.set(id, {
      frames: frames.slice(),
      needBlur,
      cursorIndex,
      updatedAt: Date.now()
    });
    while (this.devicePlans.size > MAX_TRACKED_DEVICES) {
      const oldest = this.devicePlans.keys().next().value;
      if (oldest === undefined) break;
      this.devicePlans.delete(oldest);
    }
    if (!this.stopped) {
      this.trigger();
    }
  }

  hintActivePhoto(photoId: string): void {
    if (!photoId || this.devicePlans.size === 0) return;
    let moved = false;
    for (const plan of this.devicePlans.values()) {
      const idx = plan.frames.findIndex((f) => f.photos.some((p) => p.id === photoId));
      if (idx >= 0 && idx !== plan.cursorIndex) {
        plan.cursorIndex = idx;
        plan.updatedAt = Date.now();
        moved = true;
      }
    }
    if (moved && !this.running && !this.stopped) {
      this.trigger();
    }
  }

  private buildOrderedTasks(
    fallbackPhotos: PhotoItem[],
    fallbackSettings: ReturnType<SettingsStore['get']>
  ): Array<{ photo: PhotoItem; maxRes: ImageResolution; needBlur: boolean }> {
    const ordered: Array<{ photo: PhotoItem; maxRes: ImageResolution; needBlur: boolean }> = [];
    const seen = new Set<string>();
    const pushUnique = (photo: PhotoItem, maxRes: ImageResolution, needBlur: boolean) => {
      const key = `${photo.id}:${maxRes}:${needBlur ? 'b' : 'p'}`;
      if (seen.has(key)) return;
      seen.add(key);
      ordered.push({ photo, maxRes, needBlur });
    };

    const activePlans = Array.from(this.devicePlans.values())
      .filter((p) => p.frames.length > 0)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    if (activePlans.length > 0) {
      const maxLen = activePlans.reduce((m, p) => Math.max(m, p.frames.length), 0);
      const priorityCap = Math.min(maxLen, PRIORITY_LOOKAHEAD_FRAMES + 1);
      // 1. Round-robin upcoming window (0..15) across active devices
      for (let offset = 0; offset < priorityCap; offset++) {
        for (const plan of activePlans) {
          if (offset >= plan.frames.length) continue;
          const idx = (plan.cursorIndex + offset) % plan.frames.length;
          const frame = plan.frames[idx];
          for (const photo of frame.photos) {
            pushUnique(photo, frame.cellMaxResolution, plan.needBlur);
          }
        }
      }
      // 2. Remaining frames of active devices
      for (let offset = priorityCap; offset < maxLen; offset++) {
        for (const plan of activePlans) {
          if (offset >= plan.frames.length) continue;
          const idx = (plan.cursorIndex + offset) % plan.frames.length;
          const frame = plan.frames[idx];
          for (const photo of frame.photos) {
            pushUnique(photo, frame.cellMaxResolution, plan.needBlur);
          }
        }
      }
      return ordered;
    }

    // Fallback when no device has requested /api/slides yet
    const frames = planSlideFrames(fallbackPhotos, fallbackSettings);
    const needBlur = fallbackSettings.fitMode === 'fit-blur';
    for (const frame of frames) {
      for (const photo of frame.photos) {
        pushUnique(photo, frame.cellMaxResolution, needBlur);
      }
    }
    return ordered;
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
      const settings = this.settingsStore.get();
      const filtered = filterPhotosBySettings(snapshot.photos, settings);
      if (filtered.length === 0) {
        this.updateProgress({ cached: 0, total: 0, warming: false }, true);
        return;
      }

      const tasks = this.buildOrderedTasks(filtered, settings);
      const total = tasks.length;

      let cached = 0;
      const pending = tasks.filter(({ photo, maxRes, needBlur }) => {
        const keyBase = `${photo.id}:${Math.floor(photo.mtimeMs)}:${photo.sizeBytes}`;
        const hasPhoto = this.resizer.isCached(keyBase, maxRes, photo.exifOrientation, 'photo');
        const hasBlur =
          !needBlur || this.resizer.isCached(keyBase, maxRes, photo.exifOrientation, 'blur');
        if (hasPhoto && hasBlur) {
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

      for (const { photo, maxRes, needBlur } of pending) {
        if (this.stopped || currentRun !== this.runId) return;
        const srcPath = safeJoin(snapshot.photoRoot || status.usbRoot, photo.relPath);
        if (!srcPath) continue;

        const keyBase = `${photo.id}:${Math.floor(photo.mtimeMs)}:${photo.sizeBytes}`;
        try {
          if (!this.resizer.isCached(keyBase, maxRes, photo.exifOrientation, 'photo')) {
            await this.resizer.getOrCreate(
              keyBase,
              srcPath,
              maxRes,
              photo.exifOrientation,
              'low',
              'photo'
            );
          }
          if (this.stopped || currentRun !== this.runId) return;
          if (needBlur && !this.resizer.isCached(keyBase, maxRes, photo.exifOrientation, 'blur')) {
            await this.resizer.getOrCreate(
              keyBase,
              srcPath,
              maxRes,
              photo.exifOrientation,
              'low',
              'blur'
            );
          }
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
