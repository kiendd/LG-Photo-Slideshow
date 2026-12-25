import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const IGNORED_DIRS = new Set([
  '@eaDir',
  'System Volume Information',
  '$RECYCLE.BIN',
  '__MACOSX',
  'lost+found'
]);
const MACOS_SYSTEM_VOLUMES = new Set([
  'Macintosh HD',
  'Macintosh HD - Data',
  'Preboot',
  'Recovery',
  'VM',
  'Update',
  'xART',
  'iSCPreboot',
  'Hardware'
]);

export function getDefaultUsbSearchRoots(platform: NodeJS.Platform = process.platform): string[] {
  if (platform === 'darwin') {
    return ['/Volumes'];
  }
  return ['/media/lg-slideshow', '/media', '/run/media', '/mnt'];
}

function isNestedUserMountRoot(rootPath: string): boolean {
  const name = basename(rootPath).toLowerCase();
  return name === 'media';
}

function isIgnoredVolume(name: string, platform: NodeJS.Platform): boolean {
  if (name.startsWith('.') || IGNORED_DIRS.has(name)) return true;
  if (platform === 'darwin' && MACOS_SYSTEM_VOLUMES.has(name)) return true;
  return false;
}

async function isValidDir(absPath: string): Promise<boolean> {
  try {
    const resolved = await realpath(absPath);
    if (resolved === '/') return false;
    const s = await stat(resolved);
    return s.isDirectory();
  } catch {
    return false;
  }
}

export async function hasSupportedPhotos(dirPath: string, maxDepth = 3): Promise<boolean> {
  async function walk(absDir: string, depth: number): Promise<boolean> {
    if (depth > maxDepth) return false;
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch {
      return false;
    }

    const subdirs: string[] = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isFile()) {
        if (SUPPORTED_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
          return true;
        }
      } else if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
        if (depth === 0 && entry.name.toLowerCase() === 'music') {
          continue;
        }
        subdirs.push(join(absDir, entry.name));
      }
    }

    if (depth < maxDepth) {
      for (const sub of subdirs) {
        if (await walk(sub, depth + 1)) return true;
      }
    }
    return false;
  }

  return walk(dirPath, 0);
}

async function hasDirectSupportedPhotos(dirPath: string): Promise<boolean> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries.some(
      (e) => !e.name.startsWith('.') && e.isFile() && SUPPORTED_EXTENSIONS.has(extname(e.name).toLowerCase())
    );
  } catch {
    return false;
  }
}

export async function findMountedUsbCandidates(
  searchRoots?: string[],
  platform: NodeJS.Platform = process.platform
): Promise<string[]> {
  const roots = searchRoots ?? getDefaultUsbSearchRoots(platform);
  const seen = new Set<string>();
  const candidates: string[] = [];

  const pushUnique = async (absPath: string) => {
    if (seen.has(absPath)) return;
    if (!(await isValidDir(absPath))) return;
    seen.add(absPath);
    candidates.push(absPath);
  };

  for (const root of roots) {
    let level1;
    try {
      level1 = await readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    level1.sort((a, b) => a.name.localeCompare(b.name));

    const nestedFirst = isNestedUserMountRoot(root);

    for (const e1 of level1) {
      if (!e1.isDirectory() && !e1.isSymbolicLink()) continue;
      if (isIgnoredVolume(e1.name, platform)) continue;
      const p1 = join(root, e1.name);
      if (!(await isValidDir(p1))) continue;

      if (nestedFirst) {
        // /media/<user>/<drive> or /run/media/<user>/<drive>
        if (await hasDirectSupportedPhotos(p1)) {
          await pushUnique(p1);
          continue;
        }
        let level2;
        try {
          level2 = await readdir(p1, { withFileTypes: true });
          level2.sort((a, b) => a.name.localeCompare(b.name));
          for (const e2 of level2) {
            if (!e2.isDirectory() && !e2.isSymbolicLink()) continue;
            if (isIgnoredVolume(e2.name, platform)) continue;
            await pushUnique(join(p1, e2.name));
          }
        } catch {
          // Ignore unreadable user dir
        }
      } else {
        // /media/lg-slideshow/<dev>, /mnt/<drive>, /Volumes/<drive>
        await pushUnique(p1);
      }
    }
  }

  return candidates;
}

export async function detectUsbPhotoRoot(
  searchRoots?: string[],
  platform: NodeJS.Platform = process.platform
): Promise<string | null> {
  const candidates = await findMountedUsbCandidates(searchRoots, platform);
  for (const candidate of candidates) {
    if (await hasSupportedPhotos(candidate)) {
      return candidate;
    }
  }
  return null;
}
