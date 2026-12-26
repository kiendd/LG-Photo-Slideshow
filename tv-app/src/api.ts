import { DEFAULT_SETTINGS } from '../../shared/settings-schema.js';
import type {
  FolderInfo,
  ImageResolution,
  ImageVariant,
  MusicCommandAction,
  MusicTrack,
  PhotoItem,
  PlannedSlideFrame,
  Settings,
  SourceStatus
} from '../../shared/types.js';

export interface SlidesResponse {
  frames: PlannedSlideFrame[];
  totalPhotos: number;
  revision: string;
  status: SourceStatus;
}

export interface MusicListResponse {
  tracks: MusicTrack[];
  totalTracks: number;
  musicRootMode: 'music-dir' | 'usb-wide' | 'none';
  revision: string;
  updatedAt: string;
}

export const SERVER_URL_STORAGE_KEY = 'lg-slideshow:serverUrl';
export const DEVICE_ID_STORAGE_KEY = 'lg-slideshow:deviceId';
export const LOCAL_SETTINGS_STORAGE_KEY = 'lg-slideshow:localSettings';
export const LOCAL_UPDATED_AT_STORAGE_KEY = 'lg-slideshow:localSettingsUpdatedAt';
const DEFAULT_PORT = '3456';
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

export type SyncDecision = 'use-remote' | 'push-local' | 'keep-local';

export function reconcileSettings(
  hasLocal: boolean,
  localUpdatedAt: number,
  remoteUpdatedAt: number
): SyncDecision {
  if (!hasLocal) return 'use-remote';
  if (remoteUpdatedAt > localUpdatedAt) return 'use-remote';
  if (localUpdatedAt > remoteUpdatedAt) return 'push-local';
  return 'keep-local';
}

function generateDeviceId(prefix = 'webtv'): string {
  const rand = Math.floor(Math.random() * 0xffffff).toString(16);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`.slice(0, 32);
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface EventSourceLike {
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  addEventListener(type: string, listener: (e: { data: string }) => void): void;
  close(): void;
}

export interface TvApiClientOptions {
  storage?: StorageLike;
  fetchImpl?: typeof fetch;
  createEventSource?: (url: string) => EventSourceLike;
  setTimeoutFn?: typeof setTimeout;
  clearTimeoutFn?: typeof clearTimeout;
  baseUrl?: string;
  deviceId?: string;
  deviceName?: string;
}

export type ConnectionState = 'connected' | 'reconnecting';

export interface SettingsEnvelope extends Settings {
  deviceId?: string;
  deviceName?: string;
  updatedAt?: number;
}

export interface SseHandlers {
  onConnectionChange?: (state: ConnectionState) => void;
  onSettings?: (settings: SettingsEnvelope) => void;
  onLibraryUpdated?: (info: { photoCount: number; folderCount: number; updatedAt: string }) => void;
  onSourceStatus?: (status: SourceStatus) => void;
  onMusicUpdated?: (info: { trackCount: number; musicRootMode: string; updatedAt: string }) => void;
  onMusicCommand?: (cmd: { action: MusicCommandAction; deviceId?: string; issuedAt?: string }) => void;
}

export function normalizeServerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let withProtocol = trimmed;
  if (!/^https?:\/\//i.test(withProtocol)) {
    withProtocol = `http://${withProtocol}`;
  }

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    const port = parsed.port || (parsed.protocol === 'http:' ? DEFAULT_PORT : '');
    const portPart = port ? `:${port}` : '';
    return `${parsed.protocol}//${parsed.hostname}${portPart}`;
  } catch {
    return null;
  }
}

export function detectDefaultServerUrl(
  storage: StorageLike,
  locationLike: { protocol: string; origin: string }
): string | null {
  if (locationLike.protocol === 'http:' || locationLike.protocol === 'https:') {
    const origin = normalizeServerUrl(locationLike.origin);
    if (origin) return origin;
  }
  const saved = storage.getItem(SERVER_URL_STORAGE_KEY);
  return saved ? normalizeServerUrl(saved) : null;
}

export class TvApiClient {
  private readonly storage: StorageLike;
  private readonly fetchImpl: typeof fetch;
  private readonly createEventSource: (url: string) => EventSourceLike;
  private readonly setTimeoutFn: typeof setTimeout;
  private readonly clearTimeoutFn: typeof clearTimeout;
  private serverUrl: string | null = null;
  private deviceId: string;
  private deviceName: string;

  constructor(options: TvApiClientOptions = {}) {
    this.storage = options.storage ?? window.localStorage;
    this.fetchImpl = options.fetchImpl ?? window.fetch.bind(window);
    this.createEventSource =
      options.createEventSource ?? ((url) => new EventSource(url) as unknown as EventSourceLike);
    this.setTimeoutFn = options.setTimeoutFn ?? window.setTimeout.bind(window);
    this.clearTimeoutFn = options.clearTimeoutFn ?? window.clearTimeout.bind(window);
    this.deviceName = options.deviceName ?? 'Web TV';
    if (options.deviceId) {
      this.deviceId = options.deviceId;
      this.storage.setItem(DEVICE_ID_STORAGE_KEY, options.deviceId);
    } else {
      const existing = this.storage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && existing.trim()) {
        this.deviceId = existing.trim();
      } else {
        this.deviceId = generateDeviceId('webtv');
        this.storage.setItem(DEVICE_ID_STORAGE_KEY, this.deviceId);
      }
    }
    if (options.baseUrl) {
      this.serverUrl = normalizeServerUrl(options.baseUrl);
    } else {
      this.serverUrl = this.loadServerUrl();
    }
  }

  getDeviceId(): string {
    return this.deviceId;
  }

  getDeviceName(): string {
    return this.deviceName;
  }

  loadLocalSettings(): { settings: Settings; updatedAt: number } | null {
    const raw = this.storage.getItem(LOCAL_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Settings;
      const tsRaw = this.storage.getItem(LOCAL_UPDATED_AT_STORAGE_KEY);
      const updatedAt = tsRaw ? Number(tsRaw) || 0 : 0;
      return { settings: parsed, updatedAt };
    } catch {
      return null;
    }
  }

  saveLocalSettings(settings: Settings, updatedAt: number): void {
    try {
      this.storage.setItem(LOCAL_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      this.storage.setItem(LOCAL_UPDATED_AT_STORAGE_KEY, String(updatedAt));
    } catch {
      // Ignore storage quota errors
    }
  }

  private deviceQuery(includeName = false): string {
    const params = [`deviceId=${encodeURIComponent(this.deviceId)}`];
    if (includeName) {
      params.push(`deviceName=${encodeURIComponent(this.deviceName)}`);
    }
    return params.join('&');
  }

  loadServerUrl(): string | null {
    const raw = this.storage.getItem(SERVER_URL_STORAGE_KEY);
    const normalized = raw ? normalizeServerUrl(raw) : null;
    if (normalized) this.serverUrl = normalized;
    return normalized;
  }

  saveServerUrl(raw: string): string {
    const normalized = normalizeServerUrl(raw);
    if (!normalized) throw new Error('Địa chỉ IP:port không hợp lệ');
    this.storage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    this.serverUrl = normalized;
    return normalized;
  }

  clearServerUrl(): void {
    this.storage.removeItem(SERVER_URL_STORAGE_KEY);
    this.serverUrl = null;
  }

  getServerUrl(): string | null {
    return this.serverUrl;
  }

  private requireBase(): string {
    if (!this.serverUrl) throw new Error('Chưa cấu hình địa chỉ Companion Server');
    return this.serverUrl;
  }

  async testConnection(rawUrl: string): Promise<boolean> {
    const normalized = normalizeServerUrl(rawUrl);
    if (!normalized) return false;
    try {
      const res = await this.fetchImpl(`${normalized}/api/status`, { cache: 'no-store' });
      return Boolean(res.ok);
    } catch {
      return false;
    }
  }

  async getStatus(): Promise<SourceStatus> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/status`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Status request failed: ${res.status}`);
    return (await res.json()) as SourceStatus;
  }

  async getFolders(): Promise<FolderInfo[]> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/folders`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Folders request failed: ${res.status}`);
    const data = (await res.json()) as { folders: FolderInfo[] };
    return data.folders;
  }

  async getPhotos(): Promise<{ photos: PhotoItem[]; status: SourceStatus }> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/photos?${this.deviceQuery(true)}`, {
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`Photos request failed: ${res.status}`);
    return (await res.json()) as { photos: PhotoItem[]; status: SourceStatus };
  }

  async getSlides(reshuffle = false): Promise<SlidesResponse> {
    const params = [this.deviceQuery(true)];
    if (reshuffle) params.push('reshuffle=1');
    const res = await this.fetchImpl(`${this.requireBase()}/api/slides?${params.join('&')}`, {
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`Slides request failed: ${res.status}`);
    return (await res.json()) as SlidesResponse;
  }

  async getSettings(): Promise<SettingsEnvelope> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/settings?${this.deviceQuery(true)}`, {
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`Settings request failed: ${res.status}`);
    return (await res.json()) as SettingsEnvelope;
  }

  async updateSettings(patch: Partial<Settings> & { updatedAt?: number }): Promise<SettingsEnvelope> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/settings?${this.deviceQuery(true)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...patch,
        deviceId: this.deviceId,
        deviceName: this.deviceName
      })
    });
    if (!res.ok) throw new Error(`Update settings failed: ${res.status}`);
    return (await res.json()) as SettingsEnvelope;
  }

  async resetSettings(updatedAt?: number): Promise<SettingsEnvelope> {
    const body = JSON.stringify({
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      ...(typeof updatedAt === 'number' ? { updatedAt } : {})
    });
    const res = await this.fetchImpl(`${this.requireBase()}/api/settings/reset?${this.deviceQuery(true)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });
    if (res.status === 404 || res.status === 405) {
      return this.updateSettings({
        ...DEFAULT_SETTINGS,
        ...(typeof updatedAt === 'number' ? { updatedAt } : {})
      });
    }
    if (!res.ok) throw new Error(`Reset settings failed: ${res.status}`);
    return (await res.json()) as SettingsEnvelope;
  }

  getImageUrl(
    photoId: string,
    maxResolution: ImageResolution,
    priority?: 'high' | 'low',
    variant?: ImageVariant
  ): string {
    const params: string[] = [`max=${maxResolution}`];
    if (priority === 'low') params.push('priority=low');
    if (variant === 'blur') params.push('variant=blur');
    return `${this.requireBase()}/api/image/${encodeURIComponent(photoId)}?${params.join('&')}`;
  }

  getLivePhotoUrl(photoId: string, maxResolution: 720 | 960 | 1280 = 960): string {
    return `${this.requireBase()}/api/live/${encodeURIComponent(photoId)}?format=mp4&max=${maxResolution}`;
  }

  async getMusicList(): Promise<MusicListResponse> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/music`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Music list request failed: ${res.status}`);
    return (await res.json()) as MusicListResponse;
  }

  getMusicTrackUrl(trackId: string): string {
    return `${this.requireBase()}/api/music/${encodeURIComponent(trackId)}`;
  }

  async sendMusicCommand(action: MusicCommandAction): Promise<void> {
    const res = await this.fetchImpl(`${this.requireBase()}/api/music/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    if (!res.ok) throw new Error(`Music command failed: ${res.status}`);
  }

  getQrUrl(): string {
    return `${this.requireBase()}/api/qr.svg?${this.deviceQuery(false)}`;
  }

  getConfigPageUrl(): string {
    return `${this.requireBase()}/config?device=${encodeURIComponent(this.deviceId)}`;
  }

  connectEvents(handlers: SseHandlers): () => void {
    const base = this.requireBase();
    let closed = false;
    let attempt = 0;
    let es: EventSourceLike | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupCurrent = () => {
      if (es) {
        try {
          es.close();
        } catch {
          // ignore
        }
        es = null;
      }
    };

    const scheduleReconnect = () => {
      if (closed) return;
      const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
      attempt += 1;
      handlers.onConnectionChange?.('reconnecting');
      retryTimer = this.setTimeoutFn(() => {
        retryTimer = null;
        open();
      }, delay);
    };

    const open = () => {
      if (closed) return;
      cleanupCurrent();
      es = this.createEventSource(`${base}/api/events?${this.deviceQuery(true)}`);

      es.onopen = () => {
        attempt = 0;
        handlers.onConnectionChange?.('connected');
      };

      es.addEventListener('settings:updated', (e) => {
        try {
          const payload = JSON.parse(e.data) as SettingsEnvelope;
          if (payload.deviceId && payload.deviceId !== this.deviceId) return;
          handlers.onSettings?.(payload);
        } catch {
          // ignore malformed payload
        }
      });

      es.addEventListener('library:updated', (e) => {
        try {
          handlers.onLibraryUpdated?.(
            JSON.parse(e.data) as { photoCount: number; folderCount: number; updatedAt: string }
          );
        } catch {
          // ignore malformed payload
        }
      });

      es.addEventListener('source:status', (e) => {
        try {
          handlers.onSourceStatus?.(JSON.parse(e.data) as SourceStatus);
        } catch {
          // ignore malformed payload
        }
      });

      es.addEventListener('music:updated', (e) => {
        try {
          handlers.onMusicUpdated?.(
            JSON.parse(e.data) as { trackCount: number; musicRootMode: string; updatedAt: string }
          );
        } catch {
          // ignore malformed payload
        }
      });

      es.addEventListener('music:command', (e) => {
        try {
          const cmd = JSON.parse(e.data) as {
            action: MusicCommandAction;
            deviceId?: string;
            issuedAt?: string;
          };
          if (cmd.deviceId && cmd.deviceId !== this.deviceId) return;
          handlers.onMusicCommand?.(cmd);
        } catch {
          // ignore malformed payload
        }
      });

      es.onerror = () => {
        cleanupCurrent();
        scheduleReconnect();
      };
    };

    open();

    return () => {
      closed = true;
      if (retryTimer !== null) {
        this.clearTimeoutFn(retryTimer);
        retryTimer = null;
      }
      cleanupCurrent();
    };
  }
}
