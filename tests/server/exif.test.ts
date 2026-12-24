import { describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseImageMetadata, parseImageMetadataFromBuffer } from '../../server/src/exif.js';

function buildJpegWithExif(options: {
  width: number;
  height: number;
  orientation: number;
  dateTimeOriginal?: string;
  littleEndian?: boolean;
}): Buffer {
  const le = options.littleEndian ?? true;
  const writeU16 = (b: Buffer, off: number, val: number) =>
    le ? b.writeUInt16LE(val, off) : b.writeUInt16BE(val, off);
  const writeU32 = (b: Buffer, off: number, val: number) =>
    le ? b.writeUInt32LE(val, off) : b.writeUInt32BE(val, off);

  const hasDate = Boolean(options.dateTimeOriginal);
  const dateStr = hasDate ? `${options.dateTimeOriginal}\0` : '';
  const dateBytes = Buffer.from(dateStr, 'ascii');

  // TIFF header (8) + IFD0 (2 + entries*12 + 4) + optional ExifIFD (2 + 1*12 + 4) + optional date bytes
  const ifd0Count = hasDate ? 2 : 1;
  const ifd0Start = 8;
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const exifIfdStart = ifd0Start + ifd0Size;
  const exifIfdSize = hasDate ? 2 + 12 + 4 : 0;
  const dateOffset = exifIfdStart + exifIfdSize;
  const tiff = Buffer.alloc(dateOffset + dateBytes.length);

  // Byte order + 42 + IFD0 offset (8)
  tiff.write(le ? 'II' : 'MM', 0, 'ascii');
  writeU16(tiff, 2, 42);
  writeU32(tiff, 4, ifd0Start);

  // IFD0 entries
  writeU16(tiff, ifd0Start, ifd0Count);
  let entryOff = ifd0Start + 2;

  // Tag 0x0112 Orientation (SHORT=3, count=1)
  writeU16(tiff, entryOff, 0x0112);
  writeU16(tiff, entryOff + 2, 3);
  writeU32(tiff, entryOff + 4, 1);
  writeU16(tiff, entryOff + 8, options.orientation);
  entryOff += 12;

  if (hasDate) {
    // Tag 0x8769 ExifIFDPointer (LONG=4, count=1)
    writeU16(tiff, entryOff, 0x8769);
    writeU16(tiff, entryOff + 2, 4);
    writeU32(tiff, entryOff + 4, 1);
    writeU32(tiff, entryOff + 8, exifIfdStart);

    // ExifIFD
    writeU16(tiff, exifIfdStart, 1);
    const e = exifIfdStart + 2;
    // Tag 0x9003 DateTimeOriginal (ASCII=2)
    writeU16(tiff, e, 0x9003);
    writeU16(tiff, e + 2, 2);
    writeU32(tiff, e + 4, dateBytes.length);
    writeU32(tiff, e + 8, dateOffset);
    writeU32(tiff, exifIfdStart + 2 + 12, 0);
    dateBytes.copy(tiff, dateOffset);
  }

  writeU32(tiff, ifd0Start + 2 + ifd0Count * 12, 0);

  const exifPayload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
  const app1Len = exifPayload.length + 2;
  const app1 = Buffer.alloc(4 + exifPayload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(app1Len, 2);
  exifPayload.copy(app1, 4);

  // SOF0 marker (baseline DCT): FF C0 00 0B 08 HH HH WW WW 01 01 11 00
  const sof0 = Buffer.alloc(13);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(11, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(options.height, 5);
  sof0.writeUInt16BE(options.width, 7);
  sof0[9] = 1;
  sof0[10] = 1;
  sof0[11] = 0x11;
  sof0[12] = 0;

  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof0, Buffer.from([0xff, 0xd9])]);
}

function buildPng(width: number, height: number): Buffer {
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

function buildWebpVP8X(width: number, height: number): Buffer {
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

function buildWebpVP8L(width: number, height: number): Buffer {
  const buf = Buffer.alloc(25);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(17, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(5, 16);
  buf[20] = 0x2f;
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf.writeUInt32LE(packed >>> 0, 21);
  return buf;
}

describe('binary EXIF and image metadata parser', () => {
  it('parses JPEG little-endian EXIF orientation 6 and swaps dimensions to portrait', () => {
    const buf = buildJpegWithExif({
      width: 4000,
      height: 3000,
      orientation: 6,
      dateTimeOriginal: '2024:08:15 14:30:00',
      littleEndian: true
    });
    const meta = parseImageMetadataFromBuffer(buf);
    expect(meta).toEqual({
      format: 'jpeg',
      rawWidth: 4000,
      rawHeight: 3000,
      width: 3000,
      height: 4000,
      orientation: 'portrait',
      exifOrientation: 6,
      takenAt: '2024-08-15T14:30:00'
    });
  });

  it('parses JPEG big-endian EXIF orientations 1, 3, and 8', () => {
    const o1 = parseImageMetadataFromBuffer(
      buildJpegWithExif({ width: 1920, height: 1080, orientation: 1, littleEndian: false })
    );
    expect(o1?.orientation).toBe('landscape');
    expect(o1?.width).toBe(1920);
    expect(o1?.height).toBe(1080);

    const o3 = parseImageMetadataFromBuffer(
      buildJpegWithExif({ width: 1920, height: 1080, orientation: 3, littleEndian: false })
    );
    expect(o3?.orientation).toBe('landscape');
    expect(o3?.exifOrientation).toBe(3);

    const o8 = parseImageMetadataFromBuffer(
      buildJpegWithExif({ width: 4000, height: 2667, orientation: 8, littleEndian: false })
    );
    expect(o8?.orientation).toBe('portrait');
    expect(o8?.width).toBe(2667);
    expect(o8?.height).toBe(4000);
  });

  it('parses PNG IHDR dimensions without EXIF', () => {
    const meta = parseImageMetadataFromBuffer(buildPng(1280, 720));
    expect(meta).toEqual({
      format: 'png',
      rawWidth: 1280,
      rawHeight: 720,
      width: 1280,
      height: 720,
      orientation: 'landscape',
      exifOrientation: 1,
      takenAt: undefined
    });
  });

  it('parses WebP VP8X and VP8L dimensions', () => {
    expect(parseImageMetadataFromBuffer(buildWebpVP8X(1600, 2400))).toMatchObject({
      format: 'webp',
      width: 1600,
      height: 2400,
      orientation: 'portrait',
      exifOrientation: 1
    });

    expect(parseImageMetadataFromBuffer(buildWebpVP8L(2000, 1000))).toMatchObject({
      format: 'webp',
      width: 2000,
      height: 1000,
      orientation: 'landscape',
      exifOrientation: 1
    });
  });

  it('returns null safely for corrupt or truncated buffers and reads from disk', async () => {
    expect(parseImageMetadataFromBuffer(Buffer.from([]))).toBeNull();
    expect(parseImageMetadataFromBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xe1]))).toBeNull();
    expect(parseImageMetadataFromBuffer(Buffer.from('not an image at all'))).toBeNull();

    const dir = await mkdtemp(join(tmpdir(), 'lg-exif-'));
    try {
      const p = join(dir, 'sample.jpg');
      await writeFile(p, buildJpegWithExif({ width: 1200, height: 800, orientation: 6 }));
      const meta = await parseImageMetadata(p);
      expect(meta).toMatchObject({ width: 800, height: 1200, orientation: 'portrait' });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
