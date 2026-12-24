import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { LocationResolver, lookupOfflineLocation } from '../../server/src/geocoder.js';

describe('hybrid location resolver', () => {
  it('resolves Vietnamese provinces, tourist spots, and major world cities offline', () => {
    expect(lookupOfflineLocation(11.9404, 108.4583)).toContain('Đà Lạt');
    expect(lookupOfflineLocation(21.0285, 105.8542)).toContain('Hà Nội');
    expect(lookupOfflineLocation(10.8231, 106.6297)).toContain('TP. Hồ Chí Minh');
    expect(lookupOfflineLocation(10.2899, 103.9840)).toContain('Phú Quốc');
    expect(lookupOfflineLocation(15.8801, 108.3380)).toContain('Hội An');
    expect(lookupOfflineLocation(22.3364, 103.8438)).toContain('Sa Pa');
    expect(lookupOfflineLocation(16.0544, 108.2022)).toContain('Đà Nẵng');
    expect(lookupOfflineLocation(35.6762, 139.6503)).toContain('Tokyo');
    expect(lookupOfflineLocation(48.8566, 2.3522)).toContain('Paris');
    // Middle of Pacific Ocean -> undefined
    expect(lookupOfflineLocation(0, -150)).toBeUndefined();
  });

  it('enriches via background Nominatim lookup, persists cache in DATA_DIR, and tolerates offline errors', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lg-geo-'));
    try {
      const resolvedCalls: string[] = [];
      const fetchMock = vi.fn(async () => ({
        ok: true,
        json: async () => ({
          address: {
            suburb: 'Phường 1',
            city: 'Đà Lạt',
            state: 'Lâm Đồng',
            country: 'Việt Nam'
          }
        })
      }));

      const resolver = new LocationResolver({
        dataDir,
        enableOnline: true,
        minIntervalMs: 5,
        fetchImpl: fetchMock as unknown as typeof fetch,
        onResolved: (_key, label) => {
          resolvedCalls.push(label);
        }
      });
      await resolver.load();

      // Immediate return uses offline gazetteer without blocking
      const immediate = resolver.resolveImmediate(11.9404, 108.4583);
      expect(immediate).toContain('Đà Lạt');

      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && resolvedCalls.length === 0) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(resolvedCalls[0]).toBe('Phường 1, Đà Lạt');
      expect(resolver.resolveImmediate(11.9404, 108.4583)).toBe('Phường 1, Đà Lạt');

      // Persisted to DATA_DIR/geocode-cache.json
      const rawCache = await readFile(join(dataDir, 'geocode-cache.json'), 'utf8');
      expect(rawCache).toContain('Phường 1, Đà Lạt');

      // Reloaded instance hits disk cache without invoking fetch
      const fetchShouldNotRun = vi.fn(async () => {
        throw new Error('offline');
      });
      const resolver2 = new LocationResolver({
        dataDir,
        enableOnline: true,
        minIntervalMs: 5,
        fetchImpl: fetchShouldNotRun as unknown as typeof fetch
      });
      await resolver2.load();
      expect(resolver2.resolveImmediate(11.9404, 108.4583)).toBe('Phường 1, Đà Lạt');
      // New uncached coordinate fails gracefully offline and falls back to offline gazetteer
      expect(resolver2.resolveImmediate(21.0285, 105.8542)).toContain('Hà Nội');
      await new Promise((r) => setTimeout(r, 40));

      resolver.stop();
      resolver2.stop();
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});
