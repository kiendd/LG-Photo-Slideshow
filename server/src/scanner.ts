import { createHash } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { basename, extname, join, posix } from 'node:path';
import type { FolderInfo, PhotoItem } from '../../shared/types.js';
import { parseImageMetadata } from './exif.js';

export interface ScanOptions {
  selectedFolders?: string[];
  includeSubfolders?: boolean;
  onWarn?: (message: string) => void;
}

export interface ScanResult {
  photos: PhotoItem[];
  allPhotos: PhotoItem[];
  folders: FolderInfo[];
  dirPaths: string[];
  skippedCount: number;
}

const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const IGNORED_DIRS = new Set([
  '@eaDir',
  'System Volume Information',
  '$RECYCLE.BIN',
  '__MACOSX'
]);

function makePhotoId(relPath: string): string {
  return createHash('sha1').update(relPath).digest('hex').slice(0, 16);
}

function normalizeFolder(raw: string): string {
  return raw.replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
}

function isIncludedByFilter(
  folder: string,
  selectedFolders: string[],
  includeSubfolders: boolean
): boolean {
  if (selectedFolders.length === 0) {
    return includeSubfolders ? true : folder === '';
  }
  for (const selected of selectedFolders) {
    if (folder === selected) return true;
    if (includeSubfolders && folder.startsWith(`${selected}/`)) return true;
  }
  return false;
}

export async function scanUsbDirectory(
  usbRoot: string,
  options: ScanOptions = {}
): Promise<ScanResult> {
  const includeSubfolders = options.includeSubfolders ?? true;
  const selectedFolders = (options.selectedFolders ?? []).map(normalizeFolder).filter(Boolean);
  const onWarn = options.onWarn ?? ((msg: string) => console.warn(msg));

  const allPhotos: PhotoItem[] = [];
  const folderDirectCounts = new Map<string, number>();
  const discoveredFolders = new Set<string>();
  const dirPaths: string[] = [];
  let skippedCount = 0;

  async function walk(absDir: string, relDir: string): Promise<void> {
    dirPaths.push(absDir);
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch (err) {
      onWarn(`Cannot read directory ${relDir || '/'}: ${String(err)}`);
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;

      const entryAbs = join(absDir, entry.name);
      const entryRel = relDir ? posix.join(relDir, entry.name) : entry.name;

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        discoveredFolders.add(entryRel);
        if (!folderDirectCounts.has(entryRel)) {
          folderDirectCounts.set(entryRel, 0);
        }
        await walk(entryAbs, entryRel);
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

      try {
        const [info, meta] = await Promise.all([stat(entryAbs), parseImageMetadata(entryAbs)]);
        if (!meta) {
          skippedCount += 1;
          onWarn(`Skipping unreadable or corrupt image: ${entryRel}`);
          continue;
        }
        const album = relDir ? basename(relDir) : 'Root';
        allPhotos.push({
          id: makePhotoId(entryRel),
          relPath: entryRel,
          filename: entry.name,
          folder: relDir,
          album,
          width: meta.width,
          height: meta.height,
          orientation: meta.orientation,
          exifOrientation: meta.exifOrientation,
          takenAt: meta.takenAt,
          ...(meta.gps ? { gps: meta.gps } : {}),
          mtimeMs: info.mtimeMs,
          sizeBytes: info.size
        });
        if (relDir) {
          folderDirectCounts.set(relDir, (folderDirectCounts.get(relDir) ?? 0) + 1);
        }
      } catch (err) {
        skippedCount += 1;
        onWarn(`Skipping image due to read error (${entryRel}): ${String(err)}`);
      }
    }
  }

  await walk(usbRoot, '');

  const sortedFolderPaths = Array.from(discoveredFolders).sort((a, b) => a.localeCompare(b));
  const folders: FolderInfo[] = sortedFolderPaths.map((path) => {
    const photoCount = folderDirectCounts.get(path) ?? 0;
    let totalPhotoCount = photoCount;
    for (const [otherPath, count] of folderDirectCounts.entries()) {
      if (otherPath.startsWith(`${path}/`)) {
        totalPhotoCount += count;
      }
    }
    return {
      path,
      name: posix.basename(path),
      photoCount,
      totalPhotoCount
    };
  });

  const photos = allPhotos.filter((p) =>
    isIncludedByFilter(p.folder, selectedFolders, includeSubfolders)
  );

  return {
    photos,
    allPhotos,
    folders,
    dirPaths,
    skippedCount
  };
}
