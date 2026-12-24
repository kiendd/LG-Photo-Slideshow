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

  it('extracts valid EXIF GPS DMS coordinates (N/E and S/W) and ignores invalid GPS values', () => {
    const buildJpegWithGps = (opts: {
      latRef: string;
      latDms: [number, number, number, number]; // [deg, min, sec, denom]
      lonRef: string;
      lonDms: [number, number, number, number];
      littleEndian?: boolean;
    }): Buffer => {
      const le = opts.littleEndian ?? true;
      const w16 = (b: Buffer, off: number, v: number) =>
        le ? b.writeUInt16LE(v, off) : b.writeUInt16BE(v, off);
      const w32 = (b: Buffer, off: number, v: number) =>
        le ? b.writeUInt32LE(v, off) : b.writeUInt32BE(v, off);

      const ifd0Start = 8;
      const ifd0Count = 1;
      const gpsIfdStart = ifd0Start + 2 + ifd0Count * 12 + 4;
      const gpsCount = 4;
      const ratStart = gpsIfdStart + 2 + gpsCount * 12 + 4;
      const tiff = Buffer.alloc(ratStart + 48);

      tiff.write(le ? 'II' : 'MM', 0, 'ascii');
      w16(tiff, 2, 42);
      w32(tiff, 4, ifd0Start);

      w16(tiff, ifd0Start, ifd0Count);
      // Tag 0x8825 GPSInfoIFDPointer (LONG=4, count=1)
      w16(tiff, ifd0Start + 2, 0x8825);
      w16(tiff, ifd0Start + 4, 4);
      w32(tiff, ifd0Start + 6, 1);
      w32(tiff, ifd0Start + 10, gpsIfdStart);
      w32(tiff, ifd0Start + 14, 0);

      w16(tiff, gpsIfdStart, gpsCount);
      let off = gpsIfdStart + 2;
      // 0x0001 GPSLatitudeRef
      w16(tiff, off, 0x0001);
      w16(tiff, off + 2, 2);
      w32(tiff, off + 4, 2);
      tiff.write(`${opts.latRef}\0`, off + 8, 'ascii');
      off += 12;
      // 0x0002 GPSLatitude (RATIONAL=5, count=3)
      w16(tiff, off, 0x0002);
      w16(tiff, off + 2, 5);
      w32(tiff, off + 4, 3);
      w32(tiff, off + 8, ratStart);
      off += 12;
      // 0x0003 GPSLongitudeRef
      w16(tiff, off, 0x0003);
      w16(tiff, off + 2, 2);
      w32(tiff, off + 4, 2);
      tiff.write(`${opts.lonRef}\0`, off + 8, 'ascii');
      off += 12;
      // 0x0004 GPSLongitude (RATIONAL=5, count=3)
      w16(tiff, off, 0x0004);
      w16(tiff, off + 2, 5);
      w32(tiff, off + 4, 3);
      w32(tiff, off + 8, ratStart + 24);
      w32(tiff, gpsIfdStart + 2 + gpsCount * 12, 0);

      const writeRat = (pos: number, num: number, den: number) => {
        w32(tiff, pos, num);
        w32(tiff, pos + 4, den);
      };
      writeRat(ratStart, opts.latDms[0] * opts.latDms[3], opts.latDms[3]);
      writeRat(ratStart + 8, opts.latDms[1] * opts.latDms[3], opts.latDms[3]);
      writeRat(ratStart + 16, opts.latDms[2], opts.latDms[3]);
      writeRat(ratStart + 24, opts.lonDms[0] * opts.lonDms[3], opts.lonDms[3]);
      writeRat(ratStart + 32, opts.lonDms[1] * opts.lonDms[3], opts.lonDms[3]);
      writeRat(ratStart + 40, opts.lonDms[2], opts.lonDms[3]);

      const payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
      const app1 = Buffer.alloc(4 + payload.length);
      app1[0] = 0xff;
      app1[1] = 0xe1;
      app1.writeUInt16BE(payload.length + 2, 2);
      payload.copy(app1, 4);

      const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0x00, 0x06, 0x00, 0x01, 0x01, 0x11, 0x00]);
      return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof0, Buffer.from([0xff, 0xd9])]);
    };

    // Da Lat ~ 11.9404 N, 108.4583 E
    const dalat = parseImageMetadataFromBuffer(
      buildJpegWithGps({
        latRef: 'N',
        latDms: [11, 56, 2544, 100],
        lonRef: 'E',
        lonDms: [108, 27, 2988, 100],
        littleEndian: true
      })
    );
    expect(dalat?.gps).toBeDefined();
    expect(dalat!.gps!.lat).toBeCloseTo(11.9404, 3);
    expect(dalat!.gps!.lon).toBeCloseTo(108.4583, 3);

    // Rio de Janeiro ~ -22.9068 S, -43.1729 W (big-endian)
    const rio = parseImageMetadataFromBuffer(
      buildJpegWithGps({
        latRef: 'S',
        latDms: [22, 54, 2448, 100],
        lonRef: 'W',
        lonDms: [43, 10, 2244, 100],
        littleEndian: false
      })
    );
    expect(rio?.gps).toBeDefined();
    expect(rio!.gps!.lat).toBeCloseTo(-22.9068, 3);
    expect(rio!.gps!.lon).toBeCloseTo(-43.1729, 3);

    // Out-of-range latitude (95 deg) or zero denominator -> omitted
    const badRange = parseImageMetadataFromBuffer(
      buildJpegWithGps({
        latRef: 'N',
        latDms: [95, 0, 0, 1],
        lonRef: 'E',
        lonDms: [10, 0, 0, 1]
      })
    );
    expect(badRange?.gps).toBeUndefined();

    const zeroDen = parseImageMetadataFromBuffer(
      buildJpegWithGps({
        latRef: 'N',
        latDms: [10, 0, 0, 0],
        lonRef: 'E',
        lonDms: [10, 0, 0, 1]
      })
    );
    expect(zeroDen?.gps).toBeUndefined();
  });

  it('progressively reads JPEG headers larger than 64KB (DSLR EXIF + XMP + MPF before SOF0)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lg-exif-large-'));
    try {
      const p = join(dir, 'dslr.jpg');
      // Full 65534-byte EXIF APP1 + 14000-byte XMP APP1 pushing SOF0 past 80KB
      const exifBody = Buffer.alloc(65532);
      exifBody.write('Exif\0\0II', 0, 'ascii');
      exifBody.writeUInt16LE(42, 8);
      exifBody.writeUInt32LE(8, 10);
      exifBody.writeUInt16LE(1, 14);
      exifBody.writeUInt16LE(0x0112, 16);
      exifBody.writeUInt16LE(3, 18);
      exifBody.writeUInt32LE(1, 20);
      exifBody.writeUInt16LE(6, 24);
      exifBody.writeUInt32LE(0, 28);

      const app1Exif = Buffer.alloc(2 + 2 + exifBody.length);
      app1Exif[0] = 0xff;
      app1Exif[1] = 0xe1;
      app1Exif.writeUInt16BE(exifBody.length + 2, 2);
      exifBody.copy(app1Exif, 4);

      const xmpLen = 14000;
      const app1Xmp = Buffer.alloc(2 + 2 + xmpLen);
      app1Xmp[0] = 0xff;
      app1Xmp[1] = 0xe1;
      app1Xmp.writeUInt16BE(xmpLen + 2, 2);
      app1Xmp.write('http://ns.adobe.com/xap/1.0/\0', 4, 'ascii');

      const sof0 = Buffer.alloc(13);
      sof0[0] = 0xff;
      sof0[1] = 0xc0;
      sof0.writeUInt16BE(11, 2);
      sof0[4] = 8;
      sof0.writeUInt16BE(4128, 5);
      sof0.writeUInt16BE(6192, 7);
      sof0[9] = 1;
      sof0[10] = 1;
      sof0[11] = 0x11;
      sof0[12] = 0;

      const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1Exif, app1Xmp, sof0, Buffer.from([0xff, 0xd9])]);
      await writeFile(p, jpeg);

      const meta = await parseImageMetadata(p);
      expect(meta).toMatchObject({
        format: 'jpeg',
        rawWidth: 6192,
        rawHeight: 4128,
        width: 4128,
        height: 6192,
        orientation: 'portrait',
        exifOrientation: 6
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
