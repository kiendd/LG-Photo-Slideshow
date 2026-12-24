import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type {
  ImageResolution,
  ImageVariant,
  PhotoItem,
  PlannedSlideFrame,
  Settings,
  SourceStatus
} from '../../shared/types.js';
import type { SseHub } from './events.js';
import type { LocationResolver } from './geocoder.js';
import { planSlideFrames } from './layout-planner.js';
import { generateQrSvg, getLanIpv4Addresses } from './network.js';
import { CorruptImageError, type ImageResizer, type ResizePriority } from './resizer.js';
import type { CachePrewarmer } from './prewarmer.js';
import type { SettingsStore } from './settings-store.js';
import type { LibrarySnapshot, UsbWatcher } from './watcher.js';

export interface AppServerDeps {
  watcher: UsbWatcher;
  settingsStore: SettingsStore;
  resizer: ImageResizer;
  sseHub: SseHub;
  prewarmer?: CachePrewarmer;
  locationResolver?: LocationResolver;
  tvDistDir: string;
  mobileDistDir: string;
  publicBaseUrl?: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

export function filterPhotosBySettings(
  photos: PhotoItem[],
  settings: Pick<Settings, 'folders' | 'includeSubfolders'>
): PhotoItem[] {
  const { folders, includeSubfolders } = settings;
  return photos.filter((photo) => {
    if (folders.length === 0) {
      return includeSubfolders ? true : photo.folder === '';
    }
    for (const selected of folders) {
      if (photo.folder === selected) return true;
      if (includeSubfolders && photo.folder.startsWith(`${selected}/`)) return true;
    }
    return false;
  });
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  setCorsHeaders(res);
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<unknown> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        rejectBody(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolveBody(text ? JSON.parse(text) : {});
      } catch {
        rejectBody(new Error('Invalid JSON body'));
      }
    });
    req.on('error', rejectBody);
  });
}

function safeJoin(baseDir: string, relPath: string): string | null {
  const resolvedBase = resolve(baseDir);
  const cleaned = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = resolve(resolvedBase, cleaned);
  if (full !== resolvedBase && !full.startsWith(resolvedBase + sep)) {
    return null;
  }
  return full;
}

async function serveStaticFile(
  res: ServerResponse,
  baseDir: string,
  relPath: string
): Promise<boolean> {
  const targetRel = relPath === '' || relPath === '/' ? 'index.html' : relPath.replace(/^\/+/, '');
  const filePath = safeJoin(baseDir, targetRel);
  if (!filePath) return false;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return false;
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    createReadStream(filePath).pipe(res);
    return true;
  } catch {
    return false;
  }
}

export function createAppServer(deps: AppServerDeps): Server {
  const {
    watcher,
    settingsStore,
    resizer,
    sseHub,
    prewarmer,
    locationResolver,
    tvDistDir,
    mobileDistDir
  } = deps;

  const enrichPhotos = (photos: PhotoItem[]): PhotoItem[] => {
    if (!locationResolver) return photos;
    return photos.map((p) => locationResolver.enrichPhoto(p));
  };

  const buildStatusPayload = (): SourceStatus => {
    const base = watcher.getStatus();
    if (prewarmer) {
      return { ...base, cacheProgress: prewarmer.getProgress() };
    }
    return base;
  };

  let memoKey = '';
  let memoFrames: PlannedSlideFrame[] = [];
  let memoTotalPhotos = 0;
  let memoRevision = '';
  let shuffleSeq = 0;

  const getPlannedSlides = (reshuffle = false) => {
    const snapshot = watcher.getSnapshot();
    const settings = settingsStore.get();
    const key = [
      snapshot.updatedAt,
      locationResolver ? locationResolver.getRevision() : 0,
      JSON.stringify(settings.folders),
      settings.includeSubfolders ? '1' : '0',
      settings.sortOrder,
      settings.layoutMode,
      settings.maxResolution
    ].join('|');

    if (reshuffle || key !== memoKey) {
      if (reshuffle) shuffleSeq += 1;
      const filtered = enrichPhotos(filterPhotosBySettings(snapshot.photos, settings));
      memoFrames = planSlideFrames(filtered, settings);
      memoTotalPhotos = filtered.length;
      memoKey = key;
      memoRevision = createHash('sha1')
        .update(`${key}#${shuffleSeq}`)
        .digest('hex')
        .slice(0, 12);
    }

    return {
      frames: memoFrames,
      totalPhotos: memoTotalPhotos,
      revision: memoRevision,
      status: buildStatusPayload()
    };
  };

  const onStatus = () => {
    sseHub.broadcast('source:status', buildStatusPayload());
  };
  const onLibrary = (snapshot: LibrarySnapshot) => {
    sseHub.broadcast('library:updated', {
      photoCount: snapshot.photos.length,
      folderCount: snapshot.folders.length,
      updatedAt: snapshot.updatedAt
    });
  };

  watcher.on('status', onStatus);
  watcher.on('library', onLibrary);

  const server = createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const rawUrl = req.url ?? '/';
    const url = new URL(rawUrl, 'http://localhost');
    const pathname = url.pathname;

    if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      if (pathname === '/api/status' && method === 'GET') {
        sendJson(res, 200, buildStatusPayload());
        return;
      }

      if (pathname === '/api/folders' && method === 'GET') {
        const snapshot = watcher.getSnapshot();
        sendJson(res, 200, { folders: snapshot.folders, updatedAt: snapshot.updatedAt });
        return;
      }

      if (pathname === '/api/photos' && method === 'GET') {
        const snapshot = watcher.getSnapshot();
        const settings = settingsStore.get();
        const filtered = enrichPhotos(filterPhotosBySettings(snapshot.photos, settings));
        sendJson(res, 200, {
          photos: filtered,
          totalCount: snapshot.photos.length,
          status: buildStatusPayload()
        });
        return;
      }

      if (pathname === '/api/slides' && method === 'GET') {
        const reshuffle = url.searchParams.get('reshuffle') === '1';
        sendJson(res, 200, getPlannedSlides(reshuffle));
        return;
      }

      if (pathname === '/api/settings' && method === 'GET') {
        sendJson(res, 200, settingsStore.get());
        return;
      }

      if (pathname === '/api/settings' && method === 'PUT') {
        let body: unknown;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON' });
          return;
        }
        const saved = await settingsStore.update(body);
        sseHub.broadcast('settings:updated', saved);
        if (prewarmer) prewarmer.trigger();
        sendJson(res, 200, saved);
        return;
      }

      if (pathname === '/api/events' && method === 'GET') {
        sseHub.addClient(res);
        sseHub.sendTo(res, 'source:status', buildStatusPayload());
        sseHub.sendTo(res, 'settings:updated', settingsStore.get());
        return;
      }

      if (pathname === '/api/qr.svg' && method === 'GET') {
        const hostHeader = req.headers.host;
        const base =
          deps.publicBaseUrl ??
          (hostHeader && !hostHeader.startsWith('localhost')
            ? `http://${hostHeader}`
            : `http://${getLanIpv4Addresses()[0]}:${hostHeader?.split(':')[1] ?? '3456'}`);
        const configUrl = `${base.replace(/\/+$/, '')}/config`;
        const svg = await generateQrSvg(configUrl);
        setCorsHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Config-Url': configUrl
        });
        res.end(svg);
        return;
      }

      if (pathname.startsWith('/api/image/') && method === 'GET') {
        const photoId = decodeURIComponent(pathname.slice('/api/image/'.length));
        const snapshot = watcher.getSnapshot();
        const photo = snapshot.photos.find((p) => p.id === photoId);
        if (!photo) {
          sendJson(res, 404, { error: 'Photo not found' });
          return;
        }

        const maxParam = Number(url.searchParams.get('max'));
        const maxRes: ImageResolution =
          maxParam === 960
            ? 960
            : maxParam === 1280
              ? 1280
              : maxParam === 3840
                ? 3840
                : maxParam === 1920
                  ? 1920
                  : settingsStore.get().maxResolution;
        const variantParam = url.searchParams.get('variant');
        const variant: ImageVariant = variantParam === 'blur' ? 'blur' : 'photo';
        const usbRoot = watcher.getStatus().usbRoot;
        const srcPath = safeJoin(usbRoot, photo.relPath);
        if (!srcPath) {
          sendJson(res, 400, { error: 'Invalid photo path' });
          return;
        }

        try {
          const priorityParam = url.searchParams.get('priority');
          const priority: ResizePriority = priorityParam === 'low' ? 'low' : 'high';
          const cacheKeyBase = `${photo.id}:${Math.floor(photo.mtimeMs)}:${photo.sizeBytes}`;
          const cachedPath = await resizer.getOrCreate(
            cacheKeyBase,
            srcPath,
            maxRes,
            photo.exifOrientation,
            priority,
            variant
          );
          setCorsHeaders(res);
          res.writeHead(200, {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'public, max-age=86400'
          });
          createReadStream(cachedPath).pipe(res);
        } catch (err) {
          if (err instanceof CorruptImageError) {
            sendJson(res, 422, { error: 'Image could not be decoded' });
            return;
          }
          throw err;
        }
        return;
      }

      // Mobile config UI
      if (pathname === '/config' || pathname.startsWith('/config/')) {
        const subPath = pathname.slice('/config'.length);
        const served = await serveStaticFile(res, mobileDistDir, subPath);
        if (served) return;
        const fallback = await serveStaticFile(res, mobileDistDir, 'index.html');
        if (fallback) return;
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Mobile UI not built');
        return;
      }

      // TV app (served at / as browser fallback)
      const servedTv = await serveStaticFile(res, tvDistDir, pathname);
      if (servedTv) return;
      if (pathname === '/' || !extname(pathname)) {
        const fallbackTv = await serveStaticFile(res, tvDistDir, 'index.html');
        if (fallbackTv) return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      console.error('Server error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error' });
      } else {
        res.end();
      }
    }
  });

  server.on('close', () => {
    watcher.off('status', onStatus);
    watcher.off('library', onLibrary);
  });

  return server;
}
