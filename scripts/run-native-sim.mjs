import { spawnSync, spawn } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const srcDir = join(root, 'tv-native');
const buildDir = join(srcDir, 'build-mac');
const binPath = join(buildDir, 'lg-slideshow');

function run(cmd, args) {
  const res = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

run('cmake', ['-S', srcDir, '-B', buildDir, '-DBUILD_TV_APP=ON']);
run('cmake', ['--build', buildDir]);

const forwardArgs = process.argv.slice(2);
console.log(`Launching macOS TV simulator: ${binPath} ${forwardArgs.join(' ')}`);
const child = spawn(binPath, forwardArgs, { cwd: srcDir, stdio: 'inherit' });
child.on('exit', (code) => {
  process.exit(code ?? 0);
});
