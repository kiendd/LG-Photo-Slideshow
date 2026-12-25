import { createHash } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { basename, extname, join, posix } from 'node:path';
import type { FolderInfo, MusicTrack, PhotoItem } from '../../shared/types.js';
import { parseImageMetadata } from './exif.js';
import {
  MAX_LIVE_PHOTO_DURATION_SEC,
  MIN_LIVE_PHOTO_DURATION_SEC,
  probeMovDurationSec
} from './live-photo.js';

export type MusicRootMode = 'music-dir' | 'usb-wide' | 'none';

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
  photoRoot: string;
  musicRoot: string | null;
  musicRootMode: MusicRootMode;
  musicTracks: MusicTrack[];
}

const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const MP3_EXTENSION = '.mp3';
const MOV_EXTENSION = '.mov';
const IGNORED_DIRS = new Set([
  '@eaDir',
  'System Volume Information',
  '$RECYCLE.BIN',
  '__MACOSX'
]);

function makePhotoId(relPath: string): string {
  return createHash('sha1').update(relPath).digest('hex').slice(0, 16);
}

function makeMusicId(relPath: string): string {
  return createHash('sha1').update(`music:${relPath}`).digest('hex').slice(0, 16);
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

async function dirContainsAnySupportedImage(absDir: string): Promise<boolean> {
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch {
    return false;
  }
  const subdirs: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isFile() && SUPPORTED_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      return true;
    }
    if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
      subdirs.push(join(absDir, entry.name));
    }
  }
  for (const sub of subdirs) {
    if (await dirContainsAnySupportedImage(sub)) return true;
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

  const dirPaths: string[] = [];
  let topDirents;
  try {
    topDirents = await readdir(usbRoot, { withFileTypes: true });
  } catch (err) {
    onWarn(`Cannot read directory /: ${String(err)}`);
    return {
      photos: [],
      allPhotos: [],
      folders: [],
      dirPaths: [usbRoot],
      skippedCount: 0,
      photoRoot: usbRoot,
      musicRoot: null,
      musicRootMode: 'none',
      musicTracks: []
    };
  }
  topDirents.sort((a, b) => a.name.localeCompare(b.name));

  let musicDirName: string | null = null;
  let photoDirName: string | null = null;
  let hasLooseRootPhoto = false;
  const otherTopDirs: string[] = [];

  for (const entry of topDirents) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const lower = entry.name.toLowerCase();
      if (!musicDirName && lower === 'music') {
        musicDirName = entry.name;
      } else if (!photoDirName && (lower === 'photo' || lower === 'photos')) {
        photoDirName = entry.name;
      } else {
        otherTopDirs.push(entry.name);
      }
    } else if (entry.isFile() && SUPPORTED_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      hasLooseRootPhoto = true;
    }
  }

  // Decide smart photoRoot: use photo/ or photos/ when it holds images and no images sit outside it (besides music/)
  let photoRoot = usbRoot;
  let excludeTopMusicDir = false;
  if (photoDirName && !hasLooseRootPhoto) {
    let hasOtherPhotoDir = false;
    for (const dirName of otherTopDirs) {
      if (await dirContainsAnySupportedImage(join(usbRoot, dirName))) {
        hasOtherPhotoDir = true;
        break;
      }
    }
    if (!hasOtherPhotoDir && (await dirContainsAnySupportedImage(join(usbRoot, photoDirName)))) {
      photoRoot = join(usbRoot, photoDirName);
    } else {
      excludeTopMusicDir = musicDirName !== null;
    }
  } else {
    excludeTopMusicDir = musicDirName !== null;
  }

  const allPhotos: PhotoItem[] = [];
  const folderDirectCounts = new Map<string, number>();
  const discoveredFolders = new Set<string>();
  let skippedCount = 0;

  async function walkPhotos(absDir: string, relDir: string, isRoot: boolean): Promise<void> {
    dirPaths.push(absDir);
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch (err) {
      onWarn(`Cannot read directory ${relDir || '/'}: ${String(err)}`);
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    const movByStem = new Map<string, { name: string; absPath: string; relPath: string }>();
    for (const entry of entries) {
      if (entry.name.startsWith('.') || !entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (ext === MOV_EXTENSION) {
        const stem = basename(entry.name, extname(entry.name)).toLowerCase();
        const rel = relDir ? posix.join(relDir, entry.name) : entry.name;
        if (!movByStem.has(stem)) {
          movByStem.set(stem, { name: entry.name, absPath: join(absDir, entry.name), relPath: rel });
        }
      }
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;

      const entryAbs = join(absDir, entry.name);
      const entryRel = relDir ? posix.join(relDir, entry.name) : entry.name;

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (isRoot && excludeTopMusicDir && musicDirName && entry.name === musicDirName) {
          continue;
        }
        discoveredFolders.add(entryRel);
        if (!folderDirectCounts.has(entryRel)) {
          folderDirectCounts.set(entryRel, 0);
        }
        await walkPhotos(entryAbs, entryRel, false);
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

        let livePhoto: PhotoItem['livePhoto'];
        const stem = basename(entry.name, extname(entry.name)).toLowerCase();
        const movCandidate = movByStem.get(stem);
        if (movCandidate) {
          const durationSec = await probeMovDurationSec(movCandidate.absPath);
          if (
            durationSec !== null &&
            durationSec >= MIN_LIVE_PHOTO_DURATION_SEC &&
            durationSec <= MAX_LIVE_PHOTO_DURATION_SEC
          ) {
            try {
              const movStat = await stat(movCandidate.absPath);
              if (movStat.isFile() && movStat.size > 0) {
                livePhoto = {
                  relPath: movCandidate.relPath,
                  durationSec: Math.round(durationSec * 100) / 100,
                  mtimeMs: movStat.mtimeMs,
                  sizeBytes: movStat.size
                };
              }
            } catch {
              // Ignore disappearing MOV sidecar
            }
          }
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
          ...(livePhoto ? { livePhoto } : {}),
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

  // Always watch usbRoot itself when photoRoot is a nested photo/ folder
  if (photoRoot !== usbRoot) {
    dirPaths.push(usbRoot);
  }
  await walkPhotos(photoRoot, '', true);

  // Scan MP3 background music (prefer music/ folder if present; otherwise scan usbRoot)
  const musicTracks: MusicTrack[] = [];
  const musicRoot = musicDirName ? join(usbRoot, musicDirName) : usbRoot;
  const watchMusicDirs = musicDirName !== null || photoRoot !== usbRoot;

  async function walkMusic(absDir: string, relDir: string): Promise<void> {
    if (watchMusicDirs && !dirPaths.includes(absDir)) {
      dirPaths.push(absDir);
    }
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch (err) {
      onWarn(`Cannot read music directory ${relDir || '/'}: ${String(err)}`);
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const entryAbs = join(absDir, entry.name);
      const entryRel = relDir ? posix.join(relDir, entry.name) : entry.name;

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        await walkMusic(entryAbs, entryRel);
        continue;
      }

      if (!entry.isFile()) continue;
      if (extname(entry.name).toLowerCase() !== MP3_EXTENSION) continue;

      try {
        const info = await stat(entryAbs);
        if (!info.isFile() || info.size <= 0) continue;
        musicTracks.push({
          id: makeMusicId(entryRel),
          relPath: entryRel,
          filename: entry.name,
          title: basename(entry.name, extname(entry.name)),
          sizeBytes: info.size,
          mtimeMs: info.mtimeMs
        });
      } catch {
        // Ignore unreadable MP3 file
      }
    }
  }

  await walkMusic(musicRoot, '');
  musicTracks.sort((a, b) => a.relPath.localeCompare(b.relPath));

  const musicRootMode: MusicRootMode = musicDirName
    ? 'music-dir'
    : musicTracks.length > 0
      ? 'usb-wide'
      : 'none';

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
    skippedCount,
    photoRoot,
    musicRoot: musicRootMode === 'none' ? null : musicRoot,
    musicRootMode,
    musicTracks
  };
}
