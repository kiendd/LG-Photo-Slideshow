import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type {
  ImageResolution,
  ImageVariant,
  MusicCommandAction,
  PhotoItem,
  PlannedSlideFrame,
  Settings,
  SourceStatus
} from '../../shared/types.js';
import type { SseHub } from './events.js';
import type { FocalAnalyzer } from './focal-analyzer.js';
import type { LocationResolver } from './geocoder.js';
import { planSlideFrames } from './layout-planner.js';
import {
  CorruptLivePhotoError,
  type LivePhotoProcessor,
  type LivePhotoResolution
} from './live-photo.js';
import { generateQrSvg, getLanIpv4Addresses } from './network.js';
import { CorruptImageError, type ImageResizer, type ResizePriority } from './resizer.js';
import type { CachePrewarmer } from './prewarmer.js';
import { sanitizeDeviceId, type SettingsStore } from './settings-store.js';
import type { LibrarySnapshot, UsbWatcher } from './watcher.js';

export interface AppServerDeps {
  watcher: UsbWatcher;
  settingsStore: SettingsStore;
  resizer: ImageResizer;
  livePhotoProcessor?: LivePhotoProcessor;
  sseHub: SseHub;
  prewarmer?: CachePrewarmer;
  locationResolver?: LocationResolver;
  focalAnalyzer?: FocalAnalyzer;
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
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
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
    livePhotoProcessor,
    sseHub,
    prewarmer,
    locationResolver,
    focalAnalyzer,
    tvDistDir,
    mobileDistDir
  } = deps;

  const enrichPhotos = (photos: PhotoItem[]): PhotoItem[] => {
    const snap = watcher.getSnapshot();
    const photoRoot = snap.photoRoot || '';
    return photos.map((raw) => {
      const withLoc = locationResolver ? locationResolver.enrichPhoto(raw) : raw;
      return focalAnalyzer ? focalAnalyzer.enrichPhoto(withLoc, photoRoot) : withLoc;
    });
  };

  const buildStatusPayload = (): SourceStatus => {
    const base = watcher.getStatus();
    if (prewarmer) {
      return { ...base, cacheProgress: prewarmer.getProgress() };
    }
    return base;
  };

  interface MemoSlideEntry {
    key: string;
    frames: PlannedSlideFrame[];
    totalPhotos: number;
    revision: string;
  }
  const memoByDevice = new Map<string, MemoSlideEntry>();
  let shuffleSeq = 0;

  const extractDevice = (
    req: IncomingMessage,
    url: URL,
    body?: unknown
  ): { deviceId: string; deviceName?: string } => {
    const bodyObj =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const rawId =
      url.searchParams.get('deviceId') ??
      url.searchParams.get('device') ??
      (typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : null) ??
      (bodyObj && typeof bodyObj.deviceId === 'string' ? bodyObj.deviceId : null);
    const rawName =
      url.searchParams.get('deviceName') ??
      (typeof req.headers['x-device-name'] === 'string' ? req.headers['x-device-name'] : null) ??
      (bodyObj && typeof bodyObj.deviceName === 'string' ? bodyObj.deviceName : null);
    return {
      deviceId: sanitizeDeviceId(rawId),
      deviceName: rawName ?? undefined
    };
  };

  const getPlannedSlides = (deviceId: string, reshuffle = false) => {
    const snapshot = watcher.getSnapshot();
    const settings = settingsStore.get(deviceId);
    const key = [
      deviceId,
      snapshot.updatedAt,
      locationResolver ? locationResolver.getRevision() : 0,
      focalAnalyzer ? focalAnalyzer.getRevision() : 0,
      JSON.stringify(settings.folders),
      settings.includeSubfolders ? '1' : '0',
      settings.sortOrder,
      settings.layoutMode,
      settings.smartAutoBalance,
      settings.maxResolution
    ].join('|');

    let entry = memoByDevice.get(deviceId);
    if (reshuffle || !entry || entry.key !== key) {
      if (reshuffle) shuffleSeq += 1;
      const filtered = enrichPhotos(filterPhotosBySettings(snapshot.photos, settings));
      const frames = planSlideFrames(filtered, settings);
      const revision = createHash('sha1')
        .update(`${key}#${shuffleSeq}`)
        .digest('hex')
        .slice(0, 12);
      entry = { key, frames, totalPhotos: filtered.length, revision };
      if (memoByDevice.size >= 16 && !memoByDevice.has(deviceId)) {
        const oldestKey = memoByDevice.keys().next().value;
        if (oldestKey !== undefined) memoByDevice.delete(oldestKey);
      }
      memoByDevice.set(deviceId, entry);
    }

    return {
      frames: entry.frames,
      totalPhotos: entry.totalPhotos,
      revision: entry.revision,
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
  const onMusic = (snapshot: LibrarySnapshot) => {
    sseHub.broadcast('music:updated', {
      trackCount: snapshot.musicTracks.length,
      musicRootMode: snapshot.musicRootMode,
      updatedAt: snapshot.updatedAt
    });
  };

  watcher.on('status', onStatus);
  watcher.on('library', onLibrary);
  watcher.on('music', onMusic);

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

      if (pathname === '/api/devices' && method === 'GET') {
        sendJson(res, 200, { devices: settingsStore.listDevices() });
        return;
      }

      if (pathname === '/api/photos' && method === 'GET') {
        const { deviceId, deviceName } = extractDevice(req, url);
        if (deviceId !== 'default') {
          const changed = await settingsStore.touchDevice(deviceId, deviceName);
          if (changed) sseHub.broadcast('devices:updated', { devices: settingsStore.listDevices() });
        }
        const snapshot = watcher.getSnapshot();
        const settings = settingsStore.get(deviceId);
        const filtered = enrichPhotos(filterPhotosBySettings(snapshot.photos, settings));
        sendJson(res, 200, {
          photos: filtered,
          totalCount: snapshot.photos.length,
          status: buildStatusPayload()
        });
        return;
      }

      if (pathname === '/api/slides' && method === 'GET') {
        const { deviceId, deviceName } = extractDevice(req, url);
        if (deviceId !== 'default') {
          const changed = await settingsStore.touchDevice(deviceId, deviceName);
          if (changed) sseHub.broadcast('devices:updated', { devices: settingsStore.listDevices() });
        }
        const reshuffle = url.searchParams.get('reshuffle') === '1';
        const planned = getPlannedSlides(deviceId, reshuffle);
        if (prewarmer) {
          prewarmer.setDevicePlan(
            deviceId,
            planned.frames,
            settingsStore.get(deviceId).fitMode === 'fit-blur'
          );
        }
        sendJson(res, 200, planned);
        return;
      }

      if (pathname === '/api/settings' && method === 'GET') {
        const { deviceId, deviceName } = extractDevice(req, url);
        if (deviceId !== 'default') {
          const changed = await settingsStore.touchDevice(deviceId, deviceName);
          if (changed) sseHub.broadcast('devices:updated', { devices: settingsStore.listDevices() });
        }
        sendJson(res, 200, settingsStore.getWirePayload(deviceId));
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
        const { deviceId, deviceName } = extractDevice(req, url, body);
        const bodyUpdatedAt =
          typeof body === 'object' && body !== null && 'updatedAt' in body &&
          typeof (body as { updatedAt?: unknown }).updatedAt === 'number'
            ? (body as { updatedAt: number }).updatedAt
            : undefined;
        const { payload, isNewDevice } = await settingsStore.updateForDevice(deviceId, body, {
          deviceName,
          updatedAt: bodyUpdatedAt
        });
        sseHub.broadcast('settings:updated', payload);
        if (isNewDevice) {
          sseHub.broadcast('devices:updated', { devices: settingsStore.listDevices() });
        }
        if (prewarmer) prewarmer.trigger();
        sendJson(res, 200, payload);
        return;
      }

      if (pathname === '/api/settings/reset' && method === 'POST') {
        let body: unknown = {};
        try {
          body = await readJsonBody(req);
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON' });
          return;
        }
        const { deviceId, deviceName } = extractDevice(req, url, body);
        const bodyUpdatedAt =
          typeof body === 'object' && body !== null && 'updatedAt' in body &&
          typeof (body as { updatedAt?: unknown }).updatedAt === 'number'
            ? (body as { updatedAt: number }).updatedAt
            : undefined;
        const { payload, isNewDevice } = await settingsStore.resetForDevice(deviceId, {
          deviceName,
          updatedAt: bodyUpdatedAt
        });
        sseHub.broadcast('settings:updated', payload);
        if (isNewDevice) {
          sseHub.broadcast('devices:updated', { devices: settingsStore.listDevices() });
        }
        if (prewarmer) prewarmer.trigger();
        sendJson(res, 200, payload);
        return;
      }

      if (pathname === '/api/events' && method === 'GET') {
        const { deviceId, deviceName } = extractDevice(req, url);
        if (deviceId !== 'default') {
          const changed = await settingsStore.touchDevice(deviceId, deviceName);
          if (changed) sseHub.broadcast('devices:updated', { devices: settingsStore.listDevices() });
        }
        sseHub.addClient(res);
        sseHub.sendTo(res, 'source:status', buildStatusPayload());
        sseHub.sendTo(res, 'settings:updated', settingsStore.getWirePayload(deviceId));
        return;
      }

      if (pathname === '/api/qr.svg' && method === 'GET') {
        const { deviceId } = extractDevice(req, url);
        const hostHeader = req.headers.host;
        const base =
          deps.publicBaseUrl ??
          (hostHeader && !hostHeader.startsWith('localhost')
            ? `http://${hostHeader}`
            : `http://${getLanIpv4Addresses()[0]}:${hostHeader?.split(':')[1] ?? '3456'}`);
        const baseClean = base.replace(/\/+$/, '');
        const configUrl =
          deviceId !== 'default'
            ? `${baseClean}/config?device=${encodeURIComponent(deviceId)}`
            : `${baseClean}/config`;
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
        const photoRoot = snapshot.photoRoot || watcher.getStatus().usbRoot;
        const srcPath = safeJoin(photoRoot, photo.relPath);
        if (!srcPath) {
          sendJson(res, 400, { error: 'Invalid photo path' });
          return;
        }

        try {
          const priorityParam = url.searchParams.get('priority');
          const priority: ResizePriority = priorityParam === 'low' ? 'low' : 'high';
          if (priority === 'high' && prewarmer) {
            prewarmer.hintActivePhoto(photo.id);
          }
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

      if (pathname.startsWith('/api/live/') && method === 'GET') {
        if (!livePhotoProcessor) {
          sendJson(res, 404, { error: 'Live Photo processor unavailable' });
          return;
        }
        const photoId = decodeURIComponent(pathname.slice('/api/live/'.length));
        const snapshot = watcher.getSnapshot();
        const photo = snapshot.photos.find((p) => p.id === photoId);
        if (!photo || !photo.livePhoto) {
          sendJson(res, 404, { error: 'Live Photo not found' });
          return;
        }
        const photoRoot = snapshot.photoRoot || watcher.getStatus().usbRoot;
        const movPath = safeJoin(photoRoot, photo.livePhoto.relPath);
        if (!movPath) {
          sendJson(res, 400, { error: 'Invalid Live Photo path' });
          return;
        }
        const format = url.searchParams.get('format') === 'mp4' ? 'mp4' : 'lslp';
        const maxParam = Number(url.searchParams.get('max'));
        const maxRes: LivePhotoResolution =
          maxParam === 720 ? 720 : maxParam === 1280 ? 1280 : 960;
        const cacheKeyBase = `${photo.id}:${Math.floor(photo.livePhoto.mtimeMs)}:${photo.livePhoto.sizeBytes}`;

        try {
          const cachedPath =
            format === 'mp4'
              ? await livePhotoProcessor.getOrCreateMp4(cacheKeyBase, movPath, maxRes)
              : await livePhotoProcessor.getOrCreateLslp(cacheKeyBase, movPath, maxRes);
          setCorsHeaders(res);
          res.writeHead(200, {
            'Content-Type': format === 'mp4' ? 'video/mp4' : 'application/octet-stream',
            'Cache-Control': 'public, max-age=86400'
          });
          createReadStream(cachedPath).pipe(res);
        } catch (err) {
          if (err instanceof CorruptLivePhotoError) {
            sendJson(res, 422, { error: 'Live Photo could not be decoded' });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/music' && method === 'GET') {
        const snapshot = watcher.getSnapshot();
        const rev = createHash('sha1')
          .update(
            `${snapshot.musicRootMode}|${snapshot.musicTracks.map((t) => `${t.id}:${t.sizeBytes}:${Math.floor(t.mtimeMs)}`).join(',')}`
          )
          .digest('hex')
          .slice(0, 12);
        sendJson(res, 200, {
          tracks: snapshot.musicTracks,
          totalTracks: snapshot.musicTracks.length,
          musicRootMode: snapshot.musicRootMode,
          revision: rev,
          updatedAt: snapshot.updatedAt
        });
        return;
      }

      if (pathname === '/api/music/command' && method === 'POST') {
        let body: unknown;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON' });
          return;
        }
        const action =
          typeof body === 'object' && body !== null && 'action' in body
            ? (body as { action?: unknown }).action
            : undefined;
        const allowed: ReadonlySet<MusicCommandAction> = new Set(['next', 'prev', 'toggle']);
        if (typeof action !== 'string' || !allowed.has(action as MusicCommandAction)) {
          sendJson(res, 400, { error: 'Invalid music command action' });
          return;
        }
        const { deviceId } = extractDevice(req, url, body);
        const eventPayload: Record<string, unknown> = {
          action,
          issuedAt: new Date().toISOString()
        };
        if (deviceId !== 'default') {
          eventPayload.deviceId = deviceId;
        }
        sseHub.broadcast('music:command', eventPayload);
        sendJson(res, 200, { ok: true, action, ...(deviceId !== 'default' ? { deviceId } : {}) });
        return;
      }

      if (pathname.startsWith('/api/music/') && method === 'GET') {
        const trackId = decodeURIComponent(pathname.slice('/api/music/'.length));
        const snapshot = watcher.getSnapshot();
        const track = snapshot.musicTracks.find((t) => t.id === trackId);
        if (!track || !snapshot.musicRoot) {
          sendJson(res, 404, { error: 'Music track not found' });
          return;
        }
        const trackPath = safeJoin(snapshot.musicRoot, track.relPath);
        if (!trackPath) {
          sendJson(res, 400, { error: 'Invalid track path' });
          return;
        }
        let info;
        try {
          info = await stat(trackPath);
          if (!info.isFile()) {
            sendJson(res, 404, { error: 'Music track not found' });
            return;
          }
        } catch {
          sendJson(res, 404, { error: 'Music track not found' });
          return;
        }
        const total = info.size;
        const rangeHeader = req.headers.range;
        setCorsHeaders(res);
        if (rangeHeader) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
          if (!match) {
            res.writeHead(416, { 'Content-Range': `bytes */${total}` });
            res.end();
            return;
          }
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
          if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
            res.writeHead(416, { 'Content-Range': `bytes */${total}` });
            res.end();
            return;
          }
          res.writeHead(206, {
            'Content-Type': 'audio/mpeg',
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Content-Length': String(end - start + 1),
            'Cache-Control': 'public, max-age=3600'
          });
          createReadStream(trackPath, { start, end }).pipe(res);
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Accept-Ranges': 'bytes',
          'Content-Length': String(total),
          'Cache-Control': 'public, max-age=3600'
        });
        createReadStream(trackPath).pipe(res);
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
    watcher.off('music', onMusic);
  });

  return server;
}
