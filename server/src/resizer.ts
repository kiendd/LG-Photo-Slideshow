import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ImageResolution, ImageVariant } from '../../shared/types.js';
import type { DiskLruCache } from './cache.js';

const execFileAsync = promisify(execFile);

export type ResizerBackend = 'auto' | 'vipsthumbnail' | 'ffmpeg';
export type ResizePriority = 'high' | 'low';

export const BLUR_MAX_PX = 128;
const BLUR_VIPS_PX = 96;

export type ResizeRunner = (
  srcPath: string,
  tmpOutPath: string,
  maxRes: ImageResolution,
  exifOrientation: number,
  variant: ImageVariant
) => Promise<void>;

export interface ImageResizerOptions {
  cache: DiskLruCache;
  maxConcurrency?: number;
  backend?: ResizerBackend;
  onWarn?: (message: string) => void;
  runCommand?: ResizeRunner;
}

export class CorruptImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorruptImageError';
  }
}

function buildFfmpegFilter(
  maxRes: ImageResolution,
  exifOrientation: number,
  variant: ImageVariant
): string {
  const orientFilters: string[] = [];
  switch (exifOrientation) {
    case 2:
      orientFilters.push('hflip');
      break;
    case 3:
      orientFilters.push('hflip', 'vflip');
      break;
    case 4:
      orientFilters.push('vflip');
      break;
    case 5:
      orientFilters.push('transpose=0');
      break;
    case 6:
      orientFilters.push('transpose=1');
      break;
    case 7:
      orientFilters.push('transpose=3');
      break;
    case 8:
      orientFilters.push('transpose=2');
      break;
    default:
      break;
  }
  const targetPx = variant === 'blur' ? BLUR_MAX_PX : maxRes;
  const scale = `scale='min(${targetPx},iw)':'min(${targetPx},ih)':force_original_aspect_ratio=decrease`;
  const filters = [...orientFilters, scale];
  if (variant === 'blur') {
    filters.push('gblur=sigma=4', 'colorchannelmixer=rr=0.45:gg=0.45:bb=0.45');
  }
  return filters.join(',');
}

interface Waiter {
  key: string;
  start: () => void;
}

export class ImageResizer {
  private readonly cache: DiskLruCache;
  private readonly maxConcurrency: number;
  private readonly requestedBackend: ResizerBackend;
  private readonly onWarn: (message: string) => void;
  private readonly customRunner?: ResizeRunner;

  private detectedBackend: 'vipsthumbnail' | 'ffmpeg' | null = null;
  private inFlight = new Map<string, Promise<string>>();
  private activeCount = 0;
  private highQueue: Waiter[] = [];
  private lowQueue: Waiter[] = [];

  constructor(options: ImageResizerOptions) {
    this.cache = options.cache;
    const requested = options.maxConcurrency ?? 1;
    this.maxConcurrency = Math.max(1, Math.min(2, Math.floor(requested)));
    this.requestedBackend = options.backend ?? 'auto';
    this.onWarn = options.onWarn ?? ((msg: string) => console.warn(msg));
    this.customRunner = options.runCommand;
  }

  private buildKey(
    cacheKeyBase: string,
    maxRes: ImageResolution,
    exifOrientation: number,
    variant: ImageVariant = 'photo'
  ): string {
    const dim = variant === 'blur' ? BLUR_MAX_PX : maxRes;
    const tag = variant === 'blur' ? 'blur-v2' : 'photo';
    return `${cacheKeyBase}:${dim}:${exifOrientation}:${tag}`;
  }

  isCached(
    cacheKeyBase: string,
    maxRes: ImageResolution,
    exifOrientation: number,
    variant: ImageVariant = 'photo'
  ): boolean {
    return this.cache.has(this.buildKey(cacheKeyBase, maxRes, exifOrientation, variant));
  }

  private async resolveBackend(): Promise<'vipsthumbnail' | 'ffmpeg'> {
    if (this.requestedBackend === 'vipsthumbnail' || this.requestedBackend === 'ffmpeg') {
      return this.requestedBackend;
    }
    if (this.detectedBackend) return this.detectedBackend;
    try {
      await execFileAsync('vipsthumbnail', ['--version'], { timeout: 3000 });
      this.detectedBackend = 'vipsthumbnail';
    } catch {
      this.detectedBackend = 'ffmpeg';
    }
    return this.detectedBackend;
  }

  private promoteIfLow(key: string): void {
    const idx = this.lowQueue.findIndex((w) => w.key === key);
    if (idx !== -1) {
      const [item] = this.lowQueue.splice(idx, 1);
      this.highQueue.push(item);
    }
  }

  private acquireSlot(key: string, priority: ResizePriority): Promise<void> {
    if (this.activeCount < this.maxConcurrency) {
      this.activeCount += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const waiter: Waiter = {
        key,
        start: () => {
          this.activeCount += 1;
          resolve();
        }
      };
      if (priority === 'high') {
        this.highQueue.push(waiter);
      } else {
        this.lowQueue.push(waiter);
      }
    });
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.highQueue.shift() ?? this.lowQueue.shift();
    if (next) next.start();
  }

  private async runFfmpeg(
    srcPath: string,
    tmpOutPath: string,
    maxRes: ImageResolution,
    exifOrientation: number,
    variant: ImageVariant
  ): Promise<void> {
    const filter = buildFfmpegFilter(maxRes, exifOrientation, variant);
    const qv = variant === 'blur' ? '6' : '4';
    await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-noautorotate',
        '-i',
        srcPath,
        '-vf',
        filter,
        '-frames:v',
        '1',
        '-q:v',
        qv,
        '-y',
        tmpOutPath
      ],
      { timeout: 30000 }
    );
  }

  protected async runBackend(
    srcPath: string,
    tmpOutPath: string,
    maxRes: ImageResolution,
    exifOrientation: number,
    variant: ImageVariant = 'photo'
  ): Promise<void> {
    if (this.customRunner) {
      await this.customRunner(srcPath, tmpOutPath, maxRes, exifOrientation, variant);
      return;
    }

    // Pre-darkened blur-v2 prefers ffmpeg colorchannelmixer so TV can draw opaque
    if (variant === 'blur' && this.requestedBackend !== 'vipsthumbnail') {
      try {
        await this.runFfmpeg(srcPath, tmpOutPath, maxRes, exifOrientation, variant);
        return;
      } catch (ffErr) {
        if (this.requestedBackend === 'ffmpeg') throw ffErr;
        this.onWarn(
          `ffmpeg blur-v2 failed for (${srcPath}), falling back to vipsthumbnail: ${
            ffErr instanceof Error ? ffErr.message : String(ffErr)
          }`
        );
        await execFileAsync(
          'vipsthumbnail',
          [srcPath, '-s', `${BLUR_VIPS_PX}x${BLUR_VIPS_PX}`, '-o', `${tmpOutPath}[Q=65,strip]`],
          { timeout: 30000 }
        );
        return;
      }
    }

    const backend = await this.resolveBackend();
    if (backend === 'vipsthumbnail') {
      const targetPx = variant === 'blur' ? BLUR_VIPS_PX : maxRes;
      const quality = variant === 'blur' ? 65 : 85;
      try {
        // libvips 8.x auto-rotates EXIF by default; omit deprecated --rotate flag
        await execFileAsync(
          'vipsthumbnail',
          [srcPath, '-s', `${targetPx}x${targetPx}`, '-o', `${tmpOutPath}[Q=${quality},strip]`],
          { timeout: 30000 }
        );
        return;
      } catch (vipsErr) {
        if (this.requestedBackend === 'vipsthumbnail') throw vipsErr;
        this.onWarn(
          `vipsthumbnail failed for (${srcPath}), falling back to ffmpeg: ${
            vipsErr instanceof Error ? vipsErr.message : String(vipsErr)
          }`
        );
        await this.runFfmpeg(srcPath, tmpOutPath, maxRes, exifOrientation, variant);
        return;
      }
    }

    await this.runFfmpeg(srcPath, tmpOutPath, maxRes, exifOrientation, variant);
  }

  async getOrCreate(
    cacheKeyBase: string,
    srcPath: string,
    maxRes: ImageResolution,
    exifOrientation: number,
    priority: ResizePriority = 'high',
    variant: ImageVariant = 'photo'
  ): Promise<string> {
    const key = this.buildKey(cacheKeyBase, maxRes, exifOrientation, variant);
    const cached = await this.cache.get(key);
    if (cached) return cached;

    const existing = this.inFlight.get(key);
    if (existing) {
      if (priority === 'high') {
        this.promoteIfLow(key);
      }
      return existing;
    }

    const work = (async (): Promise<string> => {
      await this.acquireSlot(key, priority);
      const cacheDir = this.cache.getDir();
      await mkdir(cacheDir, { recursive: true });
      const tmpOut = join(cacheDir, `${Date.now()}-${randomBytes(6).toString('hex')}.tmp.jpg`);

      try {
        const hitAgain = await this.cache.get(key);
        if (hitAgain) return hitAgain;

        await this.runBackend(srcPath, tmpOut, maxRes, exifOrientation, variant);
        return await this.cache.put(key, tmpOut);
      } catch (err) {
        await unlink(tmpOut).catch(() => {});
        const msg = `Failed to resize image (${srcPath}): ${err instanceof Error ? err.message : String(err)}`;
        this.onWarn(msg);
        throw new CorruptImageError(msg);
      } finally {
        this.releaseSlot();
      }
    })();

    this.inFlight.set(key, work);
    try {
      return await work;
    } finally {
      this.inFlight.delete(key);
    }
  }
}
