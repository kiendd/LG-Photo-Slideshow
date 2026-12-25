import { EventEmitter } from 'node:events';
import { type FSWatcher, watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FolderInfo, MusicTrack, PhotoItem, SourceStatus } from '../../shared/types.js';
import { type MusicRootMode, scanUsbDirectory } from './scanner.js';
import { detectUsbPhotoRoot } from './usb-detect.js';

export interface UsbWatcherOptions {
  pollIntervalMs?: number;
  debounceMs?: number;
  searchRoots?: string[];
  onWarn?: (message: string) => void;
}

export interface LibrarySnapshot {
  photos: PhotoItem[];
  folders: FolderInfo[];
  skippedCount: number;
  photoRoot: string;
  musicRoot: string | null;
  musicRootMode: MusicRootMode;
  musicTracks: MusicTrack[];
  updatedAt: string;
}

export class UsbWatcher extends EventEmitter {
  private readonly configuredRoot: string;
  private readonly isAutoMode: boolean;
  private readonly searchRoots?: string[];
  private readonly pollIntervalMs: number;
  private readonly debounceMs: number;
  private readonly onWarn: (message: string) => void;

  private activeRoot: string | null = null;
  private status: SourceStatus;
  private snapshot: LibrarySnapshot;
  private fingerprint = '';
  private musicFingerprint = '';
  private watchers = new Map<string, FSWatcher>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private scanning = false;
  private pendingRescan = false;
  private stopped = false;

  constructor(usbRoot: string, options: UsbWatcherOptions = {}) {
    super();
    this.configuredRoot = usbRoot;
    this.isAutoMode = usbRoot.trim().toLowerCase() === 'auto';
    this.searchRoots = options.searchRoots;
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
      photoRoot: usbRoot,
      musicRoot: null,
      musicRootMode: 'none',
      musicTracks: [],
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
      photoRoot: this.snapshot.photoRoot,
      musicRoot: this.snapshot.musicRoot,
      musicRootMode: this.snapshot.musicRootMode,
      musicTracks: [...this.snapshot.musicTracks],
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

  private updateStatus(next: Omit<SourceStatus, 'updatedAt'>): void {
    const changed =
      this.status.state !== next.state ||
      this.status.usbRoot !== next.usbRoot ||
      this.status.photoCount !== next.photoCount ||
      this.status.folderCount !== next.folderCount ||
      this.status.skippedCount !== next.skippedCount ||
      this.status.message !== next.message;

    this.status = {
      ...next,
      updatedAt: new Date().toISOString()
    };

    if (changed) {
      this.emit('status', this.getStatus());
    }
  }

  private computeFingerprint(photos: PhotoItem[], folders: FolderInfo[]): string {
    const pPart = photos
      .map(
        (p) =>
          `${p.id}:${p.sizeBytes}:${Math.floor(p.mtimeMs)}:${p.exifOrientation}:${p.livePhoto ? `${p.livePhoto.sizeBytes}:${Math.floor(p.livePhoto.mtimeMs)}` : ''}`
      )
      .join('|');
    const fPart = folders.map((f) => `${f.path}:${f.totalPhotoCount}`).join('|');
    return `${pPart}#${fPart}`;
  }

  private computeMusicFingerprint(tracks: MusicTrack[], mode: MusicRootMode): string {
    return `${mode}#${tracks.map((t) => `${t.id}:${t.sizeBytes}:${Math.floor(t.mtimeMs)}`).join('|')}`;
  }

  async rescan(): Promise<void> {
    if (this.stopped) return;
    if (this.scanning) {
      this.pendingRescan = true;
      return;
    }
    this.scanning = true;

    try {
      let targetRoot: string | null = this.configuredRoot;
      if (this.isAutoMode) {
        targetRoot = await detectUsbPhotoRoot(this.searchRoots);
      } else {
        try {
          const s = await stat(this.configuredRoot);
          if (!s.isDirectory()) targetRoot = null;
        } catch {
          targetRoot = null;
        }
      }

      if (!targetRoot) {
        this.activeRoot = null;
        this.closeAllWatchers();
        const hadPhotos = this.snapshot.photos.length > 0 || this.snapshot.folders.length > 0;
        const hadMusic = this.snapshot.musicTracks.length > 0;
        this.snapshot = {
          photos: [],
          folders: [],
          skippedCount: 0,
          photoRoot: this.configuredRoot,
          musicRoot: null,
          musicRootMode: 'none',
          musicTracks: [],
          updatedAt: new Date().toISOString()
        };
        this.fingerprint = '';
        this.musicFingerprint = '';
        this.updateStatus({
          state: 'disconnected',
          usbRoot: this.configuredRoot,
          photoCount: 0,
          folderCount: 0,
          skippedCount: 0,
          message: this.isAutoMode
            ? 'Chưa tìm thấy ổ USB chứa ảnh'
            : 'USB source disconnected'
        });
        if (hadPhotos) {
          this.emit('library', this.getSnapshot());
        }
        if (hadMusic) {
          this.emit('music', this.getSnapshot());
        }
        return;
      }

      const rootChanged = this.activeRoot !== targetRoot;
      if (rootChanged) {
        this.activeRoot = targetRoot;
        this.closeAllWatchers();
      }

      const result = await scanUsbDirectory(targetRoot, {
        includeSubfolders: true,
        onWarn: this.onWarn
      });
      if (this.stopped) return;

      this.syncWatchers(result.dirPaths);
      const nextFingerprint = `${result.photoRoot}#${this.computeFingerprint(result.allPhotos, result.folders)}`;
      const nextMusicFingerprint = `${result.musicRoot ?? ''}#${this.computeMusicFingerprint(result.musicTracks, result.musicRootMode)}`;
      const libraryChanged = nextFingerprint !== this.fingerprint;
      const musicChanged = nextMusicFingerprint !== this.musicFingerprint;

      if (libraryChanged || musicChanged) {
        this.fingerprint = nextFingerprint;
        this.musicFingerprint = nextMusicFingerprint;
        this.snapshot = {
          photos: result.allPhotos,
          folders: result.folders,
          skippedCount: result.skippedCount,
          photoRoot: result.photoRoot,
          musicRoot: result.musicRoot,
          musicRootMode: result.musicRootMode,
          musicTracks: result.musicTracks,
          updatedAt: new Date().toISOString()
        };
      }

      this.updateStatus({
        state: 'ready',
        usbRoot: targetRoot,
        photoCount: result.allPhotos.length,
        folderCount: result.folders.length,
        skippedCount: result.skippedCount,
        message: undefined
      });

      if (libraryChanged) {
        this.emit('library', this.getSnapshot());
      }
      if (musicChanged) {
        this.emit('music', this.getSnapshot());
      }
    } catch (err) {
      if (!this.stopped) {
        this.updateStatus({
          state: 'error',
          usbRoot: this.activeRoot ?? this.configuredRoot,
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
