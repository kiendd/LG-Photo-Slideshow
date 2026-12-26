import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const distDir = join(root, 'dist');

async function main() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(join(distDir, 'server'), { recursive: true });
  await mkdir(join(distDir, 'tv-app'), { recursive: true });
  await mkdir(join(distDir, 'mobile-ui'), { recursive: true });

  // Companion server (Node ESM)
  await build({
    entryPoints: [join(root, 'server/src/index.ts')],
    outfile: join(distDir, 'server/index.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    packages: 'external',
    sourcemap: true
  });

  // TV app (IIFE targeting Chromium 68 on LG UN7350PTD / webOS 5.0)
  await build({
    entryPoints: [join(root, 'tv-app/src/main.ts')],
    outfile: join(distDir, 'tv-app/app.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome68',
    minify: true,
    sourcemap: false
  });
  await cp(join(root, 'tv-app/public'), join(distDir, 'tv-app'), { recursive: true });

  // Mobile config UI (served at /config)
  await build({
    entryPoints: [join(root, 'mobile-ui/src/main.ts')],
    outfile: join(distDir, 'mobile-ui/app.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2018',
    minify: true,
    sourcemap: false
  });
  await cp(join(root, 'mobile-ui/public'), join(distDir, 'mobile-ui'), { recursive: true });
  await cp(join(root, 'assets/brand/favicon.svg'), join(distDir, 'mobile-ui/favicon.svg'));
  await cp(join(root, 'assets/brand/logo.svg'), join(distDir, 'mobile-ui/logo.svg'));

  console.log('Build complete: dist/server, dist/tv-app, dist/mobile-ui');
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
