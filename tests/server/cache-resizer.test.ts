import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { DiskLruCache } from '../../server/src/cache.js';
import { parseImageMetadata } from '../../server/src/exif.js';
import { CachePrewarmer } from '../../server/src/prewarmer.js';
import { CorruptImageError, ImageResizer } from '../../server/src/resizer.js';
import { SettingsStore } from '../../server/src/settings-store.js';
import { UsbWatcher } from '../../server/src/watcher.js';
import type { CacheProgress } from '../../shared/types.js';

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

  it('runs high-priority live requests ahead of low-priority background preloads', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-prio-'));
    try {
      const cache = new DiskLruCache(join(dir, 'cache'), 50 * 1024 * 1024);
      await cache.init();
      const order: string[] = [];

      const resizer = new ImageResizer({
        cache,
        maxConcurrency: 1,
        runCommand: async (src, tmpOut) => {
          order.push(src);
          await new Promise((r) => setTimeout(r, 30));
          await writeFile(tmpOut, Buffer.alloc(64, 1));
        }
      });

      await Promise.all([
        resizer.getOrCreate('busy', 'busy.jpg', 1920, 1, 'low'),
        resizer.getOrCreate('low1', 'low1.jpg', 1920, 1, 'low'),
        resizer.getOrCreate('high1', 'high1.jpg', 1920, 1, 'high')
      ]);

      expect(order).toEqual(['busy.jpg', 'high1.jpg', 'low1.jpg']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('prewarms uncached photos in the background and reports completion progress', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-prewarm-'));
    try {
      const usbDir = join(dir, 'usb');
      const dataDir = join(dir, 'data');
      const { mkdir } = await import('node:fs/promises');
      await mkdir(usbDir, { recursive: true });
      await mkdir(dataDir, { recursive: true });

      const minimalJpeg = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x03, 0x20, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9])
      ]);
      await writeFile(join(usbDir, 'p1.jpg'), minimalJpeg);
      await writeFile(join(usbDir, 'p2.jpg'), minimalJpeg);

      const settingsStore = new SettingsStore(dataDir);
      await settingsStore.load();
      const watcher = new UsbWatcher(usbDir, { pollIntervalMs: 5000, debounceMs: 50 });
      await watcher.start();
      const cache = new DiskLruCache(join(dataDir, 'cache'), 50 * 1024 * 1024);
      await cache.init();
      const resizer = new ImageResizer({
        cache,
        maxConcurrency: 1,
        runCommand: async (_src, tmpOut) => {
          await writeFile(tmpOut, minimalJpeg);
        }
      });

      const events: CacheProgress[] = [];
      const prewarmer = new CachePrewarmer({
        watcher,
        settingsStore,
        resizer,
        yieldMs: 10,
        progressThrottleMs: 0,
        onProgress: (p) => events.push(p)
      });
      prewarmer.start();

      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && prewarmer.getProgress().cached < 2) {
        await new Promise((r) => setTimeout(r, 20));
      }
      while (Date.now() < deadline && prewarmer.getProgress().warming) {
        await new Promise((r) => setTimeout(r, 20));
      }

      expect(prewarmer.getProgress()).toEqual({ cached: 2, total: 2, warming: false });
      expect(events.some((e) => e.warming)).toBe(true);
      // DEFAULT_SETTINGS now uses fill, so each photo warms only the main photo variant (no blur)
      expect(cache.getStats().count).toBe(2);

      prewarmer.stop();
      watcher.stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('prewarms planned frame cellMaxResolution and blur variant when fitMode is fit-blur', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-prewarm-plan-'));
    try {
      const usbDir = join(dir, 'usb');
      const dataDir = join(dir, 'data');
      const { mkdir } = await import('node:fs/promises');
      await mkdir(usbDir, { recursive: true });
      await mkdir(dataDir, { recursive: true });

      const makeJpg = (w: number, h: number) =>
        Buffer.concat([
          Buffer.from([
            0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08,
            (h >> 8) & 0xff, h & 0xff,
            (w >> 8) & 0xff, w & 0xff,
            0x01, 0x01, 0x11, 0x00, 0xff, 0xd9
          ])
        ]);

      // 2 portraits -> planned as pair (cellMaxResolution: 1280)
      await writeFile(join(usbDir, 'p1.jpg'), makeJpg(1000, 1500));
      await writeFile(join(usbDir, 'p2.jpg'), makeJpg(1000, 1500));
      // 1 panorama -> planned as single (cellMaxResolution: 1920)
      await writeFile(join(usbDir, 'pano.jpg'), makeJpg(3000, 1000));

      const settingsStore = new SettingsStore(dataDir);
      await settingsStore.load();
      await settingsStore.update({
        layoutMode: 'smart-auto',
        fitMode: 'fit-blur',
        maxResolution: 1920,
        sortOrder: 'name-asc'
      });

      const watcher = new UsbWatcher(usbDir, { pollIntervalMs: 5000, debounceMs: 50 });
      await watcher.start();
      const cache = new DiskLruCache(join(dataDir, 'cache'), 50 * 1024 * 1024);
      await cache.init();

      const calls: Array<{ src: string; max: number; variant?: string }> = [];
      const resizer = new ImageResizer({
        cache,
        maxConcurrency: 1,
        runCommand: async (src, tmpOut, maxRes, _orient, variant) => {
          calls.push({ src, max: maxRes, variant });
          await writeFile(tmpOut, makeJpg(100, 100));
        }
      });

      const prewarmer = new CachePrewarmer({
        watcher,
        settingsStore,
        resizer,
        yieldMs: 5,
        progressThrottleMs: 0
      });
      prewarmer.start();

      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && (prewarmer.getProgress().cached < 3 || prewarmer.getProgress().warming)) {
        await new Promise((r) => setTimeout(r, 20));
      }

      expect(prewarmer.getProgress()).toEqual({ cached: 3, total: 3, warming: false });
      expect(calls.some((c) => c.src.endsWith('p1.jpg') && c.max === 1280 && c.variant === 'photo')).toBe(true);
      expect(calls.some((c) => c.src.endsWith('p1.jpg') && c.max === 1280 && c.variant === 'blur')).toBe(true);
      expect(calls.some((c) => c.src.endsWith('pano.jpg') && c.max === 1920 && c.variant === 'photo')).toBe(true);
      expect(calls.some((c) => c.src.endsWith('pano.jpg') && c.max === 1920 && c.variant === 'blur')).toBe(true);

      prewarmer.stop();
      watcher.stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('supports 960px/1280px tile resolutions and <=128px pre-darkened blur-v2 backdrop variant cached separately', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-blur-'));
    try {
      const { mkdir } = await import('node:fs/promises');
      const srcDir = join(dir, 'usb');
      const cacheDir = join(dir, 'cache');
      await mkdir(srcDir, { recursive: true });
      await mkdir(cacheDir, { recursive: true });

      const bigJpg = join(srcDir, 'big.jpg');
      await makeTestJpeg(bigJpg, 2400, 1600, 'white');

      const cache = new DiskLruCache(cacheDir, 50 * 1024 * 1024);
      await cache.init();
      const resizer = new ImageResizer({ cache, maxConcurrency: 1, backend: 'ffmpeg' });

      const p960 = await resizer.getOrCreate('tile', bigJpg, 960, 1, 'high', 'photo');
      expect(await parseImageMetadata(p960)).toMatchObject({ width: 960, height: 640 });

      const p1280 = await resizer.getOrCreate('tile', bigJpg, 1280, 1, 'high', 'photo');
      expect(await parseImageMetadata(p1280)).toMatchObject({ width: 1280, height: 853 });

      const pBlur = await resizer.getOrCreate('tile', bigJpg, 960, 1, 'high', 'blur');
      const blurMeta = await parseImageMetadata(pBlur);
      expect(blurMeta).not.toBeNull();
      expect(Math.max(blurMeta!.width, blurMeta!.height)).toBeLessThanOrEqual(128);
      expect(pBlur).not.toBe(p960);
      expect(resizer.isCached('tile', 960, 1, 'blur')).toBe(true);

      // Verify blur-v2 backdrop is pre-darkened compared to the bright white original
      const meanGray = async (imgPath: string): Promise<number> => {
        const { stdout } = await execFileAsync(
          'ffmpeg',
          ['-hide_banner', '-loglevel', 'error', '-i', imgPath, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
          { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 }
        );
        let sum = 0;
        for (let i = 0; i < stdout.length; i++) sum += stdout[i];
        return sum / stdout.length;
      };
      const origMean = await meanGray(p960);
      const blurMean = await meanGray(pBlur);
      expect(blurMean).toBeLessThan(origMean * 0.65);

      const badJpg = join(srcDir, 'bad.jpg');
      await writeFile(badJpg, Buffer.from('corrupt'));
      await expect(resizer.getOrCreate('bad-b', badJpg, 960, 1, 'high', 'blur')).rejects.toBeInstanceOf(
        CorruptImageError
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('prioritizes active device upcoming frames at exact cellMaxResolution before default 3840px profile', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-prewarm-dev-'));
    try {
      const usbDir = join(dir, 'usb');
      const dataDir = join(dir, 'data');
      const { mkdir } = await import('node:fs/promises');
      await mkdir(usbDir, { recursive: true });
      await mkdir(dataDir, { recursive: true });

      const makeJpg = (w: number, h: number) =>
        Buffer.concat([
          Buffer.from([
            0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08,
            (h >> 8) & 0xff, h & 0xff,
            (w >> 8) & 0xff, w & 0xff,
            0x01, 0x01, 0x11, 0x00, 0xff, 0xd9
          ])
        ]);

      await writeFile(join(usbDir, 'a.jpg'), makeJpg(1000, 1500));
      await writeFile(join(usbDir, 'b.jpg'), makeJpg(1000, 1500));
      await writeFile(join(usbDir, 'c.jpg'), makeJpg(1000, 1500));

      const settingsStore = new SettingsStore(dataDir);
      await settingsStore.load();
      await settingsStore.update({ layoutMode: 'single', maxResolution: 3840, sortOrder: 'name-asc' });

      const watcher = new UsbWatcher(usbDir, { pollIntervalMs: 5000, debounceMs: 50 });
      await watcher.start();
      const snap = watcher.getSnapshot();
      const pA = snap.photos.find((p) => p.filename === 'a.jpg')!;
      const pB = snap.photos.find((p) => p.filename === 'b.jpg')!;
      const pC = snap.photos.find((p) => p.filename === 'c.jpg')!;

      const cache = new DiskLruCache(join(dataDir, 'cache'), 50 * 1024 * 1024);
      await cache.init();

      const calls: Array<{ name: string; max: number }> = [];
      const resizer = new ImageResizer({
        cache,
        maxConcurrency: 1,
        runCommand: async (src, tmpOut, maxRes) => {
          const name = src.split('/').pop() ?? src;
          calls.push({ name, max: maxRes });
          await writeFile(tmpOut, makeJpg(100, 100));
        }
      });

      const prewarmer = new CachePrewarmer({
        watcher,
        settingsStore,
        resizer,
        yieldMs: 2,
        progressThrottleMs: 0
      });

      prewarmer.setDevicePlan(
        'lgtv-1',
        [
          { layout: 'single', photos: [pA], cellMaxResolution: 1920 },
          { layout: 'pair', photos: [pB, pC], cellMaxResolution: 1280 }
        ],
        false
      );
      prewarmer.hintActivePhoto(pA.id);
      prewarmer.start();

      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && (prewarmer.getProgress().cached < 3 || prewarmer.getProgress().warming)) {
        await new Promise((r) => setTimeout(r, 20));
      }

      expect(calls[0]).toEqual({ name: 'a.jpg', max: 1920 });
      expect(calls.some((c) => c.name === 'b.jpg' && c.max === 1280)).toBe(true);
      expect(calls.some((c) => c.name === 'c.jpg' && c.max === 1280)).toBe(true);
      expect(calls.some((c) => c.max === 3840)).toBe(false);

      prewarmer.stop();
      watcher.stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
