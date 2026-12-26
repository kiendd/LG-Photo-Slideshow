import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../shared/settings-schema.js';
import type { Settings } from '../../shared/types.js';

const CURRENT_SCHEMA_VERSION = 2;

export class SettingsStore {
  private readonly dataDir: string;
  private readonly filePath: string;
  private current: Settings;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.filePath = join(dataDir, 'settings.json');
    this.current = normalizeSettings(DEFAULT_SETTINGS);
  }

  get(): Settings {
    return normalizeSettings(this.current);
  }

  private async persist(settings: Settings): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const tmpPath = `${this.filePath}.${Date.now()}.tmp`;
    const payload = { ...settings, schemaVersion: CURRENT_SCHEMA_VERSION };
    await writeFile(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    await rename(tmpPath, this.filePath);
  }

  async load(): Promise<Settings> {
    let migrated = false;
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        const version =
          typeof obj.schemaVersion === 'number' && Number.isFinite(obj.schemaVersion)
            ? obj.schemaVersion
            : 1;
        if (version < CURRENT_SCHEMA_VERSION) {
          migrated = true;
          if (obj.fitMode === 'fit-blur') {
            obj.fitMode = 'fill';
          }
        }
        this.current = normalizeSettings(obj, DEFAULT_SETTINGS);
      } else {
        this.current = normalizeSettings(DEFAULT_SETTINGS);
      }
    } catch {
      this.current = normalizeSettings(DEFAULT_SETTINGS);
    }

    if (migrated) {
      try {
        await this.persist(this.current);
      } catch {
        // Keep migrated settings in memory if dataDir is read-only
      }
    }
    return this.get();
  }

  async update(patch: unknown): Promise<Settings> {
    const next = normalizeSettings(patch, this.current);
    await this.persist(next);
    this.current = next;
    return this.get();
  }
}
