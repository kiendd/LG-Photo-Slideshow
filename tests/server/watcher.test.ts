import { describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UsbWatcher } from '../../server/src/watcher.js';
import type { SourceStatus } from '../../shared/types.js';

function minimalJpeg(width = 800, height = 600): Buffer {
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, Buffer.from([0xff, 0xd9])]);
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for condition');
}

describe('UsbWatcher', () => {
  it('detects initial scan, added/deleted files, hot-unplug, and hot-replug', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'lg-watch-'));
    const usbRoot = join(parent, 'usb');
    await mkdir(usbRoot, { recursive: true });
    await writeFile(join(usbRoot, 'one.jpg'), minimalJpeg());

    const watcher = new UsbWatcher(usbRoot, { pollIntervalMs: 40, debounceMs: 40 });
    const statuses: SourceStatus['state'][] = [];
    let libraryEvents = 0;

    watcher.on('status', (s: SourceStatus) => statuses.push(s.state));
    watcher.on('library', () => {
      libraryEvents += 1;
    });

    try {
      await watcher.start();
      expect(watcher.getStatus().state).toBe('ready');
      expect(watcher.getSnapshot().photos).toHaveLength(1);

      // Add a second photo
      await writeFile(join(usbRoot, 'two.jpg'), minimalJpeg());
      await waitFor(() => watcher.getSnapshot().photos.length === 2);
      expect(libraryEvents).toBeGreaterThanOrEqual(1);

      // Delete first photo
      await unlink(join(usbRoot, 'one.jpg'));
      await waitFor(() => watcher.getSnapshot().photos.length === 1);

      // Simulate hot-unplug
      await rm(usbRoot, { recursive: true, force: true });
      await waitFor(() => watcher.getStatus().state === 'disconnected');
      expect(statuses).toContain('disconnected');
      expect(watcher.getSnapshot().photos).toHaveLength(0);

      // Simulate hot-replug with a new image
      await mkdir(usbRoot, { recursive: true });
      await writeFile(join(usbRoot, 'back.jpg'), minimalJpeg());
      await waitFor(() => watcher.getStatus().state === 'ready' && watcher.getSnapshot().photos.length === 1);
      expect(watcher.getSnapshot().photos[0].relPath).toBe('back.jpg');
    } finally {
      watcher.stop();
      await rm(parent, { recursive: true, force: true });
    }
  });

  it('emits music events when MP3 files are added or removed inside music/', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'lg-watch-music-'));
    const usbRoot = join(parent, 'usb');
    await mkdir(join(usbRoot, 'photo'), { recursive: true });
    await mkdir(join(usbRoot, 'music'), { recursive: true });
    await writeFile(join(usbRoot, 'photo/p1.jpg'), minimalJpeg());

    const watcher = new UsbWatcher(usbRoot, { pollIntervalMs: 40, debounceMs: 40 });
    let musicEvents = 0;
    watcher.on('music', () => {
      musicEvents += 1;
    });

    try {
      await watcher.start();
      expect(watcher.getSnapshot().musicTracks).toHaveLength(0);

      await writeFile(join(usbRoot, 'music/song1.mp3'), Buffer.from('mp3-data-1'));
      await waitFor(() => watcher.getSnapshot().musicTracks.length === 1);
      expect(watcher.getSnapshot().musicRootMode).toBe('music-dir');
      expect(musicEvents).toBeGreaterThanOrEqual(1);

      await unlink(join(usbRoot, 'music/song1.mp3'));
      await waitFor(() => watcher.getSnapshot().musicTracks.length === 0);
    } finally {
      watcher.stop();
      await rm(parent, { recursive: true, force: true });
    }
  });
});
