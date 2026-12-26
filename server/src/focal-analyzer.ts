import { execFile } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FocalPoint, PhotoItem } from '../../shared/types.js';

interface CacheEntry {
  mtimeMs: number;
  x: number;
  y: number;
  source: 'face' | 'attention';
}

interface CacheFilePayload {
  version: number;
  entries: Record<string, CacheEntry>;
}

export interface RgbImage {
  rgb: Uint8Array;
  width: number;
  height: number;
}

export interface FocalAnalyzerOptions {
  dataDir: string;
  yieldMs?: number;
  extractRgb?: (photo: PhotoItem, absPath: string) => Promise<RgbImage | null>;
  onResolved?: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function buildOrientFilter(exifOrientation: number): string {
  switch (exifOrientation) {
    case 2:
      return 'hflip,';
    case 3:
      return 'hflip,vflip,';
    case 4:
      return 'vflip,';
    case 5:
      return 'transpose=0,';
    case 6:
      return 'transpose=1,';
    case 7:
      return 'transpose=3,';
    case 8:
      return 'transpose=2,';
    default:
      return '';
  }
}

function computeTargetDims(srcW: number, srcH: number, maxSide = 64): { w: number; h: number } {
  const safeW = srcW > 0 ? srcW : 4;
  const safeH = srcH > 0 ? srcH : 3;
  const scale = maxSide / Math.max(safeW, safeH);
  const w = Math.max(8, Math.round((safeW * scale) / 2) * 2);
  const h = Math.max(8, Math.round((safeH * scale) / 2) * 2);
  return { w, h };
}

function defaultExtractRgb(photo: PhotoItem, absPath: string): Promise<RgbImage | null> {
  const { w, h } = computeTargetDims(photo.width, photo.height, 64);
  const vf = `${buildOrientFilter(photo.exifOrientation)}scale=${w}:${h}`;
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-noautorotate',
    '-i',
    absPath,
    '-vf',
    vf,
    '-frames:v',
    '1',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-'
  ];

  return new Promise((resolve) => {
    const child = execFile(
      'ffmpeg',
      args,
      { encoding: 'buffer', maxBuffer: 2 * 1024 * 1024, timeout: 8000 },
      (err, stdout) => {
        if (err || !stdout || stdout.length < w * h * 3) {
          resolve(null);
          return;
        }
        resolve({
          rgb: new Uint8Array(stdout.buffer, stdout.byteOffset, w * h * 3),
          width: w,
          height: h
        });
      }
    );
    child.on('error', () => resolve(null));
  });
}

export function computeSaliencyFocalPoint(
  rgb: Uint8Array,
  width: number,
  height: number
): FocalPoint {
  if (width < 4 || height < 4 || rgb.length < width * height * 3) {
    return { x: 0.5, y: 0.5, source: 'attention' };
  }

  const luma = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const p = i * 3;
    luma[i] = 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
  }

  const marginX = Math.max(1, Math.floor(width * 0.04));
  const marginY = Math.max(1, Math.floor(height * 0.04));

  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  let maxEnergy = 0;

  for (let y = marginY; y < height - marginY; y++) {
    for (let x = marginX; x < width - marginX; x++) {
      const idx = y * width + x;
      const gx = Math.abs(luma[idx + 1] - luma[idx - 1]);
      const gy = Math.abs(luma[idx + width] - luma[idx - width]);
      const p = idx * 3;
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / 255 : 0;
      const isWarmSkin = r > 90 && g > 40 && b > 20 && r > g && r > b && r - g >= 12;
      const energy = gx + gy + sat * 40 + (isWarmSkin ? 35 : 0);
      if (energy > maxEnergy) maxEnergy = energy;
      if (energy > 12) {
        const weight = energy * energy;
        sumW += weight;
        sumX += weight * ((x + 0.5) / width);
        sumY += weight * ((y + 0.5) / height);
      }
    }
  }

  if (sumW <= 1e-3 || maxEnergy < 18) {
    return { x: 0.5, y: 0.5, source: 'attention' };
  }

  const cx = sumX / sumW;
  const cy = sumY / sumW;
  // Blend slightly toward center on low/medium contrast scenes to avoid erratic edges
  const confidence = clamp((maxEnergy - 18) / 140, 0.25, 1.0);
  const fx = clamp(0.5 + (cx - 0.5) * confidence, 0.05, 0.95);
  const fy = clamp(0.5 + (cy - 0.5) * confidence, 0.05, 0.95);
  return {
    x: Math.round(fx * 1000) / 1000,
    y: Math.round(fy * 1000) / 1000,
    source: 'attention'
  };
}

interface PendingItem {
  photo: PhotoItem;
  absPath: string;
}

export class FocalAnalyzer {
  private readonly dataDir: string;
  private readonly cachePath: string;
  private readonly yieldMs: number;
  private readonly extractRgb: (photo: PhotoItem, absPath: string) => Promise<RgbImage | null>;
  private readonly onResolved?: () => void;

  private readonly entries = new Map<string, CacheEntry>();
  private readonly queuedIds = new Set<string>();
  private readonly queue: PendingItem[] = [];
  private working = false;
  private stopped = false;
  private revision = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  constructor(options: FocalAnalyzerOptions) {
    this.dataDir = options.dataDir;
    this.cachePath = join(options.dataDir, 'focal-cache.json');
    this.yieldMs = options.yieldMs ?? 120;
    this.extractRgb = options.extractRgb ?? defaultExtractRgb;
    this.onResolved = options.onResolved;
  }

  getRevision(): number {
    return this.revision;
  }

  async load(): Promise<void> {
    this.entries.clear();
    try {
      const raw = await readFile(this.cachePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CacheFilePayload>;
      if (parsed && typeof parsed.entries === 'object' && parsed.entries !== null) {
        for (const [id, entry] of Object.entries(parsed.entries)) {
          if (
            entry &&
            typeof entry.mtimeMs === 'number' &&
            typeof entry.x === 'number' &&
            typeof entry.y === 'number'
          ) {
            this.entries.set(id, {
              mtimeMs: entry.mtimeMs,
              x: clamp(entry.x, 0, 1),
              y: clamp(entry.y, 0, 1),
              source: entry.source === 'face' ? 'face' : 'attention'
            });
          }
        }
      }
    } catch {
      // No focal cache yet
    }
  }

  enrichPhoto(photo: PhotoItem, photoRoot: string): PhotoItem {
    const cached = this.entries.get(photo.id);
    if (cached && cached.mtimeMs === photo.mtimeMs) {
      return {
        ...photo,
        focal: { x: cached.x, y: cached.y, source: cached.source }
      };
    }
    if (!this.stopped && photoRoot && !this.queuedIds.has(photo.id)) {
      this.queuedIds.add(photo.id);
      this.queue.push({ photo, absPath: join(photoRoot, photo.relPath) });
      void this.drainQueue();
    }
    return photo;
  }

  private scheduleSave(): void {
    this.dirty = true;
    if (this.saveTimer || this.stopped) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushCache();
    }, 500);
    if (typeof this.saveTimer.unref === 'function') this.saveTimer.unref();
  }

  private async flushCache(): Promise<void> {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      await mkdir(this.dataDir, { recursive: true });
      const obj: Record<string, CacheEntry> = {};
      for (const [id, entry] of this.entries.entries()) {
        obj[id] = entry;
      }
      const tmp = `${this.cachePath}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify({ version: 1, entries: obj }) + '\n', 'utf8');
      await rename(tmp, this.cachePath);
    } catch {
      // Ignore write failures on read-only data dir
    }
  }

  private async drainQueue(): Promise<void> {
    if (this.working || this.stopped) return;
    this.working = true;
    try {
      while (this.queue.length > 0 && !this.stopped) {
        const item = this.queue.shift()!;
        const img = await this.extractRgb(item.photo, item.absPath);
        if (this.stopped) break;
        const focal = img
          ? computeSaliencyFocalPoint(img.rgb, img.width, img.height)
          : { x: 0.5, y: 0.5, source: 'attention' as const };
        this.entries.set(item.photo.id, {
          mtimeMs: item.photo.mtimeMs,
          x: focal.x,
          y: focal.y,
          source: focal.source ?? 'attention'
        });
        this.queuedIds.delete(item.photo.id);
        this.revision += 1;
        this.scheduleSave();
        if (this.onResolved) this.onResolved();
        if (this.yieldMs > 0 && this.queue.length > 0 && !this.stopped) {
          await new Promise((r) => setTimeout(r, this.yieldMs));
        }
      }
      if (this.dirty) {
        await this.flushCache();
      }
    } finally {
      this.working = false;
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.queue.length = 0;
    this.queuedIds.clear();
  }
}
