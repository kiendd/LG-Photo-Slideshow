import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function parsePngInfo(buf: Buffer): {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  cornerAlphas: number[];
  hasOpaqueWhitePixel: boolean;
} {
  expect(buf.subarray(0, 8).equals(PNG_SIG)).toBe(true);
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  let cornerAlphas: number[] = [];
  let hasOpaqueWhitePixel = false;
  if (colorType === 6 && bitDepth === 8 && idatChunks.length > 0) {
    const inflated = inflateSync(Buffer.concat(idatChunks));
    const bpp = 4;
    const stride = width * bpp;
    let prevRow = Buffer.alloc(stride);
    const rows: Buffer[] = [];
    for (let y = 0; y < height; y++) {
      const rowOffset = y * (stride + 1);
      const filter = inflated[rowOffset];
      const curr = Buffer.alloc(stride);
      for (let i = 0; i < stride; i++) {
        const raw = inflated[rowOffset + 1 + i];
        const a = i >= bpp ? curr[i - bpp] : 0;
        const b = prevRow[i];
        const c = i >= bpp ? prevRow[i - bpp] : 0;
        if (filter === 0) curr[i] = raw;
        else if (filter === 1) curr[i] = (raw + a) & 0xff;
        else if (filter === 2) curr[i] = (raw + b) & 0xff;
        else if (filter === 3) curr[i] = (raw + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) curr[i] = (raw + paethPredictor(a, b, c)) & 0xff;
        else throw new Error(`Unsupported PNG filter ${filter}`);
      }
      rows.push(curr);
      prevRow = curr;
      if (!hasOpaqueWhitePixel) {
        for (let x = 0; x < width; x++) {
          const p = x * 4;
          if (curr[p] === 255 && curr[p + 1] === 255 && curr[p + 2] === 255 && curr[p + 3] === 255) {
            hasOpaqueWhitePixel = true;
            break;
          }
        }
      }
    }
    cornerAlphas = [
      rows[0][3],
      rows[0][(width - 1) * 4 + 3],
      rows[height - 1][3],
      rows[height - 1][(width - 1) * 4 + 3]
    ];
  }

  return { width, height, bitDepth, colorType, cornerAlphas, hasOpaqueWhitePixel };
}

function parseArArchive(buf: Buffer): Map<string, Buffer> {
  const magic = buf.subarray(0, 8).toString('ascii');
  if (magic !== '!<arch>\n') {
    throw new Error(`Invalid ar magic: ${JSON.stringify(magic)}`);
  }
  const entries = new Map<string, Buffer>();
  let offset = 8;
  while (offset + 60 <= buf.length) {
    const header = buf.subarray(offset, offset + 60);
    const name = header.subarray(0, 16).toString('ascii').trim().replace(/\/$/, '');
    const size = Number(header.subarray(48, 58).toString('ascii').trim());
    const endMagic = header.subarray(58, 60).toString('ascii');
    if (endMagic !== '`\n') {
      throw new Error(`Invalid ar entry header magic at offset ${offset}`);
    }
    const dataStart = offset + 60;
    const dataEnd = dataStart + size;
    entries.set(name, buf.subarray(dataStart, dataEnd));
    offset = dataEnd + (size % 2);
  }
  return entries;
}

function parseTarArchive(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 512 <= buf.length) {
    const header = buf.subarray(offset, offset + 512);
    const isZero = header.every((b) => b === 0);
    if (isZero) break;

    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeOctal = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = sizeOctal ? parseInt(sizeOctal, 8) : 0;
    const typeFlag = header[156];

    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (typeFlag === 0 || typeFlag === 48) {
      entries.set(fullName, buf.subarray(dataStart, dataEnd));
    }
    const paddedSize = Math.ceil(size / 512) * 512;
    offset = dataStart + paddedSize;
  }
  return entries;
}

describe('Chromium 68 build and webOS .ipk packaging', () => {
  it('outputs Chromium 68 compatible TV bundle with classic IIFE script', async () => {
    const tvDir = join(process.cwd(), 'dist/tv-app');
    const html = await readFile(join(tvDir, 'index.html'), 'utf8');
    const js = await readFile(join(tvDir, 'app.js'), 'utf8');
    const css = await readFile(join(tvDir, 'styles.css'), 'utf8');

    expect(html).toContain('<script src="./app.js"></script>');
    expect(html).not.toContain('type="module"');

    // IIFE format and no untranspiled optional chaining / nullish coalescing
    expect(/^("use strict";\s*)?(\(\(\)\s*=>\s*\{|\(function\()/.test(js.trim())).toBe(true);
    expect(js).not.toContain('?.');
    expect(js).not.toContain('??');

    // Chromium 68 CSS restrictions & zero real-time blur on TV GPU
    expect(css).not.toMatch(/backdrop-filter\s*:/i);
    expect(css).not.toMatch(/filter\s*:\s*blur\(/i);
    expect(css).not.toMatch(/aspect-ratio\s*:/i);
    expect(css).not.toMatch(/(?<!grid-)gap\s*:/i);
    expect(css).toContain('grid-gap:');

    // Split compact edge-hugging overlay: transparent container, independent opposite corner pills
    const overlayBlock = css.match(/\.info-overlay\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(overlayBlock).not.toMatch(/background-color\s*:/i);
    expect(css).toContain('.info-overlay.corner-bl .info-clock');
    expect(css).toContain('.info-overlay.corner-bl .info-meta');
    expect(css).toContain('.info-overlay.corner-br .info-clock');
    expect(css).toContain('.info-overlay.corner-br .info-meta');
  });

  it('produces a valid GNU ar webOS .ipk containing appinfo.json, app files, and PNG icons', async () => {
    const ipkPath = join(process.cwd(), 'dist/com.lgslideshow.app_1.0.0_all.ipk');
    const ipkBuf = await readFile(ipkPath);
    const arEntries = parseArArchive(ipkBuf);

    expect(arEntries.get('debian-binary')?.toString('ascii')).toBe('2.0\n');
    expect(arEntries.has('control.tar.gz')).toBe(true);
    expect(arEntries.has('data.tar.gz')).toBe(true);

    const controlFiles = parseTarArchive(gunzipSync(arEntries.get('control.tar.gz')!));
    const controlText = controlFiles.get('./control')?.toString('utf8') ?? '';
    expect(controlText).toContain('Package: com.lgslideshow.app');
    expect(controlText).toContain('Architecture: all');

    const dataFiles = parseTarArchive(gunzipSync(arEntries.get('data.tar.gz')!));
    const base = './usr/palm/applications/com.lgslideshow.app';

    const appInfoRaw = dataFiles.get(`${base}/appinfo.json`)?.toString('utf8');
    expect(appInfoRaw).toBeDefined();
    const appInfo = JSON.parse(appInfoRaw!) as {
      id: string;
      main: string;
      disableBackHistoryAPI: boolean;
      iconColor?: string;
      splashBackground?: string;
    };
    expect(appInfo.id).toBe('com.lgslideshow.app');
    expect(appInfo.main).toBe('index.html');
    expect(appInfo.disableBackHistoryAPI).toBe(true);
    expect(appInfo.iconColor).toBe('#A50034');
    expect(appInfo.splashBackground).toBe('splashBackground.png');

    expect(dataFiles.has(`${base}/index.html`)).toBe(true);
    expect(dataFiles.has(`${base}/styles.css`)).toBe(true);
    expect(dataFiles.has(`${base}/app.js`)).toBe(true);

    const icon = dataFiles.get(`${base}/icon.png`);
    const largeIcon = dataFiles.get(`${base}/largeIcon.png`);
    const splash = dataFiles.get(`${base}/splashBackground.png`);
    expect(icon).toBeDefined();
    expect(largeIcon).toBeDefined();
    expect(splash).toBeDefined();

    const iconInfo = parsePngInfo(icon!);
    expect(iconInfo.width).toBe(80);
    expect(iconInfo.height).toBe(80);
    expect(iconInfo.colorType).toBe(6);
    expect(iconInfo.cornerAlphas).toEqual([0, 0, 0, 0]);
    expect(iconInfo.hasOpaqueWhitePixel).toBe(true);

    const largeIconInfo = parsePngInfo(largeIcon!);
    expect(largeIconInfo.width).toBe(130);
    expect(largeIconInfo.height).toBe(130);
    expect(largeIconInfo.colorType).toBe(6);
    expect(largeIconInfo.cornerAlphas).toEqual([0, 0, 0, 0]);

    const splashInfo = parsePngInfo(splash!);
    expect(splashInfo.width).toBe(1920);
    expect(splashInfo.height).toBe(1080);

    // /config mobile UI carries matching favicon and logo SVG assets
    const mobileDir = join(process.cwd(), 'dist/mobile-ui');
    const mobileHtml = await readFile(join(mobileDir, 'index.html'), 'utf8');
    expect(mobileHtml).toContain('href="/config/favicon.svg"');
    expect(mobileHtml).toContain('src="/config/logo.svg"');
    expect(await readFile(join(mobileDir, 'favicon.svg'), 'utf8')).toContain('<svg');
    expect(await readFile(join(mobileDir, 'logo.svg'), 'utf8')).toContain('<svg');
  });
});
