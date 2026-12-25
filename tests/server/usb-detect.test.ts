import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectUsbPhotoRoot,
  findMountedUsbCandidates,
  getDefaultUsbSearchRoots,
  hasSupportedPhotos
} from '../../server/src/usb-detect.js';
import { UsbWatcher } from '../../server/src/watcher.js';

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

describe('USB auto-detection', () => {
  it('provides OS-appropriate default search roots', () => {
    expect(getDefaultUsbSearchRoots('linux')).toEqual([
      '/media/lg-slideshow',
      '/media',
      '/run/media',
      '/mnt'
    ]);
    expect(getDefaultUsbSearchRoots('darwin')).toEqual(['/Volumes']);
  });

  it('returns null when search roots are empty or contain only non-photo files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-detect-empty-'));
    try {
      const mnt = join(root, 'mnt');
      await mkdir(join(mnt, 'empty-dir'), { recursive: true });
      await mkdir(join(mnt, 'docs-usb'), { recursive: true });
      await writeFile(join(mnt, 'docs-usb/readme.txt'), 'hello');
      await writeFile(join(mnt, 'docs-usb/video.mp4'), 'not-a-photo');
      await writeFile(join(mnt, 'docs-usb/.hidden.jpg'), minimalJpeg());

      expect(await hasSupportedPhotos(join(mnt, 'docs-usb'))).toBe(false);
      expect(await detectUsbPhotoRoot([mnt], 'linux')).toBeNull();

      // A USB containing only music/cover.jpg must not be detected as a photo USB
      await mkdir(join(mnt, 'music-only/music'), { recursive: true });
      await writeFile(join(mnt, 'music-only/music/cover.jpg'), minimalJpeg());
      await writeFile(join(mnt, 'music-only/music/song.mp3'), Buffer.from('mp3'));
      expect(await hasSupportedPhotos(join(mnt, 'music-only'))).toBe(false);
      expect(await detectUsbPhotoRoot([mnt], 'linux')).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('discovers photo USB drives at depth 1 and depth 2 while skipping macOS system volumes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-detect-found-'));
    try {
      const media = join(root, 'media');
      const mnt = join(root, 'mnt');
      const volumes = join(root, 'Volumes');

      await mkdir(join(volumes, 'Macintosh HD'), { recursive: true });
      await mkdir(join(volumes, 'Preboot'), { recursive: true });
      await mkdir(join(volumes, 'Recovery'), { recursive: true });
      await mkdir(join(volumes, 'VM'), { recursive: true });
      await writeFile(join(volumes, 'Macintosh HD/sys.jpg'), minimalJpeg());

      const macCandidates = await findMountedUsbCandidates([volumes], 'darwin');
      expect(macCandidates).toEqual([]);

      // Depth 2 under /media/pi/VACATION_USB
      await mkdir(join(media, 'pi/VACATION_USB/2026'), { recursive: true });
      await writeFile(join(media, 'pi/VACATION_USB/2026/pic.jpg'), minimalJpeg());
      expect(await detectUsbPhotoRoot([media], 'linux')).toBe(join(media, 'pi/VACATION_USB'));

      // Depth 1 under /mnt/usb-stick
      await mkdir(join(mnt, 'usb-stick'), { recursive: true });
      await writeFile(join(mnt, 'usb-stick/photo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      expect(await detectUsbPhotoRoot([mnt], 'linux')).toBe(join(mnt, 'usb-stick'));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('switches automatically in UsbWatcher auto mode when USB A is unplugged and USB B is plugged in', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-auto-watch-'));
    const media = join(root, 'media');
    const customMount = join(root, 'lg-slideshow');
    await mkdir(media, { recursive: true });
    await mkdir(customMount, { recursive: true });

    const watcher = new UsbWatcher('auto', {
      searchRoots: [customMount, media],
      pollIntervalMs: 40,
      debounceMs: 40
    });

    try {
      await watcher.start();
      expect(watcher.getStatus().state).toBe('disconnected');

      // Plug in USB A at depth 1
      const usbA = join(customMount, 'sda1');
      await mkdir(usbA, { recursive: true });
      await writeFile(join(usbA, 'a.jpg'), minimalJpeg());
      await waitFor(() => watcher.getStatus().state === 'ready');
      expect(watcher.getStatus().usbRoot).toBe(usbA);
      expect(watcher.getSnapshot().photos.map((p) => p.relPath)).toEqual(['a.jpg']);

      // Unplug USB A
      await rm(usbA, { recursive: true, force: true });
      await waitFor(() => watcher.getStatus().state === 'disconnected');

      // Plug in USB B at depth 2 (/media/pi/USB_B)
      const usbB = join(media, 'pi/USB_B');
      await mkdir(usbB, { recursive: true });
      await writeFile(join(usbB, 'b.jpg'), minimalJpeg());
      await waitFor(() => watcher.getStatus().state === 'ready');
      expect(watcher.getStatus().usbRoot).toBe(usbB);
      expect(watcher.getSnapshot().photos.map((p) => p.relPath)).toEqual(['b.jpg']);
    } finally {
      watcher.stop();
      await rm(root, { recursive: true, force: true });
    }
  });
});
