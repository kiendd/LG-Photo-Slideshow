import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, open, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { DiskLruCache } from './cache.js';

const execFileAsync = promisify(execFile);

export const MIN_LIVE_PHOTO_DURATION_SEC = 0.15;
export const MAX_LIVE_PHOTO_DURATION_SEC = 5.0;
const LSLP_MAGIC = 'LSLP';

export class CorruptLivePhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorruptLivePhotoError';
  }
}

export function packLslp(fps: number, jpegFrames: Buffer[]): Buffer {
  const header = Buffer.alloc(8);
  header.write(LSLP_MAGIC, 0, 'ascii');
  header.writeUInt16LE(Math.max(1, Math.min(65535, Math.round(fps * 10))), 4);
  header.writeUInt16LE(jpegFrames.length, 6);
  const parts: Buffer[] = [header];
  for (const frame of jpegFrames) {
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32LE(frame.length, 0);
    parts.push(lenBuf, frame);
  }
  return Buffer.concat(parts);
}

export function parseLslp(buf: Buffer): { fps: number; frames: Buffer[] } | null {
  if (buf.length < 8) return null;
  if (buf.toString('ascii', 0, 4) !== LSLP_MAGIC) return null;
  const fps10 = buf.readUInt16LE(4);
  const count = buf.readUInt16LE(6);
  if (fps10 === 0 || count === 0) return null;
  const frames: Buffer[] = [];
  let offset = 8;
  for (let i = 0; i < count; i += 1) {
    if (offset + 4 > buf.length) return null;
    const len = buf.readUInt32LE(offset);
    offset += 4;
    if (len === 0 || offset + len > buf.length) return null;
    frames.push(buf.subarray(offset, offset + len));
    offset += len;
  }
  if (offset !== buf.length) return null;
  return { fps: fps10 / 10, frames };
}

export interface LivePhotoProcessorOptions {
  cache: DiskLruCache;
  maxConcurrency?: number;
  onWarn?: (message: string) => void;
}

export type LivePhotoResolution = 720 | 960 | 1280;

export class LivePhotoProcessor {
  private readonly cache: DiskLruCache;
  private readonly maxConcurrency: number;
  private readonly onWarn: (message: string) => void;
  private inFlight = new Map<string, Promise<string>>();
  private activeCount = 0;
  private queue: Array<() => void> = [];

  constructor(options: LivePhotoProcessorOptions) {
    this.cache = options.cache;
    this.maxConcurrency = Math.max(1, Math.min(2, Math.floor(options.maxConcurrency ?? 1)));
    this.onWarn = options.onWarn ?? ((msg: string) => console.warn(msg));
  }

  private async acquireSlot(): Promise<void> {
    if (this.activeCount < this.maxConcurrency) {
      this.activeCount += 1;
      return;
    }
    await new Promise<void>((resolve) => {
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

  private runWithCache(
    key: string,
    movSrcPath: string,
    producer: (tmpOutPath: string) => Promise<void>
  ): Promise<string> {
    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const job = (async () => {
      const hit = await this.cache.get(key);
      if (hit) return hit;

      await this.acquireSlot();
      const tmpOut = join(
        this.cache.getDir(),
        `live-${Date.now()}-${randomBytes(6).toString('hex')}.tmp`
      );
      try {
        const hitAfterWait = await this.cache.get(key);
        if (hitAfterWait) return hitAfterWait;

        await mkdir(this.cache.getDir(), { recursive: true });
        await producer(tmpOut);
        return await this.cache.put(key, tmpOut);
      } catch (err) {
        await unlink(tmpOut).catch(() => {});
        const msg = err instanceof Error ? err.message : String(err);
        this.onWarn(`Failed to process Live Photo (${movSrcPath}): ${msg}`);
        if (err instanceof CorruptLivePhotoError) throw err;
        throw new CorruptLivePhotoError(`Could not extract Live Photo: ${movSrcPath}`);
      } finally {
        this.releaseSlot();
      }
    })();

    this.inFlight.set(key, job);
    void job.finally(() => {
      this.inFlight.delete(key);
    }).catch(() => {});
    return job;
  }

  async getOrCreateLslp(
    cacheKeyBase: string,
    movSrcPath: string,
    maxRes: LivePhotoResolution = 960
  ): Promise<string> {
    const key = `live:${cacheKeyBase}:${maxRes}:lslp-v1`;
    return this.runWithCache(key, movSrcPath, async (tmpOutPath) => {
      const workDir = await mkdtemp(join(tmpdir(), 'lgs-lslp-'));
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-i',
            movSrcPath,
            '-an',
            '-t',
            String(MAX_LIVE_PHOTO_DURATION_SEC),
            '-vf',
            `fps=10,scale='min(${maxRes},iw)':'min(${maxRes},ih)':force_original_aspect_ratio=decrease`,
            '-frames:v',
            '40',
            '-q:v',
            '5',
            join(workDir, 'f_%03d.jpg')
          ],
          { timeout: 30000 }
        );
        const names = (await readdir(workDir))
          .filter((n) => n.endsWith('.jpg'))
          .sort((a, b) => a.localeCompare(b));
        if (names.length === 0) {
          throw new CorruptLivePhotoError(`No video frames extracted from ${movSrcPath}`);
        }
        const frames: Buffer[] = [];
        for (const name of names) {
          frames.push(await readFile(join(workDir, name)));
        }
        await writeFile(tmpOutPath, packLslp(10, frames));
      } finally {
        await rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    });
  }

  async getOrCreateMp4(
    cacheKeyBase: string,
    movSrcPath: string,
    maxRes: LivePhotoResolution = 960
  ): Promise<string> {
    const key = `live:${cacheKeyBase}:${maxRes}:mp4-v1`;
    return this.runWithCache(key, movSrcPath, async (tmpOutPath) => {
      await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          movSrcPath,
          '-an',
          '-t',
          String(MAX_LIVE_PHOTO_DURATION_SEC),
          '-vf',
          `scale='min(${maxRes},iw)':'min(${maxRes},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`,
          '-c:v',
          'libx264',
          '-profile:v',
          'baseline',
          '-level',
          '3.1',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'ultrafast',
          '-crf',
          '24',
          '-movflags',
          '+faststart',
          '-f',
          'mp4',
          '-y',
          tmpOutPath
        ],
        { timeout: 30000 }
      );
    });
  }
}

const PROBE_CHUNK_BYTES = 256 * 1024;

function readMvhdDurationAt(buf: Buffer, payloadStart: number, payloadEnd: number): number | null {
  if (payloadStart + 4 > payloadEnd) return null;
  const version = buf[payloadStart];
  if (version === 0) {
    if (payloadStart + 20 > payloadEnd) return null;
    const timescale = buf.readUInt32BE(payloadStart + 12);
    const duration = buf.readUInt32BE(payloadStart + 16);
    if (timescale === 0 || duration === 0) return null;
    const sec = duration / timescale;
    return Number.isFinite(sec) && sec > 0 ? sec : null;
  }
  if (version === 1) {
    if (payloadStart + 32 > payloadEnd) return null;
    const timescale = buf.readUInt32BE(payloadStart + 20);
    const hi = buf.readUInt32BE(payloadStart + 24);
    const lo = buf.readUInt32BE(payloadStart + 28);
    const duration = hi * 0x100000000 + lo;
    if (timescale === 0 || duration === 0) return null;
    const sec = duration / timescale;
    return Number.isFinite(sec) && sec > 0 ? sec : null;
  }
  return null;
}

function scanBoxesForMvhd(buf: Buffer, start: number, end: number): number | null {
  let offset = start;
  while (offset + 8 <= end) {
    const rawSize = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    let headerLen = 8;
    let boxSize = rawSize;

    if (rawSize === 1) {
      if (offset + 16 > end) break;
      const hi = buf.readUInt32BE(offset + 8);
      const lo = buf.readUInt32BE(offset + 12);
      boxSize = hi * 0x100000000 + lo;
      headerLen = 16;
    } else if (rawSize === 0) {
      boxSize = end - offset;
    }

    if (boxSize < headerLen) break;
    const boxEnd = Math.min(end, offset + boxSize);
    const payloadStart = offset + headerLen;

    if (type === 'mvhd') {
      const dur = readMvhdDurationAt(buf, payloadStart, boxEnd);
      if (dur !== null) return dur;
    } else if (type === 'moov') {
      const nested = scanBoxesForMvhd(buf, payloadStart, boxEnd);
      if (nested !== null) return nested;
    }

    offset = boxEnd;
  }
  return null;
}

export function parseMovMvhdDurationSec(buf: Buffer): number | null {
  if (buf.length < 28) return null;

  // Fast structured walk from start of buffer (covers head-positioned moov)
  const walked = scanBoxesForMvhd(buf, 0, buf.length);
  if (walked !== null) return walked;

  // Fallback signature scan for tail chunks where the moov box may start mid-chunk
  let searchFrom = 4;
  while (searchFrom + 20 <= buf.length) {
    const idx = buf.indexOf('mvhd', searchFrom, 'ascii');
    if (idx < 4) break;
    const boxSize = buf.readUInt32BE(idx - 4);
    const payloadStart = idx + 4;
    const payloadEnd =
      boxSize >= 28 && idx - 4 + boxSize <= buf.length ? idx - 4 + boxSize : buf.length;
    const dur = readMvhdDurationAt(buf, payloadStart, payloadEnd);
    if (dur !== null && dur < 24 * 3600) {
      return dur;
    }
    searchFrom = idx + 4;
  }
  return null;
}

export async function probeMovDurationSec(
  absPath: string,
  options: { allowFfprobe?: boolean } = {}
): Promise<number | null> {
  const allowFfprobe = options.allowFfprobe ?? true;
  let fh;
  try {
    fh = await open(absPath, 'r');
    const st = await fh.stat();
    if (!st.isFile() || st.size < 28) return null;

    const headLen = Math.min(st.size, PROBE_CHUNK_BYTES);
    const headBuf = Buffer.allocUnsafe(headLen);
    await fh.read(headBuf, 0, headLen, 0);
    const headDur = parseMovMvhdDurationSec(headBuf);
    if (headDur !== null) return headDur;

    if (st.size > PROBE_CHUNK_BYTES) {
      const tailLen = Math.min(st.size, PROBE_CHUNK_BYTES);
      const tailBuf = Buffer.allocUnsafe(tailLen);
      await fh.read(tailBuf, 0, tailLen, st.size - tailLen);
      const tailDur = parseMovMvhdDurationSec(tailBuf);
      if (tailDur !== null) return tailDur;
    }
  } catch {
    return null;
  } finally {
    if (fh) {
      await fh.close().catch(() => {});
    }
  }

  if (!allowFfprobe) return null;

  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        absPath
      ],
      { timeout: 5000 }
    );
    const parsed = Number(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}
