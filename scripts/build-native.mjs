import { execFileSync } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const IMAGE_TAG = 'lg-slideshow-webos-native:builder';

async function main() {
  const root = process.cwd();
  const outDir = join(root, 'dist', 'tv-native');
  const nativeSrcDir = join(root, 'tv-native');

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  console.log('Building ARMv7 webOS native binary inside Docker...');
  execFileSync('docker', ['build', '--platform', 'linux/arm64', '-t', IMAGE_TAG, nativeSrcDir], {
    stdio: 'inherit'
  });

  const cid = execFileSync('docker', ['create', IMAGE_TAG], { encoding: 'utf8' }).trim();
  try {
    execFileSync('docker', ['cp', `${cid}:/out/lg-slideshow`, join(outDir, 'lg-slideshow')], {
      stdio: 'inherit'
    });
    execFileSync('docker', ['cp', `${cid}:/out/lib`, join(outDir, 'lib')], {
      stdio: 'inherit'
    });
  } finally {
    execFileSync('docker', ['rm', '-f', cid], { stdio: 'ignore' });
  }

  console.log(`Built native ARMv7 artifacts at: ${outDir}`);
}

main().catch((err) => {
  console.error('Native build failed:', err);
  process.exit(1);
});
