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
import { LocationResolver } from '../../server/src/geocoder.js';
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

  it('migrates legacy fit-blur settings to fill exactly once and preserves later fit-blur choices', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lg-settings-mig-'));
    try {
      await writeFile(
        join(dataDir, 'settings.json'),
        JSON.stringify({
          folders: ['Trip'],
          slideDurationSec: 18,
          fitMode: 'fit-blur'
        }),
        'utf8'
      );

      const store1 = new SettingsStore(dataDir);
      const migrated = await store1.load();
      expect(migrated.fitMode).toBe('fill');
      expect(migrated.showProgressBar).toBe(true);
      expect(migrated.folders).toEqual(['Trip']);
      expect(migrated.slideDurationSec).toBe(18);

      // User explicitly switches back to fit-blur after migration
      await store1.update({ fitMode: 'fit-blur' });

      const store2 = new SettingsStore(dataDir);
      const reloaded = await store2.load();
      expect(reloaded.fitMode).toBe('fit-blur');
      expect(reloaded.folders).toEqual(['Trip']);
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it('loads legacy settings without random-effects fields cleanly', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lg-settings-legacy-fx-'));
    try {
      await writeFile(
        join(dataDir, 'settings.json'),
        JSON.stringify({
          schemaVersion: 2,
          kenBurns: true,
          transitionDurationSec: 1.4
        }),
        'utf8'
      );
      const store = new SettingsStore(dataDir);
      const loaded = await store.load();
      expect(loaded.kenBurns).toBe(true);
      expect(loaded.kenBurnsMode).toBe('random');
      expect(loaded.transitionDurationMode).toBe('fixed');
      expect(loaded.transitionDurationSec).toBe(1.4);
      expect(loaded.frameUpdateMode).toBe('whole-frame');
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
    const locationResolver = new LocationResolver({ dataDir, enableOnline: false });
    await locationResolver.load();
    const server = createAppServer({
      watcher,
      settingsStore,
      resizer,
      sseHub,
      locationResolver,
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
      expect(mobileHtml).toContain('data-display-preset="custom"');
      expect(mobileHtml).toContain('id="detailed-settings-group"');
      expect(mobileHtml).toContain('id="deviceSelect"');
      expect(mobileHtml).toContain('value="random-gentle"');
      expect(mobileHtml).toContain('id="frameUpdateMode"');
      expect(mobileHtml).toContain('id="transitionDurationMode"');
      expect(mobileHtml).toContain('id="kenBurnsMode"');
      expect(mobileHtml).toContain('id="ultra-smooth-note"');
      expect(mobileHtml).toContain('id="smartAutoBalance"');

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

      // Write a JPEG with Da Lat EXIF GPS and verify /api/photos + /api/slides return location
      const gpsJpeg = (() => {
        const tiff = Buffer.alloc(126);
        tiff.write('II', 0, 'ascii');
        tiff.writeUInt16LE(42, 2);
        tiff.writeUInt32LE(8, 4);
        tiff.writeUInt16LE(1, 8);
        tiff.writeUInt16LE(0x8825, 10);
        tiff.writeUInt16LE(4, 12);
        tiff.writeUInt32LE(1, 14);
        tiff.writeUInt32LE(26, 18);
        tiff.writeUInt32LE(22, 22);
        tiff.writeUInt16LE(4, 26);
        // 0x0001 N, 0x0002 lat, 0x0003 E, 0x0004 lon
        tiff.writeUInt16LE(0x0001, 28);
        tiff.writeUInt16LE(2, 30);
        tiff.writeUInt32LE(2, 32);
        tiff.write('N\0', 36, 'ascii');
        tiff.writeUInt16LE(0x0002, 40);
        tiff.writeUInt16LE(5, 42);
        tiff.writeUInt32LE(3, 44);
        tiff.writeUInt32LE(78, 48);
        tiff.writeUInt16LE(0x0003, 52);
        tiff.writeUInt16LE(2, 54);
        tiff.writeUInt32LE(2, 56);
        tiff.write('E\0', 60, 'ascii');
        tiff.writeUInt16LE(0x0004, 64);
        tiff.writeUInt16LE(5, 66);
        tiff.writeUInt32LE(3, 68);
        tiff.writeUInt32LE(102, 72);
        // Da Lat 11°56'25.44"N, 108°27'29.88"E
        tiff.writeUInt32LE(11, 78); tiff.writeUInt32LE(1, 82);
        tiff.writeUInt32LE(56, 86); tiff.writeUInt32LE(1, 90);
        tiff.writeUInt32LE(2544, 94); tiff.writeUInt32LE(100, 98);
        tiff.writeUInt32LE(108, 102); tiff.writeUInt32LE(1, 106);
        tiff.writeUInt32LE(27, 110); tiff.writeUInt32LE(1, 114);
        tiff.writeUInt32LE(2988, 118); tiff.writeUInt32LE(100, 122);
        const payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
        const app1 = Buffer.alloc(4 + payload.length);
        app1[0] = 0xff; app1[1] = 0xe1; app1.writeUInt16BE(payload.length + 2, 2);
        payload.copy(app1, 4);
        const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0x00, 0x06, 0x00, 0x01, 0x01, 0x11, 0x00]);
        return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof0, Buffer.from([0xff, 0xd9])]);
      })();
      await writeFile(join(usbDir, 'Trip/dalat.jpg'), gpsJpeg);
      await watcher.rescan();

      const gpsPhotosRes = (await (await fetch(`${baseUrl}/api/photos`)).json()) as {
        photos: Array<{ filename: string; location?: string }>;
      };
      const dalatPhoto = gpsPhotosRes.photos.find((p) => p.filename === 'dalat.jpg');
      expect(dalatPhoto?.location).toContain('Đà Lạt');

      const gpsSlidesRes = (await (await fetch(`${baseUrl}/api/slides`)).json()) as {
        frames: Array<{ photos: Array<{ filename: string; location?: string }> }>;
      };
      const allSlidePhotos = gpsSlidesRes.frames.flatMap((f) => f.photos);
      expect(allSlidePhotos.find((p) => p.filename === 'dalat.jpg')?.location).toContain('Đà Lạt');

      // PUT /api/settings persists livePhotoEnabled, new transitionType, and music settings
      const mediaPut = await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          livePhotoEnabled: false,
          transitionType: 'cube-3d',
          music: { enabled: false, volume: 65, order: 'name-asc' }
        })
      });
      expect(mediaPut.status).toBe(200);
      const mediaSaved = (await mediaPut.json()) as {
        livePhotoEnabled: boolean;
        transitionType: string;
        music: { enabled: boolean; volume: number; order: string };
      };
      expect(mediaSaved.livePhotoEnabled).toBe(false);
      expect(mediaSaved.transitionType).toBe('cube-3d');
      expect(mediaSaved.music).toEqual({ enabled: false, volume: 65, order: 'name-asc' });

      // Per-device hybrid settings: two independent devices + pass-through unknown field + scoped slides & QR
      const putA = await fetch(`${baseUrl}/api/settings?deviceId=tv-living&deviceName=LG%20TV`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layoutMode: 'single', futureFlag: 'keep-me' })
      });
      expect(putA.status).toBe(200);
      const savedA = (await putA.json()) as { deviceId?: string; layoutMode: string; futureFlag?: string; updatedAt?: number };
      expect(savedA.deviceId).toBe('tv-living');
      expect(savedA.layoutMode).toBe('single');
      expect(savedA.futureFlag).toBe('keep-me');
      expect(typeof savedA.updatedAt).toBe('number');

      const putB = await fetch(`${baseUrl}/api/settings?deviceId=mac-sim&deviceName=macOS%20Sim`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layoutMode: 'grid4', sortOrder: 'name-asc' })
      });
      expect(putB.status).toBe(200);

      const getA = (await (await fetch(`${baseUrl}/api/settings?deviceId=tv-living`)).json()) as typeof savedA;
      const getB = (await (await fetch(`${baseUrl}/api/settings?deviceId=mac-sim`)).json()) as typeof savedA;
      expect(getA.layoutMode).toBe('single');
      expect(getA.futureFlag).toBe('keep-me');
      expect(getB.layoutMode).toBe('grid4');

      // Independent /api/slides plans per device
      const slidesA = (await (await fetch(`${baseUrl}/api/slides?deviceId=tv-living`)).json()) as typeof slides1;
      const slidesB = (await (await fetch(`${baseUrl}/api/slides?deviceId=mac-sim`)).json()) as typeof slides1;
      expect(slidesA.frames.every((f) => f.layout === 'single')).toBe(true);
      expect(slidesB.frames.some((f) => f.layout === 'grid4')).toBe(true);

      // /api/devices lists both named devices
      const devList = (await (await fetch(`${baseUrl}/api/devices`)).json()) as {
        devices: Array<{ deviceId: string; deviceName: string }>;
      };
      expect(devList.devices.some((d) => d.deviceId === 'tv-living')).toBe(true);
      expect(devList.devices.some((d) => d.deviceId === 'mac-sim')).toBe(true);

      // Per-device QR points straight to /config?device=<id>
      const qrDev = await fetch(`${baseUrl}/api/qr.svg?deviceId=tv-living`);
      expect(qrDev.status).toBe(200);
      expect(qrDev.headers.get('x-config-url')).toContain('/config?device=tv-living');

      // Per-device persistence & SSE broadcast for random-effects-options fields
      const fxSsePromise = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('SSE random effects timeout')), 2000);
        const req = httpGet(`${baseUrl}/api/events`, (res) => {
          let buf = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            buf += chunk;
            if (
              buf.includes('"transitionType":"random-gentle"') &&
              buf.includes('"kenBurnsMode":"pan-horizontal"') &&
              buf.includes('"transitionDurationMode":"random"') &&
              buf.includes('"frameUpdateMode":"single-cell"')
            ) {
              clearTimeout(timer);
              req.destroy();
              resolve(buf);
            }
          });
        });
        req.on('error', () => {});
      });
      await new Promise((r) => setTimeout(r, 40));
      const fxPut = await fetch(`${baseUrl}/api/settings?deviceId=tv-living`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transitionType: 'random-gentle',
          kenBurnsMode: 'pan-horizontal',
          transitionDurationMode: 'random',
          frameUpdateMode: 'single-cell'
        })
      });
      expect(fxPut.status).toBe(200);
      const fxSaved = (await fxPut.json()) as {
        transitionType: string;
        kenBurns: boolean;
        kenBurnsMode: string;
        transitionDurationMode: string;
        frameUpdateMode: string;
      };
      expect(fxSaved.transitionType).toBe('random-gentle');
      expect(fxSaved.kenBurnsMode).toBe('pan-horizontal');
      expect(fxSaved.kenBurns).toBe(true);
      expect(fxSaved.transitionDurationMode).toBe('random');
      expect(fxSaved.frameUpdateMode).toBe('single-cell');
      await fxSsePromise;

      // Turning kenBurnsMode off syncs kenBurns=false and does NOT leave stale extras
      await fetch(`${baseUrl}/api/settings?deviceId=tv-living`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kenBurns: false })
      });
      const fxAfterLegacyToggle = (await (
        await fetch(`${baseUrl}/api/settings?deviceId=tv-living`)
      ).json()) as typeof fxSaved;
      expect(fxAfterLegacyToggle.kenBurns).toBe(false);
      expect(fxAfterLegacyToggle.kenBurnsMode).toBe('off');

      // POST /api/settings/reset resets ONLY target device to DEFAULT_SETTINGS, clears extras, keeps deviceName, broadcasts SSE
      const resetSsePromise = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('SSE reset timeout')), 2000);
        const req = httpGet(`${baseUrl}/api/events`, (res) => {
          let buf = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            buf += chunk;
            if (
              buf.includes('event: settings:updated') &&
              buf.includes('"deviceId":"tv-living"') &&
              buf.includes('"layoutMode":"smart-auto"')
            ) {
              clearTimeout(timer);
              req.destroy();
              resolve(buf);
            }
          });
        });
        req.on('error', () => {});
      });
      await new Promise((r) => setTimeout(r, 40));
      const beforeResetA = (await (
        await fetch(`${baseUrl}/api/settings?deviceId=tv-living`)
      ).json()) as { deviceName?: string; updatedAt?: number };
      const resetRes = await fetch(`${baseUrl}/api/settings/reset?deviceId=tv-living`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      expect(resetRes.status).toBe(200);
      const resetPayload = (await resetRes.json()) as {
        deviceId: string;
        deviceName: string;
        layoutMode: string;
        sortOrder: string;
        updatedAt: number;
        futureFlag?: string;
        music: { enabled: boolean; volume: number };
      };
      expect(resetPayload.deviceId).toBe('tv-living');
      expect(resetPayload.deviceName).toBe(beforeResetA.deviceName);
      expect(resetPayload.deviceName).toBe('LG TV');
      expect(resetPayload.layoutMode).toBe('smart-auto');
      expect(resetPayload.sortOrder).toBe('random');
      expect(resetPayload.music.enabled).toBe(true);
      expect(resetPayload.music.volume).toBe(40);
      expect(resetPayload.futureFlag).toBeUndefined();
      expect(resetPayload.updatedAt).toBeGreaterThan(beforeResetA.updatedAt ?? 0);
      await resetSsePromise;

      // Second device tv-b (mac-sim) remains completely untouched
      const afterResetB = (await (
        await fetch(`${baseUrl}/api/settings?deviceId=mac-sim`)
      ).json()) as { layoutMode: string; sortOrder: string };
      expect(afterResetB.layoutMode).toBe('grid4');
      expect(afterResetB.sortOrder).toBe('name-asc');
    } finally {
      locationResolver.stop();
      sseHub.closeAll();
      watcher.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(root, { recursive: true, force: true });
    }
  });
});
