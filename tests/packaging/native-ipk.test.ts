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
    const dataStart = offset + 60;
    const dataEnd = dataStart + size;
    entries.set(name, buf.subarray(dataStart, dataEnd));
    offset = dataEnd + (size % 2);
  }
  return entries;
}

function parseTarEntries(buf: Buffer): Map<string, { mode: number; data: Buffer }> {
  const entries = new Map<string, { mode: number; data: Buffer }>();
  let offset = 0;
  while (offset + 512 <= buf.length) {
    const header = buf.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const modeOctal = header.subarray(100, 108).toString('ascii').replace(/\0.*$/, '').trim();
    const mode = modeOctal ? parseInt(modeOctal, 8) : 0;
    const sizeOctal = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = sizeOctal ? parseInt(sizeOctal, 8) : 0;
    const typeFlag = header[156];

    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (typeFlag === 0 || typeFlag === 48) {
      entries.set(fullName, { mode, data: buf.subarray(dataStart, dataEnd) });
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

describe('native ARMv7 webOS .ipk packaging', () => {
  it('produces a valid GNU ar native .ipk with executable ARM ELF binary, font, and icons', async () => {
    const ipkPath = join(process.cwd(), 'dist/com.lgslideshow.app_2.0.0_arm.ipk');
    const ipkBuf = await readFile(ipkPath);
    const arEntries = parseArArchive(ipkBuf);

    expect(arEntries.get('debian-binary')?.toString('ascii')).toBe('2.0\n');
    const controlFiles = parseTarEntries(gunzipSync(arEntries.get('control.tar.gz')!));
    const controlText = controlFiles.get('./control')?.data.toString('utf8') ?? '';
    expect(controlText).toContain('Package: com.lgslideshow.app');
    expect(controlText).toContain('Version: 2.0.0');
    expect(controlText).toContain('Architecture: arm');

    const dataFiles = parseTarEntries(gunzipSync(arEntries.get('data.tar.gz')!));
    const base = './usr/palm/applications/com.lgslideshow.app';

    const appInfo = JSON.parse(dataFiles.get(`${base}/appinfo.json`)!.data.toString('utf8')) as {
      id: string;
      type: string;
      main: string;
      version: string;
    };
    expect(appInfo.id).toBe('com.lgslideshow.app');
    expect(appInfo.type).toBe('native');
    expect(appInfo.main).toBe('lg-slideshow');
    expect(appInfo.version).toBe('2.0.0');

    const binEntry = dataFiles.get(`${base}/lg-slideshow`);
    expect(binEntry).toBeDefined();
    expect(binEntry!.mode & 0o111).toBe(0o111); // executable 0755
    const elf = binEntry!.data;
    expect(elf.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))).toBe(true);
    expect(elf[4]).toBe(1); // ELF32
    expect(elf[5]).toBe(1); // little-endian
    expect(elf.readUInt16LE(18)).toBe(40); // EM_ARM

    const fontEntry = dataFiles.get(`${base}/assets/font.ttf`);
    expect(fontEntry).toBeDefined();
    expect(fontEntry!.data.length).toBeGreaterThan(50000);
    expect(fontEntry!.data.subarray(0, 4).equals(Buffer.from([0x00, 0x01, 0x00, 0x00]))).toBe(true);

    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(dataFiles.get(`${base}/icon.png`)?.data.subarray(0, 8).equals(pngSig)).toBe(true);
    expect(dataFiles.get(`${base}/largeIcon.png`)?.data.subarray(0, 8).equals(pngSig)).toBe(true);

    // Ensure zero stray .so libraries were bundled under lib/
    const libFiles = Array.from(dataFiles.keys())
      .filter((k) => k.startsWith(`${base}/lib/`))
      .map((k) => k.slice(`${base}/lib/`.length));
    expect(libFiles).toEqual(['libSDL2-2.0.so.0']);
  });
});
