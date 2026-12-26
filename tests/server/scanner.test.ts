import { describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanUsbDirectory } from '../../server/src/scanner.js';

function minimalJpeg(width = 800, height = 600): Buffer {
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, Buffer.from([0xff, 0xd9])]);
}

function minimalPng(width = 600, height = 900): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'ascii');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = 2;
  return Buffer.concat([sig, ihdr]);
}

function minimalWebp(width = 1000, height = 500): Buffer {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

describe('read-only USB photo scanner', () => {
  it('scans supported images recursively, skips unsupported/corrupt files, and never writes to source', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-scan-'));
    try {
      await mkdir(join(root, 'Trip/Day1'), { recursive: true });
      await mkdir(join(root, '@eaDir'), { recursive: true });
      await writeFile(join(root, 'root.jpg'), minimalJpeg(1200, 800));
      await writeFile(join(root, 'video.mp4'), Buffer.from('not-a-photo'));
      await writeFile(join(root, 'notes.txt'), 'hello');
      await writeFile(join(root, 'broken.jpg'), Buffer.from('corrupt-bytes'));
      await writeFile(join(root, '.hidden.jpg'), minimalJpeg(400, 400));
      await writeFile(join(root, '@eaDir/thumb.jpg'), minimalJpeg(100, 100));
      await writeFile(join(root, 'Trip/family.JPEG'), minimalJpeg(800, 1200));
      await writeFile(join(root, 'Trip/Day1/beach.png'), minimalPng(600, 900));
      await writeFile(join(root, 'Trip/Day1/sunset.webp'), minimalWebp(1000, 500));

      const beforeEntries = await readdir(root);
      const warn = vi.fn();
      const result = await scanUsbDirectory(root, { includeSubfolders: true, onWarn: warn });
      const afterEntries = await readdir(root);

      expect(afterEntries).toEqual(beforeEntries);
      expect(result.photos.map((p) => p.relPath).sort()).toEqual([
        'Trip/Day1/beach.png',
        'Trip/Day1/sunset.webp',
        'Trip/family.JPEG',
        'root.jpg'
      ]);
      expect(result.skippedCount).toBe(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('broken.jpg');

      const tripFolder = result.folders.find((f) => f.path === 'Trip');
      expect(tripFolder?.photoCount).toBe(1);
      expect(tripFolder?.totalPhotoCount).toBe(3);

      const beach = result.photos.find((p) => p.relPath === 'Trip/Day1/beach.png');
      expect(beach?.orientation).toBe('portrait');
      expect(beach?.album).toBe('Day1');
      expect(beach?.id).toMatch(/^[a-f0-9]{16}$/);

      const rootPhoto = result.photos.find((p) => p.relPath === 'root.jpg');
      expect(rootPhoto?.album).toBe('');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('respects includeSubfolders=false and selectedFolders filter', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-scan-filter-'));
    try {
      await mkdir(join(root, 'AlbumA/Nested'), { recursive: true });
      await mkdir(join(root, 'AlbumB'), { recursive: true });
      await writeFile(join(root, 'top.jpg'), minimalJpeg());
      await writeFile(join(root, 'AlbumA/a1.jpg'), minimalJpeg());
      await writeFile(join(root, 'AlbumA/Nested/a2.png'), minimalPng());
      await writeFile(join(root, 'AlbumB/b1.jpg'), minimalJpeg());

      const rootOnly = await scanUsbDirectory(root, { includeSubfolders: false });
      expect(rootOnly.photos.map((p) => p.relPath)).toEqual(['top.jpg']);

      const albumAOnly = await scanUsbDirectory(root, {
        selectedFolders: ['AlbumA'],
        includeSubfolders: false
      });
      expect(albumAOnly.photos.map((p) => p.relPath)).toEqual(['AlbumA/a1.jpg']);
      expect(albumAOnly.folders.map((f) => f.path).sort()).toEqual(['AlbumA', 'AlbumA/Nested', 'AlbumB']);

      const albumARecursive = await scanUsbDirectory(root, {
        selectedFolders: ['AlbumA'],
        includeSubfolders: true
      });
      expect(albumARecursive.photos.map((p) => p.relPath).sort()).toEqual([
        'AlbumA/Nested/a2.png',
        'AlbumA/a1.jpg'
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('uses photo/ as photo root, excludes music/ and cover.jpg, pairs <=5s MOV Live Photos, and scans MP3s', async () => {
    function makeMov(durationSec: number, timescale = 1000): Buffer {
      const mvhd = Buffer.alloc(108);
      mvhd.writeUInt32BE(108, 0);
      mvhd.write('mvhd', 4, 'ascii');
      mvhd[8] = 0; // version 0
      mvhd.writeUInt32BE(timescale, 20);
      mvhd.writeUInt32BE(Math.round(durationSec * timescale), 24);
      const moov = Buffer.alloc(8 + mvhd.length);
      moov.writeUInt32BE(moov.length, 0);
      moov.write('moov', 4, 'ascii');
      mvhd.copy(moov, 8);
      return moov;
    }

    const root = await mkdtemp(join(tmpdir(), 'lg-scan-live-music-'));
    try {
      await mkdir(join(root, 'photo/Da Lat'), { recursive: true });
      await mkdir(join(root, 'music/Chill'), { recursive: true });
      await writeFile(join(root, 'photo/Da Lat/IMG_1.JPG'), minimalJpeg());
      await writeFile(join(root, 'photo/Da Lat/IMG_1.MOV'), makeMov(2.4));
      await writeFile(join(root, 'photo/Da Lat/IMG_LONG.JPG'), minimalJpeg());
      await writeFile(join(root, 'photo/Da Lat/IMG_LONG.MOV'), makeMov(8.0));
      await writeFile(join(root, 'photo/Da Lat/IMG_BAD.JPG'), minimalJpeg());
      await writeFile(join(root, 'photo/Da Lat/IMG_BAD.MOV'), Buffer.from('corrupt-mov'));
      await writeFile(join(root, 'photo/Da Lat/standalone.MOV'), makeMov(1.5));
      await writeFile(join(root, 'photo/Da Lat/._IMG_1.MOV'), makeMov(2.0));
      await writeFile(join(root, 'music/cover.jpg'), minimalJpeg());
      await writeFile(join(root, 'music/track1.mp3'), Buffer.from('fake-mp3-1'));
      await writeFile(join(root, 'music/Chill/track2.MP3'), Buffer.from('fake-mp3-2'));
      await writeFile(join(root, 'music/._hidden.mp3'), Buffer.from('hidden'));
      await writeFile(join(root, 'music/empty.mp3'), Buffer.alloc(0));
      // Stray MP3 outside music/ should be ignored because music/ exists
      await writeFile(join(root, 'photo/outside.mp3'), Buffer.from('outside'));

      const result = await scanUsbDirectory(root, { includeSubfolders: true });
      expect(result.photoRoot).toBe(join(root, 'photo'));
      expect(result.musicRootMode).toBe('music-dir');
      expect(result.folders.map((f) => f.path)).toEqual(['Da Lat']);
      expect(result.photos.map((p) => p.relPath).sort()).toEqual([
        'Da Lat/IMG_1.JPG',
        'Da Lat/IMG_BAD.JPG',
        'Da Lat/IMG_LONG.JPG'
      ]);

      const img1 = result.photos.find((p) => p.relPath === 'Da Lat/IMG_1.JPG');
      expect(img1?.album).toBe('Da Lat');
      expect(img1?.livePhoto?.relPath).toBe('Da Lat/IMG_1.MOV');
      expect(img1?.livePhoto?.durationSec).toBeCloseTo(2.4, 1);

      const imgLong = result.photos.find((p) => p.relPath === 'Da Lat/IMG_LONG.JPG');
      expect(imgLong?.livePhoto).toBeUndefined();

      const imgBad = result.photos.find((p) => p.relPath === 'Da Lat/IMG_BAD.JPG');
      expect(imgBad?.livePhoto).toBeUndefined();

      expect(result.musicTracks.map((t) => t.relPath).sort()).toEqual([
        'Chill/track2.MP3',
        'track1.mp3'
      ]);
      expect(result.musicTracks[0]?.title).toBe('track2');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps scanning loose root photos when no photo/ layout is enforced and scans usb-wide MP3s when no music/', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-scan-fallback-'));
    try {
      await mkdir(join(root, 'photo'), { recursive: true });
      await mkdir(join(root, 'Trip'), { recursive: true });
      await writeFile(join(root, 'loose.jpg'), minimalJpeg());
      await writeFile(join(root, 'photo/in_photo.jpg'), minimalJpeg());
      await writeFile(join(root, 'Trip/bgm.mp3'), Buffer.from('mp3-bytes'));

      const result = await scanUsbDirectory(root, { includeSubfolders: true });
      expect(result.photoRoot).toBe(root);
      expect(result.photos.map((p) => p.relPath).sort()).toEqual(['loose.jpg', 'photo/in_photo.jpg']);
      expect(result.musicRootMode).toBe('usb-wide');
      expect(result.musicTracks.map((t) => t.relPath)).toEqual(['Trip/bgm.mp3']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
