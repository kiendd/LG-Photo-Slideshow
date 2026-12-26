import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

function writeOctal(buf, offset, length, value) {
  const str = value.toString(8).padStart(length - 1, '0') + '\0';
  buf.write(str.slice(0, length), offset, 'ascii');
}

function tarHeader(name, size, mode, typeFlag) {
  const header = Buffer.alloc(512, 0);
  const nameBuf = Buffer.from(name, 'utf8');
  if (nameBuf.length <= 100) {
    nameBuf.copy(header, 0);
  } else {
    const splitIdx = name.lastIndexOf('/');
    Buffer.from(name.slice(splitIdx + 1), 'utf8').copy(header, 0);
    Buffer.from(name.slice(0, splitIdx), 'utf8').copy(header, 345);
  }
  writeOctal(header, 100, 8, mode);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, size);
  writeOctal(header, 136, 12, Math.floor(Date.now() / 1000));
  header.fill(0x20, 148, 156);
  header.write(typeFlag, 156, 'ascii');
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return header;
}

function buildTarGz(entries) {
  const chunks = [];
  for (const entry of entries) {
    if (entry.type === 'dir') {
      chunks.push(tarHeader(entry.name, 0, 0o755, '5'));
    } else {
      const data = entry.data;
      const mode = entry.mode ?? 0o644;
      chunks.push(tarHeader(entry.name, data.length, mode, '0'));
      chunks.push(data);
      const rem = data.length % 512;
      if (rem !== 0) {
        chunks.push(Buffer.alloc(512 - rem, 0));
      }
    }
  }
  chunks.push(Buffer.alloc(1024, 0));
  return gzipSync(Buffer.concat(chunks));
}

function buildAr(entries) {
  const parts = [Buffer.from('!<arch>\n', 'ascii')];
  const mtime = Math.floor(Date.now() / 1000);
  for (const entry of entries) {
    const header = Buffer.alloc(60, 0x20);
    header.write(entry.name.padEnd(16, ' ').slice(0, 16), 0, 'ascii');
    header.write(String(mtime).padEnd(12, ' ').slice(0, 12), 16, 'ascii');
    header.write('0'.padEnd(6, ' '), 28, 'ascii');
    header.write('0'.padEnd(6, ' '), 34, 'ascii');
    header.write('100644'.padEnd(8, ' '), 40, 'ascii');
    header.write(String(entry.data.length).padEnd(10, ' ').slice(0, 10), 48, 'ascii');
    header.write('`\n', 58, 'ascii');
    parts.push(header);
    parts.push(entry.data);
    if (entry.data.length % 2 === 1) {
      parts.push(Buffer.from('\n', 'ascii'));
    }
  }
  return Buffer.concat(parts);
}

async function main() {
  const root = process.cwd();
  const distDir = join(root, 'dist');
  const nativeDistDir = join(distDir, 'tv-native');
  await mkdir(distDir, { recursive: true });

  const appInfoBuf = await readFile(join(root, 'tv-native/webos/appinfo.json'));
  const appInfo = JSON.parse(appInfoBuf.toString('utf8'));
  const appId = appInfo.id;
  const version = appInfo.version;

  const binBuf = await readFile(join(nativeDistDir, 'lg-slideshow'));
  const fontBuf = await readFile(join(root, 'tv-native/assets/font.ttf'));
  const brandDir = join(root, 'assets/brand');
  const iconPng = await readFile(join(brandDir, 'icon.png'));
  const largeIconPng = await readFile(join(brandDir, 'largeIcon.png'));
  const splashPng = await readFile(join(brandDir, 'splashBackground.png'));

  const debianBinary = Buffer.from('2.0\n', 'ascii');
  const controlContent = [
    `Package: ${appId}`,
    `Version: ${version}`,
    'Section: misc',
    'Priority: optional',
    'Architecture: arm',
    'Maintainer: LG Slideshow',
    'Description: Native 60fps OpenGL ES photo slideshow for LG webOS 5.0',
    ''
  ].join('\n');

  const controlTarGz = buildTarGz([
    { name: './control', type: 'file', data: Buffer.from(controlContent, 'utf8') }
  ]);

  const base = `./usr/palm/applications/${appId}`;
  const dataEntries = [
    { name: './usr/', type: 'dir' },
    { name: './usr/palm/', type: 'dir' },
    { name: './usr/palm/applications/', type: 'dir' },
    { name: `${base}/`, type: 'dir' },
    { name: `${base}/appinfo.json`, type: 'file', data: appInfoBuf, mode: 0o644 },
    { name: `${base}/lg-slideshow`, type: 'file', data: binBuf, mode: 0o755 },
    { name: `${base}/icon.png`, type: 'file', data: iconPng, mode: 0o644 },
    { name: `${base}/largeIcon.png`, type: 'file', data: largeIconPng, mode: 0o644 },
    { name: `${base}/splashBackground.png`, type: 'file', data: splashPng, mode: 0o644 },
    { name: `${base}/assets/`, type: 'dir' },
    { name: `${base}/assets/font.ttf`, type: 'file', data: fontBuf, mode: 0o644 }
  ];

  // Include bundled shared libs (e.g. libSDL2-2.0.so.0)
  const libDir = join(nativeDistDir, 'lib');
  try {
    const libs = await readdir(libDir);
    if (libs.length > 0) {
      dataEntries.push({ name: `${base}/lib/`, type: 'dir' });
      for (const libName of libs.sort()) {
        const libData = await readFile(join(libDir, libName));
        dataEntries.push({
          name: `${base}/lib/${libName}`,
          type: 'file',
          data: libData,
          mode: 0o755
        });
      }
    }
  } catch {
    // No bundled libs
  }

  const dataTarGz = buildTarGz(dataEntries);
  const ipkBuf = buildAr([
    { name: 'debian-binary', data: debianBinary },
    { name: 'control.tar.gz', data: controlTarGz },
    { name: 'data.tar.gz', data: dataTarGz }
  ]);

  const outPath = join(distDir, `${appId}_${version}_arm.ipk`);
  await writeFile(outPath, ipkBuf);
  console.log(`Packaged native webOS IPK: ${outPath} (${ipkBuf.length} bytes)`);
}

main().catch((err) => {
  console.error('Native IPK packaging failed:', err);
  process.exit(1);
});
