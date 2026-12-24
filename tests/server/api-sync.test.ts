import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { get as httpGet } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAppServer } from '../../server/src/app.js';
import { DiskLruCache } from '../../server/src/cache.js';
import { SseHub } from '../../server/src/events.js';
import { getLanIpv4Addresses } from '../../server/src/network.js';
import { ImageResizer } from '../../server/src/resizer.js';
import { SettingsStore } from '../../server/src/settings-store.js';
import { UsbWatcher } from '../../server/src/watcher.js';
import { DEFAULT_SETTINGS } from '../../shared/settings-schema.js';

function createMockSseResponse(): ServerResponse & { chunks: string[]; ended: boolean } {
  const emitter = new EventEmitter();
  const res = Object.assign(emitter, {
    chunks: [] as string[],
    ended: false,
    headers: {} as Record<string, string>,
    statusCode: 0,
    writeHead(code: number, headers: Record<string, string>) {
      this.statusCode = code;
      this.headers = headers;
      return this;
    },
    write(chunk: string) {
      this.chunks.push(chunk);
      return true;
    },
    end() {
      this.ended = true;
      emitter.emit('close');
      return this;
    },
    flushHeaders() {
      // noop
    }
  });
  return res as unknown as ServerResponse & { chunks: string[]; ended: boolean };
}

describe('settings store and sse', () => {
  it('persists normalized settings across store re-instantiation', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lg-settings-'));
    try {
      const store1 = new SettingsStore(dataDir);
      const initial = await store1.load();
      expect(initial).toEqual(DEFAULT_SETTINGS);

      const updated = await store1.update({
        folders: ['Family/2025'],
        slideDurationSec: 20,
        transitionDurationSec: 1.5,
        layoutMode: 'grid4',
        kenBurns: true,
        overlay: { showClock: false }
      });

      expect(updated.folders).toEqual(['Family/2025']);
      expect(updated.overlay).toEqual({
        showClock: false,
        showDate: true,
        showAlbum: true,
        showLocation: true
      });

      const store2 = new SettingsStore(dataDir);
      const reloaded = await store2.load();
      expect(reloaded).toEqual(updated);
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it('broadcasts settings, library, and source status events to connected SSE clients', () => {
    const hub = new SseHub(60000);
    const client1 = createMockSseResponse();
    const client2 = createMockSseResponse();

    hub.addClient(client1);
    hub.addClient(client2);
    expect(hub.getClientCount()).toBe(2);

    hub.broadcast('settings:updated', { slideDurationSec: 15 });
    hub.broadcast('library:updated', { photoCount: 12 });
    hub.broadcast('source:status', { state: 'ready' });

    const out1 = client1.chunks.join('');
    expect(out1).toContain('event: settings:updated');
    expect(out1).toContain('"slideDurationSec":15');
    expect(out1).toContain('event: library:updated');
    expect(out1).toContain('event: source:status');

    client1.emit('close');
    expect(hub.getClientCount()).toBe(1);
    hub.closeAll();
    expect(hub.getClientCount()).toBe(0);
  });
});

function minimalJpeg(width = 800, height = 600): Buffer {
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, Buffer.from([0xff, 0xd9])]);
}

describe('companion HTTP server integration', () => {
  it('serves status, folders, photos, resized images, QR SVG, and syncs settings over SSE in < 2s', async () => {
    const ips = getLanIpv4Addresses();
    expect(ips.length).toBeGreaterThanOrEqual(1);

    const root = await mkdtemp(join(tmpdir(), 'lg-app-'));
    const usbDir = join(root, 'usb');
    const dataDir = join(root, 'data');
    await mkdir(join(usbDir, 'Trip'), { recursive: true });
    await mkdir(dataDir, { recursive: true });
    const sampleBytes = minimalJpeg(1000, 600);
    await writeFile(join(usbDir, 'Trip/photo1.jpg'), sampleBytes);

    const settingsStore = new SettingsStore(dataDir);
    await settingsStore.load();
    const watcher = new UsbWatcher(usbDir, { pollIntervalMs: 5000, debounceMs: 50 });
    await watcher.start();
    const cache = new DiskLruCache(join(dataDir, 'cache'), 10 * 1024 * 1024);
    await cache.init();
    const calls: Array<{ max: number; variant?: string }> = [];
    const resizer = new ImageResizer({
      cache,
      maxConcurrency: 1,
      runCommand: async (_src, tmpOut, maxRes, _orient, variant) => {
        calls.push({ max: maxRes, variant });
        await writeFile(tmpOut, sampleBytes);
      }
    });
    const sseHub = new SseHub(30000);
    const server = createAppServer({
      watcher,
      settingsStore,
      resizer,
      sseHub,
      tvDistDir: join(root, 'tv-dist'),
      mobileDistDir: join(process.cwd(), 'mobile-ui/public')
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const statusRes = await fetch(`${baseUrl}/api/status`);
      expect(statusRes.status).toBe(200);
      const status = (await statusRes.json()) as { state: string; photoCount: number };
      expect(status.state).toBe('ready');
      expect(status.photoCount).toBe(1);

      const foldersRes = await fetch(`${baseUrl}/api/folders`);
      const foldersData = (await foldersRes.json()) as { folders: Array<{ path: string }> };
      expect(foldersData.folders.map((f) => f.path)).toEqual(['Trip']);

      const photosRes = await fetch(`${baseUrl}/api/photos`);
      const photosData = (await photosRes.json()) as { photos: Array<{ id: string; album: string }> };
      expect(photosData.photos).toHaveLength(1);
      expect(photosData.photos[0].album).toBe('Trip');

      const imgRes = await fetch(`${baseUrl}/api/image/${photosData.photos[0].id}?max=1920`);
      expect(imgRes.status).toBe(200);
      expect(imgRes.headers.get('content-type')).toContain('image/jpeg');

      const tileRes = await fetch(`${baseUrl}/api/image/${photosData.photos[0].id}?max=960`);
      expect(tileRes.status).toBe(200);
      const blurRes = await fetch(`${baseUrl}/api/image/${photosData.photos[0].id}?variant=blur`);
      expect(blurRes.status).toBe(200);
      expect(calls).toContainEqual({ max: 960, variant: 'photo' });
      expect(calls.some((c) => c.variant === 'blur')).toBe(true);

      const qrRes = await fetch(`${baseUrl}/api/qr.svg`);
      expect(qrRes.status).toBe(200);
      expect(qrRes.headers.get('content-type')).toContain('image/svg+xml');
      expect(qrRes.headers.get('x-config-url')).toMatch(/\/config$/);
      const svgText = await qrRes.text();
      expect(svgText).toContain('<svg');

      // Open real SSE stream and verify PUT /api/settings arrives within 2s
      const ssePromise = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('SSE timeout')), 2000);
        const req = httpGet(`${baseUrl}/api/events`, (res) => {
          let buf = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            buf += chunk;
            if (buf.includes('event: settings:updated') && buf.includes('"transitionType":"slide"')) {
              clearTimeout(timer);
              req.destroy();
              resolve(buf);
            }
          });
        });
        req.on('error', () => {});
      });

      await new Promise((r) => setTimeout(r, 50));
      const putRes = await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transitionType: 'slide', slideDurationSec: 7 })
      });
      expect(putRes.status).toBe(200);
      const saved = (await putRes.json()) as { transitionType: string; slideDurationSec: number };
      expect(saved.transitionType).toBe('slide');

      const sseBody = await ssePromise;
      expect(sseBody).toContain('"slideDurationSec":7');

      const getSettingsRes = await fetch(`${baseUrl}/api/settings`);
      const fetched = (await getSettingsRes.json()) as { transitionType: string };
      expect(fetched.transitionType).toBe('slide');

      const mobileRes = await fetch(`${baseUrl}/config`);
      expect(mobileRes.status).toBe(200);
      expect(mobileRes.headers.get('content-type')).toContain('text/html');
      const mobileHtml = await mobileRes.text();
      expect(mobileHtml).toContain('LG Slideshow');
      expect(mobileHtml).toContain('/config/app.js');
      expect(mobileHtml).toContain('id="performanceMode"');
      expect(mobileHtml).toContain('id="slideDurationMode"');
      expect(mobileHtml).toContain('id="slideDurationMinSec"');
      expect(mobileHtml).toContain('id="slideDurationMaxSec"');
      expect(mobileHtml).toContain('id="showLocation"');

      // PUT /api/settings persists random duration range and showLocation
      const durPut = await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slideDurationMode: 'random',
          slideDurationMinSec: 25,
          slideDurationMaxSec: 10,
          overlay: { showLocation: false }
        })
      });
      expect(durPut.status).toBe(200);
      const durSaved = (await durPut.json()) as {
        slideDurationMode: string;
        slideDurationMinSec: number;
        slideDurationMaxSec: number;
        overlay: { showLocation: boolean };
      };
      expect(durSaved.slideDurationMode).toBe('random');
      expect(durSaved.slideDurationMinSec).toBe(10);
      expect(durSaved.slideDurationMaxSec).toBe(25);
      expect(durSaved.overlay.showLocation).toBe(false);

      // PUT /api/settings persists and broadcasts performanceMode over SSE
      const perfSsePromise = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('SSE performanceMode timeout')), 2000);
        const req = httpGet(`${baseUrl}/api/events`, (res) => {
          let buf = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            buf += chunk;
            if (buf.includes('"performanceMode":"ultra-smooth"')) {
              clearTimeout(timer);
              req.destroy();
              resolve(buf);
            }
          });
        });
        req.on('error', () => {});
      });
      await new Promise((r) => setTimeout(r, 40));
      const perfPut = await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ performanceMode: 'ultra-smooth' })
      });
      expect(perfPut.status).toBe(200);
      expect(((await perfPut.json()) as { performanceMode: string }).performanceMode).toBe('ultra-smooth');
      expect(await perfSsePromise).toContain('"performanceMode":"ultra-smooth"');

      // Add 3 more photos to verify GET /api/slides planning, memoization, and reshuffle
      await writeFile(join(usbDir, 'Trip/photo2.jpg'), minimalJpeg(1600, 900));
      await writeFile(join(usbDir, 'Trip/photo3.jpg'), minimalJpeg(1600, 900));
      await writeFile(join(usbDir, 'Trip/photo4.jpg'), minimalJpeg(1600, 900));
      await watcher.rescan();

      const slidesRes1 = await fetch(`${baseUrl}/api/slides`);
      expect(slidesRes1.status).toBe(200);
      const slides1 = (await slidesRes1.json()) as {
        frames: Array<{ layout: string; photos: Array<{ id: string }>; cellMaxResolution: number }>;
        totalPhotos: number;
        revision: string;
        status: { state: string };
      };
      expect(slides1.totalPhotos).toBe(4);
      expect(slides1.status.state).toBe('ready');
      expect(slides1.revision.length).toBeGreaterThan(0);
      expect(slides1.frames.length).toBeGreaterThan(0);
      expect(slides1.frames[0].cellMaxResolution).toBeDefined();

      // Memoized call returns identical revision
      const slidesRes1Again = await fetch(`${baseUrl}/api/slides`);
      const slides1Again = (await slidesRes1Again.json()) as typeof slides1;
      expect(slides1Again.revision).toBe(slides1.revision);

      // Changing layoutMode recalculates slides & revision
      await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layoutMode: 'grid4', sortOrder: 'name-asc' })
      });
      const slidesRes2 = await fetch(`${baseUrl}/api/slides`);
      const slides2 = (await slidesRes2.json()) as typeof slides1;
      expect(slides2.revision).not.toBe(slides1.revision);
      expect(slides2.frames).toHaveLength(1);
      expect(slides2.frames[0].layout).toBe('grid4');
      expect(slides2.frames[0].cellMaxResolution).toBe(960);

      // ?reshuffle=1 returns a fresh revision when random order is active
      await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layoutMode: 'smart-auto', sortOrder: 'random' })
      });
      const rand1 = (await (await fetch(`${baseUrl}/api/slides`)).json()) as typeof slides1;
      const rand2 = (await (await fetch(`${baseUrl}/api/slides?reshuffle=1`)).json()) as typeof slides1;
      expect(rand2.revision).not.toBe(rand1.revision);
      expect(rand2.totalPhotos).toBe(4);
    } finally {
      sseHub.closeAll();
      watcher.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(root, { recursive: true, force: true });
    }
  });
});
