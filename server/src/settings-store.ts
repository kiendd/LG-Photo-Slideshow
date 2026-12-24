import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../shared/settings-schema.js';
import type { Settings } from '../../shared/types.js';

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

  async load(): Promise<Settings> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      this.current = normalizeSettings(parsed, DEFAULT_SETTINGS);
    } catch {
      this.current = normalizeSettings(DEFAULT_SETTINGS);
    }
    return this.get();
  }

  async update(patch: unknown): Promise<Settings> {
    await mkdir(this.dataDir, { recursive: true });
    const next = normalizeSettings(patch, this.current);
    const tmpPath = `${this.filePath}.${Date.now()}.tmp`;
    await writeFile(tmpPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
    await rename(tmpPath, this.filePath);
    this.current = next;
    return this.get();
  }
}
