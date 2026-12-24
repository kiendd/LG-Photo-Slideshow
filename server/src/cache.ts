import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, stat, unlink, utimes } from 'node:fs/promises';
import { join } from 'node:path';

export interface CacheStats {
  count: number;
  totalBytes: number;
}

export class DiskLruCache {
  private readonly cacheDir: string;
  private readonly maxBytes: number;
  private entries = new Map<string, { fileName: string; sizeBytes: number; mtimeMs: number }>();
  private totalBytes = 0;

  constructor(cacheDir: string, maxBytes: number) {
    this.cacheDir = cacheDir;
    this.maxBytes = Math.max(0, maxBytes);
  }

  getDir(): string {
    return this.cacheDir;
  }

  getMaxBytes(): number {
    return this.maxBytes;
  }

  has(key: string): boolean {
    return this.entries.has(this.toFileName(key));
  }

  private toFileName(key: string): string {
    const hash = createHash('sha1').update(key).digest('hex');
    return `${hash}.jpg`;
  }

  async init(): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true });
    this.entries.clear();
    this.totalBytes = 0;

    const names = await readdir(this.cacheDir);
    const items: Array<{ key: string; fileName: string; sizeBytes: number; mtimeMs: number }> = [];

    for (const fileName of names) {
      if (fileName.endsWith('.tmp')) {
        await unlink(join(this.cacheDir, fileName)).catch(() => {});
        continue;
      }
      if (!fileName.endsWith('.jpg')) continue;
      try {
        const info = await stat(join(this.cacheDir, fileName));
        if (!info.isFile()) continue;
        items.push({
          key: fileName,
          fileName,
          sizeBytes: info.size,
          mtimeMs: info.mtimeMs
        });
      } catch {
        // Ignore vanished entries
      }
    }

    // Oldest first so Map iteration order is LRU -> MRU
    items.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const item of items) {
      this.entries.set(item.fileName, {
        fileName: item.fileName,
        sizeBytes: item.sizeBytes,
        mtimeMs: item.mtimeMs
      });
      this.totalBytes += item.sizeBytes;
    }

    await this.evictIfNeeded();
  }

  async get(key: string): Promise<string | null> {
    const fileName = this.toFileName(key);
    const entry = this.entries.get(fileName);
    if (!entry) return null;

    const fullPath = join(this.cacheDir, fileName);
    try {
      await stat(fullPath);
    } catch {
      this.entries.delete(fileName);
      this.totalBytes = Math.max(0, this.totalBytes - entry.sizeBytes);
      return null;
    }

    // Move to MRU position in Map
    const now = new Date();
    this.entries.delete(fileName);
    entry.mtimeMs = now.getTime();
    this.entries.set(fileName, entry);
    utimes(fullPath, now, now).catch(() => {});
    return fullPath;
  }

  async put(key: string, tempPath: string): Promise<string> {
    await mkdir(this.cacheDir, { recursive: true });
    const fileName = this.toFileName(key);
    const destPath = join(this.cacheDir, fileName);

    const info = await stat(tempPath);
    const existing = this.entries.get(fileName);
    if (existing) {
      this.entries.delete(fileName);
      this.totalBytes = Math.max(0, this.totalBytes - existing.sizeBytes);
    }

    await rename(tempPath, destPath);
    this.entries.set(fileName, {
      fileName,
      sizeBytes: info.size,
      mtimeMs: Date.now()
    });
    this.totalBytes += info.size;

    await this.evictIfNeeded(fileName);
    return destPath;
  }

  private async evictIfNeeded(protectFileName?: string): Promise<void> {
    if (this.maxBytes <= 0) return;
    while (this.totalBytes > this.maxBytes && this.entries.size > 0) {
      let victimKey: string | null = null;
      for (const k of this.entries.keys()) {
        if (k !== protectFileName) {
          victimKey = k;
          break;
        }
      }
      if (!victimKey) break;
      const victim = this.entries.get(victimKey);
      this.entries.delete(victimKey);
      if (victim) {
        this.totalBytes = Math.max(0, this.totalBytes - victim.sizeBytes);
        await unlink(join(this.cacheDir, victim.fileName)).catch(() => {});
      }
    }
  }

  getStats(): CacheStats {
    return {
      count: this.entries.size,
      totalBytes: this.totalBytes
    };
  }
}
