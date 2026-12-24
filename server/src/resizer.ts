import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { MaxResolution } from '../../shared/types.js';
import type { DiskLruCache } from './cache.js';

const execFileAsync = promisify(execFile);

export type ResizerBackend = 'auto' | 'vipsthumbnail' | 'ffmpeg';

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

export class ImageResizer {
  private readonly cache: DiskLruCache;
  private readonly maxConcurrency: number;
  private readonly requestedBackend: ResizerBackend;
  private readonly onWarn: (message: string) => void;
  private readonly customRunner?: ResizeRunner;

  private detectedBackend: 'vipsthumbnail' | 'ffmpeg' | null = null;
  private inFlight = new Map<string, Promise<string>>();
  private activeCount = 0;
  private queue: Array<() => void> = [];

  constructor(options: ImageResizerOptions) {
    this.cache = options.cache;
    const requested = options.maxConcurrency ?? 1;
    this.maxConcurrency = Math.max(1, Math.min(2, Math.floor(requested)));
    this.requestedBackend = options.backend ?? 'auto';
    this.onWarn = options.onWarn ?? ((msg: string) => console.warn(msg));
    this.customRunner = options.runCommand;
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

  private acquireSlot(): Promise<void> {
    if (this.activeCount < this.maxConcurrency) {
      this.activeCount += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.queue.push(() => {
        this.activeCount += 1;
        resolve();
      });
    });
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.queue.shift();
    if (next) next();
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
      await execFileAsync(
        'vipsthumbnail',
        [srcPath, '-s', `${maxRes}x${maxRes}`, '--rotate', '-o', `${tmpOutPath}[Q=85,strip]`],
        { timeout: 30000 }
      );
      return;
    }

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

  async getOrCreate(
    cacheKeyBase: string,
    srcPath: string,
    maxRes: MaxResolution,
    exifOrientation: number
  ): Promise<string> {
    const key = `${cacheKeyBase}:${maxRes}:${exifOrientation}`;
    const cached = await this.cache.get(key);
    if (cached) return cached;

    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const work = (async (): Promise<string> => {
      await this.acquireSlot();
      const cacheDir = this.cache.getDir();
      await mkdir(cacheDir, { recursive: true });
      const tmpOut = join(cacheDir, `${Date.now()}-${randomBytes(6).toString('hex')}.tmp.jpg`);

      try {
        // Re-check cache in case a queued sibling populated it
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
