import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FocalAnalyzer, computeSaliencyFocalPoint } from '../../server/src/focal-analyzer.js';
import type { PhotoItem } from '../../shared/types.js';

function makePhoto(id: string, mtimeMs = 1000): PhotoItem {
  return {
    id,
    relPath: `${id}.jpg`,
    filename: `${id}.jpg`,
    folder: '',
    album: 'Root',
    width: 1536,
    height: 2048,
    orientation: 'portrait',
    exifOrientation: 1,
    mtimeMs,
    sizeBytes: 120000
  };
}

describe('server FocalAnalyzer', () => {
  it('detects off-center high-contrast warm region and stays centered on uniform image', () => {
    const w = 64;
    const h = 64;
    const flat = new Uint8Array(w * h * 3).fill(120);
    const flatFocal = computeSaliencyFocalPoint(flat, w, h);
    expect(flatFocal.x).toBeCloseTo(0.5, 1);
    expect(flatFocal.y).toBeCloseTo(0.5, 1);
    expect(flatFocal.source).toBe('attention');

    // Place a vivid warm contrasting subject near bottom-right (x~0.75, y~0.75)
    const img = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 3;
        img[i] = 100;
        img[i + 1] = 150;
        img[i + 2] = 220;
      }
    }
    for (let y = 40; y < 56; y++) {
      for (let x = 40; x < 56; x++) {
        const i = (y * w + x) * 3;
        const checker = (x + y) % 2 === 0 ? 225 : 40;
        img[i] = checker;
        img[i + 1] = Math.round(checker * 0.65);
        img[i + 2] = Math.round(checker * 0.45);
      }
    }
    const offCenter = computeSaliencyFocalPoint(img, w, h);
    expect(offCenter.x).toBeGreaterThan(0.6);
    expect(offCenter.y).toBeGreaterThan(0.6);
    expect(offCenter.x).toBeLessThanOrEqual(0.95);
    expect(offCenter.y).toBeLessThanOrEqual(0.95);
  });

  it('enriches asynchronously without blocking, persists cache across reloads, and invalidates on mtimeMs change', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lg-focal-'));
    let resolveCount = 0;
    let callCount = 0;
    const makeRgb = async () => {
      callCount += 1;
      const w = 32;
      const h = 32;
      const rgb = new Uint8Array(w * h * 3).fill(90);
      for (let y = 20; y < 28; y++) {
        for (let x = 12; x < 20; x++) {
          const i = (y * w + x) * 3;
          rgb[i] = (x + y) % 2 === 0 ? 235 : 30;
          rgb[i + 1] = 110;
          rgb[i + 2] = 70;
        }
      }
      return { rgb, width: w, height: h };
    };

    try {
      const a1 = new FocalAnalyzer({
        dataDir,
        yieldMs: 0,
        extractRgb: makeRgb,
        onResolved: () => {
          resolveCount += 1;
        }
      });
      await a1.load();
      const photo = makePhoto('beach', 1000);
      // First call returns immediately without focal (non-blocking)
      const immediate = a1.enrichPhoto(photo, dataDir);
      expect(immediate.focal).toBeUndefined();

      // Wait briefly for background analysis
      await new Promise((r) => setTimeout(r, 80));
      expect(resolveCount).toBe(1);
      expect(callCount).toBe(1);
      const enriched = a1.enrichPhoto(photo, dataDir);
      expect(enriched.focal).toBeDefined();
      expect(enriched.focal!.y).toBeGreaterThan(0.55);
      a1.stop();

      // Reload from disk cache: must serve focal immediately without re-running extractRgb
      const a2 = new FocalAnalyzer({ dataDir, yieldMs: 0, extractRgb: makeRgb });
      await a2.load();
      const cached = a2.enrichPhoto(photo, dataDir);
      expect(cached.focal).toBeDefined();
      expect(cached.focal!.y).toBeGreaterThan(0.55);
      expect(callCount).toBe(1);

      // Changed mtimeMs invalidates cache and schedules fresh extraction
      const modified = a2.enrichPhoto(makePhoto('beach', 2000), dataDir);
      expect(modified.focal).toBeUndefined();
      await new Promise((r) => setTimeout(r, 80));
      expect(callCount).toBe(2);
      a2.stop();
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});
