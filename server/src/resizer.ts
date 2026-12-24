import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { MaxResolution } from '../../shared/types.js';
import type { DiskLruCache } from './cache.js';

const execFileAsync = promisify(execFile);

export type ResizerBackend = 'auto' | 'vipsthumbnail' | 'ffmpeg';
export type ResizePriority = 'high' | 'low';

export type ResizeRunner = (
  srcPath: string,
  tmpOutPath: string,
  maxRes: MaxResolution,
  exifOrientation: number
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

function buildFfmpegFilter(maxRes: MaxResolution, exifOrientation: number): string {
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
  const scale = `scale='min(${maxRes},iw)':'min(${maxRes},ih)':force_original_aspect_ratio=decrease`;
  return [...orientFilters, scale].join(',');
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

  private buildKey(cacheKeyBase: string, maxRes: MaxResolution, exifOrientation: number): string {
    return `${cacheKeyBase}:${maxRes}:${exifOrientation}`;
  }

  isCached(cacheKeyBase: string, maxRes: MaxResolution, exifOrientation: number): boolean {
    return this.cache.has(this.buildKey(cacheKeyBase, maxRes, exifOrientation));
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
    maxRes: MaxResolution,
    exifOrientation: number
  ): Promise<void> {
    const filter = buildFfmpegFilter(maxRes, exifOrientation);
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
        '4',
        '-y',
        tmpOutPath
      ],
      { timeout: 30000 }
    );
  }

  protected async runBackend(
    srcPath: string,
    tmpOutPath: string,
    maxRes: MaxResolution,
    exifOrientation: number
  ): Promise<void> {
    if (this.customRunner) {
      await this.customRunner(srcPath, tmpOutPath, maxRes, exifOrientation);
      return;
    }

    const backend = await this.resolveBackend();
    if (backend === 'vipsthumbnail') {
      try {
        // libvips 8.x auto-rotates EXIF by default; omit deprecated --rotate flag
        await execFileAsync(
          'vipsthumbnail',
          [srcPath, '-s', `${maxRes}x${maxRes}`, '-o', `${tmpOutPath}[Q=85,strip]`],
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
        await this.runFfmpeg(srcPath, tmpOutPath, maxRes, exifOrientation);
        return;
      }
    }

    await this.runFfmpeg(srcPath, tmpOutPath, maxRes, exifOrientation);
  }

  async getOrCreate(
    cacheKeyBase: string,
    srcPath: string,
    maxRes: MaxResolution,
    exifOrientation: number,
    priority: ResizePriority = 'high'
  ): Promise<string> {
    const key = this.buildKey(cacheKeyBase, maxRes, exifOrientation);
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

        await this.runBackend(srcPath, tmpOut, maxRes, exifOrientation);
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
