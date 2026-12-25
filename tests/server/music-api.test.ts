import { execFile } from 'node:child_process';
import { get as httpGet } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createAppServer } from '../../server/src/app.js';
import { DiskLruCache } from '../../server/src/cache.js';
import { SseHub } from '../../server/src/events.js';
import { LivePhotoProcessor, parseLslp } from '../../server/src/live-photo.js';
import { ImageResizer } from '../../server/src/resizer.js';
import { SettingsStore } from '../../server/src/settings-store.js';
import { UsbWatcher } from '../../server/src/watcher.js';

const execFileAsync = promisify(execFile);

function minimalJpeg(width = 800, height = 600): Buffer {
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, Buffer.from([0xff, 0xd9])]);
}

describe('music and live-photo HTTP APIs', () => {
  it('serves /api/music, Range 206 streams, POST /api/music/command SSE, and /api/live/:id', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-music-api-'));
    const usbDir = join(root, 'usb');
    const dataDir = join(root, 'data');
    await mkdir(join(usbDir, 'photo/Tet'), { recursive: true });
    await mkdir(join(usbDir, 'music'), { recursive: true });
    await mkdir(dataDir, { recursive: true });

    const photoBytes = minimalJpeg(800, 600);
    await writeFile(join(usbDir, 'photo/Tet/IMG_01.JPG'), photoBytes);
    await writeFile(join(usbDir, 'photo/Tet/IMG_02.JPG'), photoBytes);

    await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=red:s=320x240:d=0.5:r=10',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-y',
        join(usbDir, 'photo/Tet/IMG_01.MOV')
      ],
      { timeout: 15000 }
    );

    const mp3Data = Buffer.from('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ');
    await writeFile(join(usbDir, 'music/ambient.mp3'), mp3Data);

    const settingsStore = new SettingsStore(dataDir);
    await settingsStore.load();
    const watcher = new UsbWatcher(usbDir, { pollIntervalMs: 5000, debounceMs: 50 });
    await watcher.start();
    const cache = new DiskLruCache(join(dataDir, 'cache'), 20 * 1024 * 1024);
    await cache.init();
    const resizer = new ImageResizer({
      cache,
      runCommand: async (_s, tmpOut) => {
        await writeFile(tmpOut, photoBytes);
      }
    });
    const livePhotoProcessor = new LivePhotoProcessor({ cache, maxConcurrency: 1 });
    const sseHub = new SseHub(30000);
    const server = createAppServer({
      watcher,
      settingsStore,
      resizer,
      livePhotoProcessor,
      sseHub,
      tvDistDir: join(root, 'tv-dist'),
      mobileDistDir: join(process.cwd(), 'mobile-ui/public')
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Photo served cleanly from photo/ root
      const photosRes = await fetch(`${baseUrl}/api/photos`);
      const photosJson = (await photosRes.json()) as {
        photos: Array<{ id: string; filename: string; album: string; livePhoto?: { durationSec: number } }>;
      };
      const liveItem = photosJson.photos.find((p) => p.filename === 'IMG_01.JPG')!;
      const stillItem = photosJson.photos.find((p) => p.filename === 'IMG_02.JPG')!;
      expect(liveItem.album).toBe('Tet');
      expect(liveItem.livePhoto).toBeDefined();
      const imgRes = await fetch(`${baseUrl}/api/image/${liveItem.id}?max=960`);
      expect(imgRes.status).toBe(200);

      // /api/live/:id serves LSLP and MP4, 404 for non-live photo
      const liveLslpRes = await fetch(`${baseUrl}/api/live/${liveItem.id}?format=lslp&max=720`);
      expect(liveLslpRes.status).toBe(200);
      expect(liveLslpRes.headers.get('content-type')).toContain('application/octet-stream');
      const lslpBuf = Buffer.from(await liveLslpRes.arrayBuffer());
      expect(parseLslp(lslpBuf)?.frames.length).toBeGreaterThanOrEqual(2);

      const liveMp4Res = await fetch(`${baseUrl}/api/live/${liveItem.id}?format=mp4&max=720`);
      expect(liveMp4Res.status).toBe(200);
      expect(liveMp4Res.headers.get('content-type')).toContain('video/mp4');

      expect((await fetch(`${baseUrl}/api/live/${stillItem.id}`)).status).toBe(404);

      // /api/music list and stream with Range 206
      const musicListRes = await fetch(`${baseUrl}/api/music`);
      expect(musicListRes.status).toBe(200);
      const musicJson = (await musicListRes.json()) as {
        tracks: Array<{ id: string; title: string }>;
        totalTracks: number;
        musicRootMode: string;
      };
      expect(musicJson.totalTracks).toBe(1);
      expect(musicJson.musicRootMode).toBe('music-dir');
      expect(musicJson.tracks[0].title).toBe('ambient');

      const trackId = musicJson.tracks[0].id;
      const fullRes = await fetch(`${baseUrl}/api/music/${trackId}`);
      expect(fullRes.status).toBe(200);
      expect(fullRes.headers.get('content-type')).toContain('audio/mpeg');
      expect(fullRes.headers.get('accept-ranges')).toBe('bytes');
      expect(Buffer.from(await fullRes.arrayBuffer()).equals(mp3Data)).toBe(true);

      const rangeRes = await fetch(`${baseUrl}/api/music/${trackId}`, {
        headers: { Range: 'bytes=0-15' }
      });
      expect(rangeRes.status).toBe(206);
      expect(rangeRes.headers.get('content-range')).toBe(`bytes 0-15/${mp3Data.length}`);
      expect(Buffer.from(await rangeRes.arrayBuffer()).equals(mp3Data.subarray(0, 16))).toBe(true);

      expect((await fetch(`${baseUrl}/api/music/missing-id`)).status).toBe(404);

      // POST /api/music/command validates and broadcasts SSE music:command
      const badCmd = await fetch(`${baseUrl}/api/music/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete' })
      });
      expect(badCmd.status).toBe(400);

      const cmdSse = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('music:command SSE timeout')), 2000);
        const req = httpGet(`${baseUrl}/api/events`, (res) => {
          let buf = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            buf += chunk;
            if (buf.includes('event: music:command') && buf.includes('"action":"next"')) {
              clearTimeout(timer);
              req.destroy();
              resolve(buf);
            }
          });
        });
        req.on('error', () => {});
      });

      await new Promise((r) => setTimeout(r, 40));
      const okCmd = await fetch(`${baseUrl}/api/music/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'next' })
      });
      expect(okCmd.status).toBe(200);
      expect(await cmdSse).toContain('"action":"next"');
    } finally {
      sseHub.closeAll();
      watcher.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(root, { recursive: true, force: true });
    }
  });
});
