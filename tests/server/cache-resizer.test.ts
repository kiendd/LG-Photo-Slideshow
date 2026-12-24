import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { DiskLruCache } from '../../server/src/cache.js';
import { parseImageMetadata } from '../../server/src/exif.js';
import { CorruptImageError, ImageResizer } from '../../server/src/resizer.js';

const execFileAsync = promisify(execFile);

async function makeTestJpeg(filePath: string, width: number, height: number, color = 'blue'): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=${width}x${height}:d=1`,
    '-frames:v',
    '1',
    '-q:v',
    '5',
    '-y',
    filePath
  ]);
}

describe('DiskLruCache and ImageResizer', () => {
  it('resizes large images to maxResolution, rotates EXIF orientation 6, caches hits, and handles corrupt files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-resizer-'));
    try {
      const srcDir = join(dir, 'usb');
      const cacheDir = join(dir, 'cache');
      const { mkdir } = await import('node:fs/promises');
      await mkdir(srcDir, { recursive: true });
      await mkdir(cacheDir, { recursive: true });

      const bigJpg = join(srcDir, 'big.jpg');
      await makeTestJpeg(bigJpg, 2400, 1600, 'navy');

      const cache = new DiskLruCache(cacheDir, 50 * 1024 * 1024);
      await cache.init();
      const warn = vi.fn();

      const resizer = new ImageResizer({
        cache,
        maxConcurrency: 1,
        backend: 'ffmpeg',
        onWarn: warn
      });

      // Resize landscape 2400x1600 -> 1920x1280
      const outPath1 = await resizer.getOrCreate('big', bigJpg, 1920, 1);
      const meta1 = await parseImageMetadata(outPath1);
      expect(meta1).toMatchObject({ width: 1920, height: 1280, orientation: 'landscape' });

      // Cache hit returns immediately without re-running ffmpeg
      const spy = vi.spyOn(resizer as unknown as { runBackend: (...args: unknown[]) => Promise<void> }, 'runBackend');
      const outPath2 = await resizer.getOrCreate('big', bigJpg, 1920, 1);
      expect(outPath2).toBe(outPath1);
      expect(spy).not.toHaveBeenCalled();

      // EXIF orientation 6 rotates 2400x1600 -> portrait 1280x1920
      const rotatedPath = await resizer.getOrCreate('big-rot6', bigJpg, 1920, 6);
      const metaRot = await parseImageMetadata(rotatedPath);
      expect(metaRot).toMatchObject({ width: 1280, height: 1920, orientation: 'portrait' });

      // Corrupt image throws CorruptImageError and logs warning
      const badJpg = join(srcDir, 'bad.jpg');
      await writeFile(badJpg, Buffer.from('not-a-valid-jpeg'));
      await expect(resizer.getOrCreate('bad', badJpg, 1920, 1)).rejects.toBeInstanceOf(CorruptImageError);
      expect(warn).toHaveBeenCalled();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('enforces maxConcurrency=1 across parallel resize requests', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-conc-'));
    try {
      const cache = new DiskLruCache(join(dir, 'cache'), 50 * 1024 * 1024);
      await cache.init();

      let active = 0;
      let peak = 0;
      const resizer = new ImageResizer({
        cache,
        maxConcurrency: 1,
        backend: 'ffmpeg',
        runCommand: async (_src, tmpOut) => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 40));
          await writeFile(tmpOut, Buffer.alloc(128, 1));
          active -= 1;
        }
      });

      await Promise.all([
        resizer.getOrCreate('a', 'a.jpg', 1920, 1),
        resizer.getOrCreate('b', 'b.jpg', 1920, 1),
        resizer.getOrCreate('c', 'c.jpg', 1920, 1)
      ]);
      expect(peak).toBe(1);
      expect(cache.getStats().count).toBe(3);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('evicts oldest entries when disk LRU cache exceeds maxBytes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-lru-'));
    try {
      const cacheDir = join(dir, 'cache');
      const tmpDir = join(dir, 'tmp');
      const { mkdir } = await import('node:fs/promises');
      await mkdir(cacheDir, { recursive: true });
      await mkdir(tmpDir, { recursive: true });

      const cache = new DiskLruCache(cacheDir, 250);
      await cache.init();

      const t1 = join(tmpDir, '1.jpg');
      const t2 = join(tmpDir, '2.jpg');
      const t3 = join(tmpDir, '3.jpg');
      await writeFile(t1, Buffer.alloc(100, 1));
      await writeFile(t2, Buffer.alloc(100, 2));
      await writeFile(t3, Buffer.alloc(100, 3));

      await cache.put('k1', t1);
      await cache.put('k2', t2);
      // Touch k1 so k2 becomes least recently used
      expect(await cache.get('k1')).not.toBeNull();
      await cache.put('k3', t3);

      expect(await cache.get('k2')).toBeNull();
      expect(await cache.get('k1')).not.toBeNull();
      expect(await cache.get('k3')).not.toBeNull();
      expect(cache.getStats().totalBytes).toBe(200);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
