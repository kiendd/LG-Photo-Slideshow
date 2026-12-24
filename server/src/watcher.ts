import { EventEmitter } from 'node:events';
import { type FSWatcher, watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FolderInfo, PhotoItem, SourceStatus } from '../../shared/types.js';
import { scanUsbDirectory } from './scanner.js';

export interface UsbWatcherOptions {
  pollIntervalMs?: number;
  debounceMs?: number;
  onWarn?: (message: string) => void;
}

export interface LibrarySnapshot {
  photos: PhotoItem[];
  folders: FolderInfo[];
  skippedCount: number;
  updatedAt: string;
}

export class UsbWatcher extends EventEmitter {
  private readonly usbRoot: string;
  private readonly pollIntervalMs: number;
  private readonly debounceMs: number;
  private readonly onWarn: (message: string) => void;

  private status: SourceStatus;
  private snapshot: LibrarySnapshot;
  private fingerprint = '';
  private watchers = new Map<string, FSWatcher>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private scanning = false;
  private pendingRescan = false;
  private stopped = false;

  constructor(usbRoot: string, options: UsbWatcherOptions = {}) {
    super();
    this.usbRoot = usbRoot;
    this.pollIntervalMs = options.pollIntervalMs ?? 3000;
    this.debounceMs = options.debounceMs ?? 500;
    this.onWarn = options.onWarn ?? ((msg: string) => console.warn(msg));

    const now = new Date().toISOString();
    this.status = {
      state: 'initializing',
      usbRoot,
      photoCount: 0,
      folderCount: 0,
      skippedCount: 0,
      updatedAt: now
    };
    this.snapshot = {
      photos: [],
      folders: [],
      skippedCount: 0,
      updatedAt: now
    };
  }

  getStatus(): SourceStatus {
    return { ...this.status };
  }

  getSnapshot(): LibrarySnapshot {
    return {
      photos: [...this.snapshot.photos],
      folders: [...this.snapshot.folders],
      skippedCount: this.snapshot.skippedCount,
      updatedAt: this.snapshot.updatedAt
    };
  }

  async start(): Promise<void> {
    this.stopped = false;
    await this.rescan();
    if (this.stopped) return;
    this.pollTimer = setInterval(() => {
      void this.rescan();
    }, this.pollIntervalMs);
    if (typeof this.pollTimer.unref === 'function') {
      this.pollTimer.unref();
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.closeAllWatchers();
  }

  private scheduleRescan(): void {
    if (this.stopped) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.rescan();
    }, this.debounceMs);
  }

  private closeAllWatchers(): void {
    for (const watcher of this.watchers.values()) {
      try {
        watcher.close();
      } catch {
        // Ignore close errors during unplug/teardown
      }
    }
    this.watchers.clear();
  }

  private syncWatchers(dirPaths: string[]): void {
    const nextSet = new Set(dirPaths);
    for (const [dir, watcher] of this.watchers.entries()) {
      if (!nextSet.has(dir)) {
        try {
          watcher.close();
        } catch {
          // Ignore close errors
        }
        this.watchers.delete(dir);
      }
    }
    for (const dir of dirPaths) {
      if (this.watchers.has(dir)) continue;
      try {
        const w = watch(dir, { persistent: false }, () => {
          this.scheduleRescan();
        });
        w.on('error', () => {
          try {
            w.close();
          } catch {
            // Ignore
          }
          this.watchers.delete(dir);
          this.scheduleRescan();
        });
        this.watchers.set(dir, w);
      } catch {
        // Directory may have vanished; polling will catch recovery
      }
    }
  }

  private updateStatus(next: Omit<SourceStatus, 'usbRoot' | 'updatedAt'>): void {
    const changed =
      this.status.state !== next.state ||
      this.status.photoCount !== next.photoCount ||
      this.status.folderCount !== next.folderCount ||
      this.status.skippedCount !== next.skippedCount ||
      this.status.message !== next.message;

    this.status = {
      usbRoot: this.usbRoot,
      ...next,
      updatedAt: new Date().toISOString()
    };

    if (changed) {
      this.emit('status', this.getStatus());
    }
  }

  private computeFingerprint(photos: PhotoItem[], folders: FolderInfo[]): string {
    const pPart = photos
      .map((p) => `${p.id}:${p.sizeBytes}:${Math.floor(p.mtimeMs)}:${p.exifOrientation}`)
      .join('|');
    const fPart = folders.map((f) => `${f.path}:${f.totalPhotoCount}`).join('|');
    return `${pPart}#${fPart}`;
  }

  async rescan(): Promise<void> {
    if (this.stopped) return;
    if (this.scanning) {
      this.pendingRescan = true;
      return;
    }
    this.scanning = true;

    try {
      let rootExists = false;
      try {
        const s = await stat(this.usbRoot);
        rootExists = s.isDirectory();
      } catch {
        rootExists = false;
      }

      if (!rootExists) {
        this.closeAllWatchers();
        const hadPhotos = this.snapshot.photos.length > 0 || this.snapshot.folders.length > 0;
        this.snapshot = {
          photos: [],
          folders: [],
          skippedCount: 0,
          updatedAt: new Date().toISOString()
        };
        this.fingerprint = '';
        this.updateStatus({
          state: 'disconnected',
          photoCount: 0,
          folderCount: 0,
          skippedCount: 0,
          message: 'USB source disconnected'
        });
        if (hadPhotos) {
          this.emit('library', this.getSnapshot());
        }
        return;
      }

      const result = await scanUsbDirectory(this.usbRoot, {
        includeSubfolders: true,
        onWarn: this.onWarn
      });
      if (this.stopped) return;

      this.syncWatchers(result.dirPaths);
      const nextFingerprint = this.computeFingerprint(result.allPhotos, result.folders);
      const libraryChanged = nextFingerprint !== this.fingerprint;

      if (libraryChanged) {
        this.fingerprint = nextFingerprint;
        this.snapshot = {
          photos: result.allPhotos,
          folders: result.folders,
          skippedCount: result.skippedCount,
          updatedAt: new Date().toISOString()
        };
      }

      this.updateStatus({
        state: 'ready',
        photoCount: result.allPhotos.length,
        folderCount: result.folders.length,
        skippedCount: result.skippedCount,
        message: undefined
      });

      if (libraryChanged) {
        this.emit('library', this.getSnapshot());
      }
    } catch (err) {
      if (!this.stopped) {
        this.updateStatus({
          state: 'error',
          photoCount: this.snapshot.photos.length,
          folderCount: this.snapshot.folders.length,
          skippedCount: this.snapshot.skippedCount,
          message: err instanceof Error ? err.message : String(err)
        });
      }
    } finally {
      this.scanning = false;
      if (this.pendingRescan && !this.stopped) {
        this.pendingRescan = false;
        this.scheduleRescan();
      }
    }
  }
}
