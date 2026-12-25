import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MIN_LIVE_PHOTO_DURATION_SEC = 0.15;
export const MAX_LIVE_PHOTO_DURATION_SEC = 5.0;

const PROBE_CHUNK_BYTES = 256 * 1024;

function readMvhdDurationAt(buf: Buffer, payloadStart: number, payloadEnd: number): number | null {
  if (payloadStart + 4 > payloadEnd) return null;
  const version = buf[payloadStart];
  if (version === 0) {
    if (payloadStart + 20 > payloadEnd) return null;
    const timescale = buf.readUInt32BE(payloadStart + 12);
    const duration = buf.readUInt32BE(payloadStart + 16);
    if (timescale === 0 || duration === 0) return null;
    const sec = duration / timescale;
    return Number.isFinite(sec) && sec > 0 ? sec : null;
  }
  if (version === 1) {
    if (payloadStart + 32 > payloadEnd) return null;
    const timescale = buf.readUInt32BE(payloadStart + 20);
    const hi = buf.readUInt32BE(payloadStart + 24);
    const lo = buf.readUInt32BE(payloadStart + 28);
    const duration = hi * 0x100000000 + lo;
    if (timescale === 0 || duration === 0) return null;
    const sec = duration / timescale;
    return Number.isFinite(sec) && sec > 0 ? sec : null;
  }
  return null;
}

function scanBoxesForMvhd(buf: Buffer, start: number, end: number): number | null {
  let offset = start;
  while (offset + 8 <= end) {
    const rawSize = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    let headerLen = 8;
    let boxSize = rawSize;

    if (rawSize === 1) {
      if (offset + 16 > end) break;
      const hi = buf.readUInt32BE(offset + 8);
      const lo = buf.readUInt32BE(offset + 12);
      boxSize = hi * 0x100000000 + lo;
      headerLen = 16;
    } else if (rawSize === 0) {
      boxSize = end - offset;
    }

    if (boxSize < headerLen) break;
    const boxEnd = Math.min(end, offset + boxSize);
    const payloadStart = offset + headerLen;

    if (type === 'mvhd') {
      const dur = readMvhdDurationAt(buf, payloadStart, boxEnd);
      if (dur !== null) return dur;
    } else if (type === 'moov') {
      const nested = scanBoxesForMvhd(buf, payloadStart, boxEnd);
      if (nested !== null) return nested;
    }

    offset = boxEnd;
  }
  return null;
}

export function parseMovMvhdDurationSec(buf: Buffer): number | null {
  if (buf.length < 28) return null;

  // Fast structured walk from start of buffer (covers head-positioned moov)
  const walked = scanBoxesForMvhd(buf, 0, buf.length);
  if (walked !== null) return walked;

  // Fallback signature scan for tail chunks where the moov box may start mid-chunk
  let searchFrom = 4;
  while (searchFrom + 20 <= buf.length) {
    const idx = buf.indexOf('mvhd', searchFrom, 'ascii');
    if (idx < 4) break;
    const boxSize = buf.readUInt32BE(idx - 4);
    const payloadStart = idx + 4;
    const payloadEnd =
      boxSize >= 28 && idx - 4 + boxSize <= buf.length ? idx - 4 + boxSize : buf.length;
    const dur = readMvhdDurationAt(buf, payloadStart, payloadEnd);
    if (dur !== null && dur < 24 * 3600) {
      return dur;
    }
    searchFrom = idx + 4;
  }
  return null;
}

export async function probeMovDurationSec(
  absPath: string,
  options: { allowFfprobe?: boolean } = {}
): Promise<number | null> {
  const allowFfprobe = options.allowFfprobe ?? true;
  let fh;
  try {
    fh = await open(absPath, 'r');
    const st = await fh.stat();
    if (!st.isFile() || st.size < 28) return null;

    const headLen = Math.min(st.size, PROBE_CHUNK_BYTES);
    const headBuf = Buffer.allocUnsafe(headLen);
    await fh.read(headBuf, 0, headLen, 0);
    const headDur = parseMovMvhdDurationSec(headBuf);
    if (headDur !== null) return headDur;

    if (st.size > PROBE_CHUNK_BYTES) {
      const tailLen = Math.min(st.size, PROBE_CHUNK_BYTES);
      const tailBuf = Buffer.allocUnsafe(tailLen);
      await fh.read(tailBuf, 0, tailLen, st.size - tailLen);
      const tailDur = parseMovMvhdDurationSec(tailBuf);
      if (tailDur !== null) return tailDur;
    }
  } catch {
    return null;
  } finally {
    if (fh) {
      await fh.close().catch(() => {});
    }
  }

  if (!allowFfprobe) return null;

  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        absPath
      ],
      { timeout: 5000 }
    );
    const parsed = Number(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}
