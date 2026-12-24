import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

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
    };
    expect(appInfo.id).toBe('com.lgslideshow.app');
    expect(appInfo.main).toBe('index.html');
    expect(appInfo.disableBackHistoryAPI).toBe(true);

    expect(dataFiles.has(`${base}/index.html`)).toBe(true);
    expect(dataFiles.has(`${base}/styles.css`)).toBe(true);
    expect(dataFiles.has(`${base}/app.js`)).toBe(true);

    const icon = dataFiles.get(`${base}/icon.png`);
    const largeIcon = dataFiles.get(`${base}/largeIcon.png`);
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(icon?.subarray(0, 8).equals(pngSig)).toBe(true);
    expect(largeIcon?.subarray(0, 8).equals(pngSig)).toBe(true);
  });
});
