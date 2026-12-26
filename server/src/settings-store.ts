import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../shared/settings-schema.js';
import type { DeviceSummary, Settings } from '../../shared/types.js';

const CURRENT_SCHEMA_VERSION = 2;
const DEFAULT_DEVICE_ID = 'default';

const KNOWN_KEYS: ReadonlySet<string> = new Set([
  'folders',
  'includeSubfolders',
  'slideDurationSec',
  'slideDurationMode',
  'slideDurationMinSec',
  'slideDurationMaxSec',
  'sortOrder',
  'layoutMode',
  'smartAutoBalance',
  'fitMode',
  'gapSize',
  'transitionType',
  'transitionDurationMode',
  'transitionDurationSec',
  'kenBurns',
  'kenBurnsMode',
  'frameUpdateMode',
  'performanceMode',
  'livePhotoEnabled',
  'showProgressBar',
  'music',
  'overlay',
  'maxResolution',
  'schemaVersion',
  'deviceId',
  'deviceName',
  'updatedAt',
  'lastSeenAt',
  'extras'
]);

export interface DeviceRecord {
  deviceId: string;
  deviceName: string;
  settings: Settings;
  extras: Record<string, unknown>;
  updatedAt: number;
  lastSeenAt: number;
}

export function sanitizeDeviceId(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_DEVICE_ID;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length > 0 ? cleaned : DEFAULT_DEVICE_ID;
}

function sanitizeDeviceName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

function extractExtras(input: unknown, base: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return out;
  const obj = input as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    if (!KNOWN_KEYS.has(k)) {
      out[k] = v;
    }
  }
  return out;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export class SettingsStore {
  private readonly dataDir: string;
  private readonly filePath: string;
  private readonly devicesFilePath: string;
  private current: Settings;
  private defaultUpdatedAt = 0;
  private readonly devices = new Map<string, DeviceRecord>();

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.filePath = join(dataDir, 'settings.json');
    this.devicesFilePath = join(dataDir, 'devices.json');
    this.current = normalizeSettings(DEFAULT_SETTINGS);
  }

  get(deviceId?: string): Settings {
    const id = sanitizeDeviceId(deviceId);
    if (id !== DEFAULT_DEVICE_ID) {
      const rec = this.devices.get(id);
      if (rec) return normalizeSettings(rec.settings);
    }
    return normalizeSettings(this.current);
  }

  getWirePayload(deviceId?: string): Record<string, unknown> {
    const id = sanitizeDeviceId(deviceId);
    if (id === DEFAULT_DEVICE_ID) {
      return { ...normalizeSettings(this.current) };
    }
    const rec = this.devices.get(id);
    if (!rec) {
      return {
        ...normalizeSettings(this.current),
        deviceId: id,
        deviceName: id,
        updatedAt: this.defaultUpdatedAt
      };
    }
    return {
      ...rec.extras,
      ...normalizeSettings(rec.settings),
      deviceId: rec.deviceId,
      deviceName: rec.deviceName,
      updatedAt: rec.updatedAt
    };
  }

  private async atomicWriteJson(targetPath: string, payload: unknown): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const tmpPath = `${targetPath}.${Date.now()}.${Math.random().toString(16).slice(2, 6)}.tmp`;
    await writeFile(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    await rename(tmpPath, targetPath);
  }

  private async persistDefault(settings: Settings): Promise<void> {
    await this.atomicWriteJson(this.filePath, {
      ...settings,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: this.defaultUpdatedAt
    });
  }

  private async persistDevices(): Promise<void> {
    const serialized: Record<string, DeviceRecord> = {};
    for (const [id, rec] of this.devices.entries()) {
      serialized[id] = rec;
    }
    await this.atomicWriteJson(this.devicesFilePath, {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      devices: serialized
    });
  }

  async load(): Promise<Settings> {
    let migrated = false;
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (isPlainObject(parsed)) {
        const version =
          typeof parsed.schemaVersion === 'number' && Number.isFinite(parsed.schemaVersion)
            ? parsed.schemaVersion
            : 1;
        if (version < CURRENT_SCHEMA_VERSION) {
          migrated = true;
          if (parsed.fitMode === 'fit-blur') {
            parsed.fitMode = 'fill';
          }
        }
        if (typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)) {
          this.defaultUpdatedAt = parsed.updatedAt;
        }
        this.current = normalizeSettings(parsed, DEFAULT_SETTINGS);
      } else {
        this.current = normalizeSettings(DEFAULT_SETTINGS);
      }
    } catch {
      this.current = normalizeSettings(DEFAULT_SETTINGS);
    }

    if (migrated) {
      try {
        await this.persistDefault(this.current);
      } catch {
        // Keep migrated settings in memory if dataDir is read-only
      }
    }

    // Load per-device profiles
    this.devices.clear();
    try {
      const rawDevices = await readFile(this.devicesFilePath, 'utf8');
      const parsed = JSON.parse(rawDevices) as unknown;
      if (isPlainObject(parsed) && isPlainObject(parsed.devices)) {
        for (const [rawId, val] of Object.entries(parsed.devices)) {
          if (!isPlainObject(val)) continue;
          const id = sanitizeDeviceId(rawId);
          if (id === DEFAULT_DEVICE_ID) continue;
          const settings = normalizeSettings(val.settings ?? val, DEFAULT_SETTINGS);
          const extras = isPlainObject(val.extras) ? extractExtras(val.extras, {}) : {};
          const updatedAt =
            typeof val.updatedAt === 'number' && Number.isFinite(val.updatedAt) ? val.updatedAt : 0;
          const lastSeenAt =
            typeof val.lastSeenAt === 'number' && Number.isFinite(val.lastSeenAt)
              ? val.lastSeenAt
              : updatedAt;
          this.devices.set(id, {
            deviceId: id,
            deviceName: sanitizeDeviceName(val.deviceName, id),
            settings,
            extras,
            updatedAt,
            lastSeenAt
          });
        }
      }
    } catch {
      // No devices.json yet — start fresh
    }

    return this.get();
  }

  async update(patch: unknown): Promise<Settings> {
    const next = normalizeSettings(patch, this.current);
    this.defaultUpdatedAt = Date.now();
    await this.persistDefault(next);
    this.current = next;
    return this.get();
  }

  async touchDevice(deviceId?: string, deviceName?: string): Promise<boolean> {
    const id = sanitizeDeviceId(deviceId);
    if (id === DEFAULT_DEVICE_ID) return false;
    const now = Date.now();
    const existing = this.devices.get(id);
    if (!existing) {
      this.devices.set(id, {
        deviceId: id,
        deviceName: sanitizeDeviceName(deviceName, id),
        settings: normalizeSettings(this.current),
        extras: {},
        updatedAt: 0,
        lastSeenAt: now
      });
      await this.persistDevices().catch(() => {});
      return true;
    }
    const nextName = sanitizeDeviceName(deviceName, existing.deviceName);
    const nameChanged = nextName !== existing.deviceName;
    existing.deviceName = nextName;
    existing.lastSeenAt = now;
    if (nameChanged) {
      await this.persistDevices().catch(() => {});
    }
    return nameChanged;
  }

  async updateForDevice(
    deviceId: string | undefined,
    patch: unknown,
    opts: { deviceName?: string; updatedAt?: number } = {}
  ): Promise<{ payload: Record<string, unknown>; isNewDevice: boolean }> {
    const id = sanitizeDeviceId(deviceId);
    if (id === DEFAULT_DEVICE_ID) {
      const saved = await this.update(patch);
      return { payload: { ...saved }, isNewDevice: false };
    }

    const existing = this.devices.get(id);
    const isNewDevice = !existing;
    const baseSettings = existing ? existing.settings : this.current;
    const baseExtras = existing ? existing.extras : {};
    const nextSettings = normalizeSettings(patch, baseSettings);
    const nextExtras = extractExtras(patch, baseExtras);
    const now = Date.now();
    const nextUpdatedAt =
      typeof opts.updatedAt === 'number' && Number.isFinite(opts.updatedAt) && opts.updatedAt > 0
        ? Math.max(opts.updatedAt, existing ? existing.updatedAt : 0)
        : Math.max(now, existing ? existing.updatedAt + 1 : now);
    const nextName = sanitizeDeviceName(
      opts.deviceName,
      existing ? existing.deviceName : id
    );

    const record: DeviceRecord = {
      deviceId: id,
      deviceName: nextName,
      settings: nextSettings,
      extras: nextExtras,
      updatedAt: nextUpdatedAt,
      lastSeenAt: now
    };
    this.devices.set(id, record);
    await this.persistDevices();

    return {
      isNewDevice,
      payload: {
        ...record.extras,
        ...normalizeSettings(record.settings),
        deviceId: record.deviceId,
        deviceName: record.deviceName,
        updatedAt: record.updatedAt
      }
    };
  }

  async resetForDevice(
    deviceId?: string,
    opts: { deviceName?: string; updatedAt?: number } = {}
  ): Promise<{ payload: Record<string, unknown>; isNewDevice: boolean }> {
    const id = sanitizeDeviceId(deviceId);
    const now = Date.now();
    const freshDefaults = normalizeSettings(DEFAULT_SETTINGS);
    if (id === DEFAULT_DEVICE_ID) {
      this.defaultUpdatedAt = Math.max(now, this.defaultUpdatedAt + 1);
      this.current = freshDefaults;
      await this.persistDefault(this.current);
      return {
        isNewDevice: false,
        payload: { ...this.get(), updatedAt: this.defaultUpdatedAt }
      };
    }

    const existing = this.devices.get(id);
    const isNewDevice = !existing;
    const nextUpdatedAt =
      typeof opts.updatedAt === 'number' && Number.isFinite(opts.updatedAt) && opts.updatedAt > 0
        ? Math.max(opts.updatedAt, now, existing ? existing.updatedAt + 1 : now)
        : Math.max(now, existing ? existing.updatedAt + 1 : now);
    const nextName = existing
      ? existing.deviceName
      : sanitizeDeviceName(opts.deviceName, id);

    const record: DeviceRecord = {
      deviceId: id,
      deviceName: nextName,
      settings: freshDefaults,
      extras: {},
      updatedAt: nextUpdatedAt,
      lastSeenAt: now
    };
    this.devices.set(id, record);
    await this.persistDevices();

    return {
      isNewDevice,
      payload: {
        ...normalizeSettings(record.settings),
        deviceId: record.deviceId,
        deviceName: record.deviceName,
        updatedAt: record.updatedAt
      }
    };
  }

  listDevices(): DeviceSummary[] {
    const list: DeviceSummary[] = [];
    for (const rec of this.devices.values()) {
      list.push({
        deviceId: rec.deviceId,
        deviceName: rec.deviceName,
        updatedAt: rec.updatedAt,
        lastSeenAt: rec.lastSeenAt
      });
    }
    list.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    return list;
  }
}
