import { open } from 'node:fs/promises';
import type { GpsCoords, PhotoOrientation } from '../../shared/types.js';

export interface ParsedImageMeta {
  format: 'jpeg' | 'png' | 'webp';
  rawWidth: number;
  rawHeight: number;
  width: number;
  height: number;
  orientation: PhotoOrientation;
  exifOrientation: number;
  takenAt?: string;
  gps?: GpsCoords;
}

const HEADER_READ_SIZES = [65536, 262144, 1048576] as const;

function isSwapOrientation(exifOrientation: number): boolean {
  return exifOrientation >= 5 && exifOrientation <= 8;
}

function finalizeMeta(
  format: 'jpeg' | 'png' | 'webp',
  rawWidth: number,
  rawHeight: number,
  exifOrientation: number,
  takenAt?: string,
  gps?: GpsCoords
): ParsedImageMeta | null {
  if (rawWidth <= 0 || rawHeight <= 0) return null;
  const safeExif = exifOrientation >= 1 && exifOrientation <= 8 ? exifOrientation : 1;
  const swapped = isSwapOrientation(safeExif);
  const width = swapped ? rawHeight : rawWidth;
  const height = swapped ? rawWidth : rawHeight;
  const orientation: PhotoOrientation = height > width ? 'portrait' : 'landscape';
  const result: ParsedImageMeta = {
    format,
    rawWidth,
    rawHeight,
    width,
    height,
    orientation,
    exifOrientation: safeExif,
    takenAt
  };
  if (gps) result.gps = gps;
  return result;
}

function parseExifDate(raw: string): string | undefined {
  const cleaned = raw.replace(/\0/g, '').trim();
  const match = cleaned.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return undefined;
  const [, y, m, d, hh, mm, ss] = match;
  if (y === '0000') return undefined;
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

function parseGpsIfd(
  tiff: Buffer,
  gpsIfdOffset: number,
  readU16: (off: number) => number,
  readU32: (off: number) => number
): GpsCoords | undefined {
  if (gpsIfdOffset <= 0 || gpsIfdOffset + 2 > tiff.length) return undefined;
  const count = readU16(gpsIfdOffset);
  let latRef: string | undefined;
  let lonRef: string | undefined;
  let latDms: [number, number, number] | undefined;
  let lonDms: [number, number, number] | undefined;

  const readDms = (valOff: number): [number, number, number] | undefined => {
    if (valOff + 24 > tiff.length) return undefined;
    const vals: number[] = [];
    for (let k = 0; k < 3; k++) {
      const num = readU32(valOff + k * 8);
      const den = readU32(valOff + k * 8 + 4);
      if (den === 0) return undefined;
      vals.push(num / den);
    }
    return [vals[0], vals[1], vals[2]];
  };

  for (let i = 0; i < count; i++) {
    const entryOff = gpsIfdOffset + 2 + i * 12;
    if (entryOff + 12 > tiff.length) break;
    const tag = readU16(entryOff);
    const type = readU16(entryOff + 2);
    const elemCount = readU32(entryOff + 4);

    if (tag === 0x0001 && type === 2 && elemCount >= 1) {
      const raw = tiff.toString('ascii', entryOff + 8, Math.min(tiff.length, entryOff + 10));
      latRef = raw.replace(/\0/g, '').trim().toUpperCase().slice(0, 1);
    } else if (tag === 0x0002 && type === 5 && elemCount >= 3) {
      latDms = readDms(readU32(entryOff + 8));
    } else if (tag === 0x0003 && type === 2 && elemCount >= 1) {
      const raw = tiff.toString('ascii', entryOff + 8, Math.min(tiff.length, entryOff + 10));
      lonRef = raw.replace(/\0/g, '').trim().toUpperCase().slice(0, 1);
    } else if (tag === 0x0004 && type === 5 && elemCount >= 3) {
      lonDms = readDms(readU32(entryOff + 8));
    }
  }

  if (!latDms || !lonDms || !latRef || !lonRef) return undefined;
  let lat = latDms[0] + latDms[1] / 60 + latDms[2] / 3600;
  let lon = lonDms[0] + lonDms[1] / 60 + lonDms[2] / 3600;
  if (latRef === 'S') lat = -lat;
  else if (latRef !== 'N') return undefined;
  if (lonRef === 'W') lon = -lon;
  else if (lonRef !== 'E') return undefined;

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return undefined;
  if (lat === 0 && lon === 0) return undefined;
  return {
    lat: Math.round(lat * 100000) / 100000,
    lon: Math.round(lon * 100000) / 100000
  };
}

function parseTiffExif(tiff: Buffer): { orientation: number; takenAt?: string; gps?: GpsCoords } {
  let orientation = 1;
  let takenAt: string | undefined;
  if (tiff.length < 8) return { orientation };

  const byteOrder = tiff.toString('ascii', 0, 2);
  let le: boolean;
  if (byteOrder === 'II') le = true;
  else if (byteOrder === 'MM') le = false;
  else return { orientation };

  const readU16 = (off: number): number => (le ? tiff.readUInt16LE(off) : tiff.readUInt16BE(off));
  const readU32 = (off: number): number => (le ? tiff.readUInt32LE(off) : tiff.readUInt32BE(off));

  if (readU16(2) !== 42) return { orientation };
  const ifd0Offset = readU32(4);
  if (ifd0Offset + 2 > tiff.length) return { orientation };

  const ifd0Count = readU16(ifd0Offset);
  let exifIfdOffset = 0;
  let gpsIfdOffset = 0;

  for (let i = 0; i < ifd0Count; i++) {
    const entryOff = ifd0Offset + 2 + i * 12;
    if (entryOff + 12 > tiff.length) break;
    const tag = readU16(entryOff);
    const type = readU16(entryOff + 2);
    const count = readU32(entryOff + 4);

    if (tag === 0x0112 && type === 3 && count >= 1) {
      const val = readU16(entryOff + 8);
      if (val >= 1 && val <= 8) orientation = val;
    } else if (tag === 0x8769 && type === 4 && count >= 1) {
      exifIfdOffset = readU32(entryOff + 8);
    } else if (tag === 0x8825 && type === 4 && count >= 1) {
      gpsIfdOffset = readU32(entryOff + 8);
    } else if (tag === 0x0132 && type === 2 && !takenAt) {
      const valOff = count <= 4 ? entryOff + 8 : readU32(entryOff + 8);
      if (valOff + count <= tiff.length) {
        takenAt = parseExifDate(tiff.toString('ascii', valOff, valOff + count));
      }
    }
  }

  if (exifIfdOffset > 0 && exifIfdOffset + 2 <= tiff.length) {
    const exifCount = readU16(exifIfdOffset);
    for (let i = 0; i < exifCount; i++) {
      const entryOff = exifIfdOffset + 2 + i * 12;
      if (entryOff + 12 > tiff.length) break;
      const tag = readU16(entryOff);
      const type = readU16(entryOff + 2);
      const count = readU32(entryOff + 4);
      if (tag === 0x9003 && type === 2 && count > 0) {
        const valOff = count <= 4 ? entryOff + 8 : readU32(entryOff + 8);
        if (valOff + count <= tiff.length) {
          const parsed = parseExifDate(tiff.toString('ascii', valOff, valOff + count));
          if (parsed) {
            takenAt = parsed;
            break;
          }
        }
      }
    }
  }

  const gps = gpsIfdOffset > 0 ? parseGpsIfd(tiff, gpsIfdOffset, readU16, readU32) : undefined;
  return { orientation, takenAt, gps };
}

function isSofMarker(marker: number): boolean {
  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  );
}

function parseJpeg(buf: Buffer): ParsedImageMeta | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  let exifOrientation = 1;
  let takenAt: string | undefined;
  let gps: GpsCoords | undefined;
  let rawWidth = 0;
  let rawHeight = 0;

  while (offset + 1 < buf.length) {
    // Skip fill 0xFF bytes
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;

    const marker = buf[offset];
    offset += 1;

    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    if (offset + 2 > buf.length) break;
    const segLen = buf.readUInt16BE(offset);
    if (segLen < 2) break;
    const segStart = offset + 2;
    const segEnd = offset + segLen;
    if (segEnd > buf.length) break;

    if (marker === 0xe1 && segEnd - segStart >= 14) {
      if (buf.toString('ascii', segStart, segStart + 6) === 'Exif\0\0') {
        const exif = parseTiffExif(buf.subarray(segStart + 6, segEnd));
        exifOrientation = exif.orientation;
        if (exif.takenAt) takenAt = exif.takenAt;
        if (exif.gps) gps = exif.gps;
      }
    } else if (isSofMarker(marker) && segEnd - segStart >= 5) {
      rawHeight = buf.readUInt16BE(segStart + 1);
      rawWidth = buf.readUInt16BE(segStart + 3);
      break;
    }

    offset = segEnd;
  }

  return finalizeMeta('jpeg', rawWidth, rawHeight, exifOrientation, takenAt, gps);
}

function parsePng(buf: Buffer): ParsedImageMeta | null {
  if (buf.length < 24) return null;
  if (
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47 ||
    buf[4] !== 0x0d ||
    buf[5] !== 0x0a ||
    buf[6] !== 0x1a ||
    buf[7] !== 0x0a
  ) {
    return null;
  }
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return finalizeMeta('png', width, height, 1);
}

function parseWebp(buf: Buffer): ParsedImageMeta | null {
  if (buf.length < 24) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }

  let offset = 12;
  let width = 0;
  let height = 0;
  let exifOrientation = 1;
  let takenAt: string | undefined;
  let gps: GpsCoords | undefined;

  while (offset + 8 <= buf.length) {
    const chunkType = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > buf.length) break;

    if (chunkType === 'VP8X' && chunkSize >= 10) {
      width = 1 + (buf[dataStart + 4] | (buf[dataStart + 5] << 8) | (buf[dataStart + 6] << 16));
      height = 1 + (buf[dataStart + 7] | (buf[dataStart + 8] << 8) | (buf[dataStart + 9] << 16));
    } else if (chunkType === 'VP8L' && chunkSize >= 5 && buf[dataStart] === 0x2f) {
      const bits = buf.readUInt32LE(dataStart + 1);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
    } else if (
      chunkType === 'VP8 ' &&
      chunkSize >= 10 &&
      buf[dataStart + 3] === 0x9d &&
      buf[dataStart + 4] === 0x01 &&
      buf[dataStart + 5] === 0x2a
    ) {
      width = buf.readUInt16LE(dataStart + 6) & 0x3fff;
      height = buf.readUInt16LE(dataStart + 8) & 0x3fff;
    } else if (chunkType === 'EXIF' && chunkSize >= 8) {
      const slice =
        buf.toString('ascii', dataStart, dataStart + 6) === 'Exif\0\0'
          ? buf.subarray(dataStart + 6, dataEnd)
          : buf.subarray(dataStart, dataEnd);
      const exif = parseTiffExif(slice);
      exifOrientation = exif.orientation;
      if (exif.takenAt) takenAt = exif.takenAt;
      if (exif.gps) gps = exif.gps;
    }

    offset = dataEnd + (chunkSize & 1);
  }

  return finalizeMeta('webp', width, height, exifOrientation, takenAt, gps);
}

export function parseImageMetadataFromBuffer(buf: Buffer): ParsedImageMeta | null {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return parseJpeg(buf);
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return parsePng(buf);
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return parseWebp(buf);
  }
  return null;
}

function mayHaveExtendedHeader(buf: Buffer): boolean {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) {
    return true;
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return true;
  }
  return false;
}

export async function parseImageMetadata(filePath: string): Promise<ParsedImageMeta | null> {
  const handle = await open(filePath, 'r');
  try {
    for (let i = 0; i < HEADER_READ_SIZES.length; i++) {
      const size = HEADER_READ_SIZES[i];
      const buf = Buffer.alloc(size);
      const { bytesRead } = await handle.read(buf, 0, size, 0);
      if (bytesRead <= 0) return null;
      const slice = buf.subarray(0, bytesRead);
      const parsed = parseImageMetadataFromBuffer(slice);
      if (parsed) return parsed;
      if (bytesRead < size || !mayHaveExtendedHeader(slice)) {
        return null;
      }
    }
    return null;
  } finally {
    await handle.close();
  }
}
