import { describe, expect, it } from 'vitest';
import {
  ANIMATED_TRANSITION_TYPES,
  DEFAULT_SETTINGS,
  normalizeSettings,
  resolveSlideDurationSec
} from '../../shared/settings-schema.js';

describe('settings schema', () => {
  it('returns default settings when given empty or invalid input', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('invalid')).toEqual(DEFAULT_SETTINGS);
  });

  it('clamps slideDurationSec to [3, 3600] and transitionDurationSec to [0.5, 2.0]', () => {
    expect(normalizeSettings({ slideDurationSec: 1 }).slideDurationSec).toBe(3);
    expect(normalizeSettings({ slideDurationSec: 9999 }).slideDurationSec).toBe(3600);
    expect(normalizeSettings({ slideDurationSec: 12.6 }).slideDurationSec).toBe(13);
    expect(normalizeSettings({ slideDurationSec: Number.NaN }).slideDurationSec).toBe(
      DEFAULT_SETTINGS.slideDurationSec
    );

    expect(normalizeSettings({ transitionDurationSec: 0.1 }).transitionDurationSec).toBe(0.5);
    expect(normalizeSettings({ transitionDurationSec: 5 }).transitionDurationSec).toBe(2.0);
    expect(normalizeSettings({ transitionDurationSec: 1.25 }).transitionDurationSec).toBe(1.25);
    expect(normalizeSettings({ transitionDurationSec: Number.POSITIVE_INFINITY }).transitionDurationSec).toBe(
      DEFAULT_SETTINGS.transitionDurationSec
    );
  });

  it('validates enum fields and falls back to defaults for unknown values', () => {
    const valid = normalizeSettings({
      layoutMode: 'grid4',
      fitMode: 'fill',
      gapSize: 'medium',
      transitionType: 'cross-zoom',
      sortOrder: 'date-desc',
      maxResolution: 3840,
      kenBurns: true,
      includeSubfolders: false
    });
    expect(valid.layoutMode).toBe('grid4');
    expect(valid.fitMode).toBe('fill');
    expect(valid.gapSize).toBe('medium');
    expect(valid.transitionType).toBe('cross-zoom');
    expect(valid.sortOrder).toBe('date-desc');
    expect(valid.maxResolution).toBe(3840);
    expect(valid.kenBurns).toBe(true);
    expect(valid.includeSubfolders).toBe(false);

    const invalid = normalizeSettings({
      layoutMode: 'masonry',
      fitMode: 'stretch',
      gapSize: 'huge',
      transitionType: 'cube3d',
      sortOrder: 'size',
      maxResolution: 720
    });
    expect(invalid.layoutMode).toBe(DEFAULT_SETTINGS.layoutMode);
    expect(invalid.fitMode).toBe(DEFAULT_SETTINGS.fitMode);
    expect(invalid.gapSize).toBe(DEFAULT_SETTINGS.gapSize);
    expect(invalid.transitionType).toBe(DEFAULT_SETTINGS.transitionType);
    expect(invalid.sortOrder).toBe(DEFAULT_SETTINGS.sortOrder);
    expect(invalid.maxResolution).toBe(DEFAULT_SETTINGS.maxResolution);
  });

  it('sanitizes, normalizes slashes, rejects traversal, and deduplicates folders', () => {
    const result = normalizeSettings({
      folders: [
        'Family/2024',
        'Family\\2024/',
        '/Vacation/',
        '../etc/passwd',
        'safe/../escape',
        '  ',
        'a/b/c'
      ]
    });
    expect(result.folders).toEqual(['Family/2024', 'Vacation', 'a/b/c']);
  });

  it('merges partial overlay settings against base settings without mutating defaults', () => {
    const merged = normalizeSettings(
      { overlay: { showClock: true, showAlbum: false } },
      {
        ...DEFAULT_SETTINGS,
        overlay: { showClock: false, showDate: true, showAlbum: true, showLocation: true }
      }
    );
    expect(merged.overlay).toEqual({
      showClock: true,
      showDate: true,
      showAlbum: false,
      showLocation: true
    });
    expect(DEFAULT_SETTINGS.overlay).toEqual({
      showClock: true,
      showDate: true,
      showAlbum: true,
      showLocation: true
    });
  });

  it('returns fresh cloned arrays and overlay objects on every call', () => {
    const a = normalizeSettings(undefined);
    const b = normalizeSettings(undefined);
    a.folders.push('temp');
    a.overlay.showClock = false;
    expect(b.folders).toEqual([]);
    expect(b.overlay.showClock).toBe(true);
  });

  it('defaults transitionDurationSec to 0.9 and performanceMode to balanced with legacy fallback', () => {
    expect(DEFAULT_SETTINGS.transitionDurationSec).toBe(0.9);
    expect(DEFAULT_SETTINGS.performanceMode).toBe('balanced');
    expect(normalizeSettings({ performanceMode: 'ultra-smooth' }).performanceMode).toBe('ultra-smooth');
    expect(normalizeSettings({ performanceMode: 'turbo' }).performanceMode).toBe('balanced');
    // Legacy saved settings object without performanceMode
    const legacy = normalizeSettings({ slideDurationSec: 12, layoutMode: 'pair' });
    expect(legacy.slideDurationSec).toBe(12);
    expect(legacy.performanceMode).toBe('balanced');
    expect(legacy.slideDurationMode).toBe('random');
    expect(legacy.slideDurationMinSec).toBe(10);
    expect(legacy.slideDurationMaxSec).toBe(30);
    expect(legacy.overlay.showLocation).toBe(true);
  });

  it('normalizes random duration range with min<=max swap and resolves per-frame durations', () => {
    const swapped = normalizeSettings({
      slideDurationMode: 'random',
      slideDurationMinSec: 40,
      slideDurationMaxSec: 12
    });
    expect(swapped.slideDurationMode).toBe('random');
    expect(swapped.slideDurationMinSec).toBe(12);
    expect(swapped.slideDurationMaxSec).toBe(40);

    const clamped = normalizeSettings({
      slideDurationMode: 'random',
      slideDurationMinSec: 1,
      slideDurationMaxSec: 9999
    });
    expect(clamped.slideDurationMinSec).toBe(3);
    expect(clamped.slideDurationMaxSec).toBe(3600);

    expect(
      resolveSlideDurationSec({ ...DEFAULT_SETTINGS, slideDurationMode: 'fixed', slideDurationSec: 17 })
    ).toBe(17);

    const randomBase = {
      ...DEFAULT_SETTINGS,
      slideDurationMode: 'random' as const,
      slideDurationMinSec: 10,
      slideDurationMaxSec: 30
    };
    expect(resolveSlideDurationSec(randomBase, () => 0)).toBe(10);
    expect(resolveSlideDurationSec(randomBase, () => 0.9999)).toBe(30);
    const mid = resolveSlideDurationSec(randomBase, () => 0.5);
    expect(mid).toBeGreaterThanOrEqual(10);
    expect(mid).toBeLessThanOrEqual(30);
  });

  it('accepts all 16 transition modes and normalizes livePhotoEnabled and music with legacy defaults', () => {
    expect(DEFAULT_SETTINGS.livePhotoEnabled).toBe(true);
    expect(DEFAULT_SETTINGS.music).toEqual({
      enabled: true,
      volume: 40,
      order: 'random'
    });
    expect(ANIMATED_TRANSITION_TYPES).toHaveLength(14);
    for (const mode of [
      ...ANIMATED_TRANSITION_TYPES,
      'cut',
      'random'
    ]) {
      expect(normalizeSettings({ transitionType: mode }).transitionType).toBe(mode);
    }

    expect(normalizeSettings({ transitionType: 'cube-3d' }).transitionType).toBe('cube-3d');
    expect(normalizeSettings({ transitionType: 'iris-circle' }).transitionType).toBe('iris-circle');
    expect(normalizeSettings({ transitionType: 'fade-black' }).transitionType).toBe('fade-black');
    expect(normalizeSettings({ transitionType: 'blur-dissolve' }).transitionType).toBe('blur-dissolve');
    expect(normalizeSettings({ transitionType: 'cube3d' }).transitionType).toBe(
      DEFAULT_SETTINGS.transitionType
    );

    const legacy = normalizeSettings({ slideDurationSec: 15 });
    expect(legacy.livePhotoEnabled).toBe(true);
    expect(legacy.music).toEqual({ enabled: true, volume: 40, order: 'random' });

    const custom = normalizeSettings({
      livePhotoEnabled: false,
      music: { enabled: false, volume: 72.6, order: 'name-asc' }
    });
    expect(custom.livePhotoEnabled).toBe(false);
    expect(custom.music).toEqual({ enabled: false, volume: 73, order: 'name-asc' });

    expect(normalizeSettings({ music: { volume: -20 } }).music.volume).toBe(0);
    expect(normalizeSettings({ music: { volume: 180 } }).music.volume).toBe(100);
    expect(normalizeSettings({ music: { volume: Number.NaN, order: 'shuffle-invalid' } }).music).toEqual({
      enabled: true,
      volume: 40,
      order: 'random'
    });

    const a = normalizeSettings(undefined);
    const b = normalizeSettings(undefined);
    a.music.volume = 99;
    expect(b.music.volume).toBe(40);
  });
});
