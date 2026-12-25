import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DiskLruCache } from '../../server/src/cache.js';
import {
  CorruptLivePhotoError,
  LivePhotoProcessor,
  packLslp,
  parseLslp,
  probeMovDurationSec
} from '../../server/src/live-photo.js';

const execFileAsync = promisify(execFile);

describe('Live Photo LSLP and processor', () => {
  it('roundtrips LSLP binary packets and rejects invalid or truncated payloads', () => {
    const f1 = Buffer.from([0xff, 0xd8, 0x01, 0x02, 0xff, 0xd9]);
    const f2 = Buffer.from([0xff, 0xd8, 0xaa, 0xbb, 0xcc, 0xff, 0xd9]);
    const packed = packLslp(10, [f1, f2]);
    const parsed = parseLslp(packed);
    expect(parsed).not.toBeNull();
    expect(parsed?.fps).toBeCloseTo(10, 1);
    expect(parsed?.frames).toHaveLength(2);
    expect(parsed?.frames[0].equals(f1)).toBe(true);
    expect(parsed?.frames[1].equals(f2)).toBe(true);

    expect(parseLslp(Buffer.from('NOPE0000'))).toBeNull();
    expect(parseLslp(packed.subarray(0, packed.length - 2))).toBeNull();
  });

  it('extracts cached silent LSLP and MP4 from a real MOV via ffmpeg and rejects corrupt files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lg-live-proc-'));
    try {
      const movPath = join(root, 'sample.mov');
      const corruptPath = join(root, 'corrupt.mov');
      await writeFile(corruptPath, Buffer.from('not-a-valid-mov'));

      await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=blue:s=320x240:d=0.6:r=12',
          '-f',
          'lavfi',
          '-i',
          'anullsrc=r=44100:cl=mono',
          '-shortest',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-y',
          movPath
        ],
        { timeout: 15000 }
      );

      const dur = await probeMovDurationSec(movPath);
      expect(dur).not.toBeNull();
      expect(dur!).toBeGreaterThan(0.3);
      expect(dur!).toBeLessThan(1.5);

      const cache = new DiskLruCache(join(root, 'cache'), 20 * 1024 * 1024);
      await cache.init();
      const processor = new LivePhotoProcessor({ cache, maxConcurrency: 1 });

      const lslpPath1 = await processor.getOrCreateLslp('k1', movPath, 720);
      const lslpPath2 = await processor.getOrCreateLslp('k1', movPath, 720);
      expect(lslpPath2).toBe(lslpPath1);
      const lslpBytes = await readFile(lslpPath1);
      const decoded = parseLslp(lslpBytes);
      expect(decoded).not.toBeNull();
      expect(decoded!.frames.length).toBeGreaterThanOrEqual(3);
      expect(decoded!.frames[0][0]).toBe(0xff);
      expect(decoded!.frames[0][1]).toBe(0xd8);

      const mp4Path = await processor.getOrCreateMp4('k1', movPath, 720);
      const mp4Bytes = await readFile(mp4Path);
      expect(mp4Bytes.length).toBeGreaterThan(200);
      expect(mp4Bytes.includes(Buffer.from('ftyp', 'ascii'))).toBe(true);

      await expect(processor.getOrCreateLslp('bad', corruptPath, 720)).rejects.toBeInstanceOf(
        CorruptLivePhotoError
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
