import { describe, expect, it } from 'vitest';
import {
  ANIMATED_TRANSITION_TYPES,
  DEFAULT_SETTINGS,
  DISPLAY_PRESETS,
  FRAME_UPDATE_MODES,
  GENTLE_TRANSITION_TYPES,
  KEN_BURNS_MODES,
  SMART_AUTO_BALANCES,
  TRANSITION_DURATION_MODES,
  applyDisplayPreset,
  detectDisplayPreset,
  normalizeSettings,
  resolveKenBurnsVariant,
  resolveSlideDurationSec,
  resolveTransitionDurationSec,
  resolveTransitionType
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

  it('defaults fitMode to fill and showProgressBar to true with legacy fallback', () => {
    expect(DEFAULT_SETTINGS.fitMode).toBe('fill');
    expect(DEFAULT_SETTINGS.showProgressBar).toBe(true);
    expect(normalizeSettings({ showProgressBar: false }).showProgressBar).toBe(false);
    const legacy = normalizeSettings({ slideDurationSec: 20, fitMode: 'fit-blur' });
    expect(legacy.showProgressBar).toBe(true);
    expect(legacy.fitMode).toBe('fit-blur');
  });

  it('applies 3 display presets without overwriting folders/sort/resolution/music and detects custom edits', () => {
    expect(Object.keys(DISPLAY_PRESETS).sort()).toEqual(['digital-frame', 'party', 'slideshow']);

    const base = normalizeSettings({
      folders: ['DaLat', 'HaNoi'],
      includeSubfolders: false,
      sortOrder: 'date-desc',
      maxResolution: 3840,
      gapSize: 'medium',
      performanceMode: 'ultra-smooth',
      music: { enabled: false, volume: 75, order: 'name-asc' }
    });

    const frame = applyDisplayPreset(base, 'digital-frame');
    expect(frame.slideDurationMode).toBe('fixed');
    expect(frame.slideDurationSec).toBe(60);
    expect(frame.layoutMode).toBe('single');
    expect(frame.fitMode).toBe('fill');
    expect(frame.transitionType).toBe('fade');
    expect(frame.transitionDurationSec).toBe(1.5);
    expect(frame.kenBurns).toBe(false);
    expect(frame.livePhotoEnabled).toBe(false);
    expect(frame.showProgressBar).toBe(false);
    expect(frame.overlay).toEqual({
      showClock: true,
      showDate: false,
      showAlbum: false,
      showLocation: false
    });
    // Preserved user-specific fields
    expect(frame.folders).toEqual(['DaLat', 'HaNoi']);
    expect(frame.includeSubfolders).toBe(false);
    expect(frame.sortOrder).toBe('date-desc');
    expect(frame.maxResolution).toBe(3840);
    expect(frame.gapSize).toBe('medium');
    expect(frame.performanceMode).toBe('ultra-smooth');
    expect(frame.music).toEqual({ enabled: false, volume: 75, order: 'name-asc' });
    expect(detectDisplayPreset(frame)).toBe('digital-frame');

    // Manual tweak turns detected preset into 'custom'
    expect(detectDisplayPreset({ ...frame, slideDurationSec: 45 })).toBe('custom');
    expect(detectDisplayPreset({ ...frame, overlay: { ...frame.overlay, showDate: true } })).toBe('custom');

    const party = applyDisplayPreset(frame, 'party');
    expect(party.slideDurationMode).toBe('fixed');
    expect(party.slideDurationSec).toBe(8);
    expect(party.layoutMode).toBe('smart-auto');
    expect(party.transitionType).toBe('random');
    expect(party.transitionDurationSec).toBe(0.7);
    expect(party.kenBurns).toBe(true);
    expect(party.livePhotoEnabled).toBe(true);
    expect(party.showProgressBar).toBe(true);
    expect(party.overlay).toEqual({
      showClock: false,
      showDate: false,
      showAlbum: false,
      showLocation: false
    });
    expect(party.music).toEqual({ enabled: false, volume: 75, order: 'name-asc' });
    expect(detectDisplayPreset(party)).toBe('party');

    const slideshow = applyDisplayPreset(party, 'slideshow');
    expect(slideshow.slideDurationMode).toBe('random');
    expect(slideshow.slideDurationMinSec).toBe(10);
    expect(slideshow.slideDurationMaxSec).toBe(30);
    expect(slideshow.layoutMode).toBe('smart-auto');
    expect(slideshow.fitMode).toBe('fill');
    expect(slideshow.transitionType).toBe('random');
    expect(slideshow.transitionDurationSec).toBe(0.9);
    expect(slideshow.kenBurns).toBe(true);
    expect(slideshow.livePhotoEnabled).toBe(true);
    expect(slideshow.showProgressBar).toBe(true);
    expect(slideshow.overlay).toEqual({
      showClock: true,
      showDate: true,
      showAlbum: true,
      showLocation: true
    });
    expect(detectDisplayPreset(slideshow)).toBe('slideshow');
    expect(detectDisplayPreset(DEFAULT_SETTINGS)).toBe('slideshow');
  });

  it('supports random-gentle transitions, 6-mode kenBurnsMode, random transition duration, and frameUpdateMode with backward compatibility', () => {
    expect(GENTLE_TRANSITION_TYPES).toEqual([
      'fade',
      'fade-black',
      'cross-zoom',
      'curtain-split',
      'blur-dissolve'
    ]);
    expect(KEN_BURNS_MODES).toEqual([
      'off',
      'random',
      'zoom-in',
      'zoom-out',
      'pan-horizontal',
      'pan-vertical'
    ]);
    expect(TRANSITION_DURATION_MODES).toEqual(['fixed', 'random']);
    expect(FRAME_UPDATE_MODES).toEqual(['whole-frame', 'single-cell', 'random']);

    expect(DEFAULT_SETTINGS.kenBurns).toBe(true);
    expect(DEFAULT_SETTINGS.kenBurnsMode).toBe('random');
    expect(DEFAULT_SETTINGS.transitionDurationMode).toBe('fixed');
    expect(DEFAULT_SETTINGS.frameUpdateMode).toBe('whole-frame');

    expect(normalizeSettings({ transitionType: 'random-gentle' }).transitionType).toBe('random-gentle');
    expect(normalizeSettings({ transitionDurationMode: 'random' }).transitionDurationMode).toBe('random');
    expect(normalizeSettings({ transitionDurationMode: 'bad' }).transitionDurationMode).toBe('fixed');
    expect(normalizeSettings({ frameUpdateMode: 'single-cell' }).frameUpdateMode).toBe('single-cell');
    expect(normalizeSettings({ frameUpdateMode: 'random' }).frameUpdateMode).toBe('random');
    expect(normalizeSettings({ frameUpdateMode: 'bad' }).frameUpdateMode).toBe('whole-frame');

    // Legacy boolean kenBurns maps cleanly to kenBurnsMode
    const legacyOn = normalizeSettings({ kenBurns: true });
    expect(legacyOn.kenBurns).toBe(true);
    expect(legacyOn.kenBurnsMode).toBe('random');
    const legacyOff = normalizeSettings({ kenBurns: false });
    expect(legacyOff.kenBurns).toBe(false);
    expect(legacyOff.kenBurnsMode).toBe('off');

    // Explicit kenBurnsMode drives derived kenBurns boolean
    const panH = normalizeSettings({ kenBurnsMode: 'pan-horizontal', kenBurns: false });
    expect(panH.kenBurnsMode).toBe('pan-horizontal');
    expect(panH.kenBurns).toBe(true);
    const modeOff = normalizeSettings({ kenBurnsMode: 'off', kenBurns: true });
    expect(modeOff.kenBurnsMode).toBe('off');
    expect(modeOff.kenBurns).toBe(false);

    // frameUpdateMode stays outside DisplayPresetSpec so presets remain detected cleanly
    const dfWithSwap = normalizeSettings({
      ...applyDisplayPreset(DEFAULT_SETTINGS, 'digital-frame'),
      frameUpdateMode: 'single-cell'
    });
    expect(detectDisplayPreset(dfWithSwap)).toBe('digital-frame');
    expect(applyDisplayPreset(dfWithSwap, 'party').frameUpdateMode).toBe('single-cell');

    // Non-repeating transition resolver for random & random-gentle
    for (let i = 0; i < 20; i++) {
      const picked = resolveTransitionType('random-gentle', 'fade', () => 0);
      expect(GENTLE_TRANSITION_TYPES).toContain(picked);
      expect(picked).not.toBe('fade');
    }
    const pickedFull = resolveTransitionType('random', 'fade', () => 0);
    expect(ANIMATED_TRANSITION_TYPES).toContain(pickedFull);
    expect(pickedFull).not.toBe('fade');
    expect(resolveTransitionType('cube-3d', 'cube-3d')).toBe('cube-3d');

    // Transition duration resolver
    expect(resolveTransitionDurationSec({ transitionDurationMode: 'fixed', transitionDurationSec: 1.2 })).toBe(1.2);
    expect(resolveTransitionDurationSec({ transitionDurationMode: 'random', transitionDurationSec: 1.2 }, () => 0)).toBe(0.7);
    expect(resolveTransitionDurationSec({ transitionDurationMode: 'random', transitionDurationSec: 1.2 }, () => 0.9999)).toBe(1.5);

    // Ken Burns variant resolver (0..5, -1 for off, avoids immediate repeat)
    expect(resolveKenBurnsVariant('off', 2)).toBe(-1);
    expect(resolveKenBurnsVariant('zoom-in', 0)).toBe(0);
    expect(resolveKenBurnsVariant('zoom-out', 1)).toBe(1);
    expect(resolveKenBurnsVariant('pan-horizontal', 2, () => 0)).toBe(3);
    expect(resolveKenBurnsVariant('pan-vertical', 4, () => 0)).toBe(5);
    expect(resolveKenBurnsVariant('random', 0, () => 0)).not.toBe(0);
    const kbRand = resolveKenBurnsVariant('random', 3, () => 0.5);
    expect(kbRand).toBeGreaterThanOrEqual(0);
    expect(kbRand).toBeLessThanOrEqual(5);
    expect(kbRand).not.toBe(3);
  });

  it('normalizes smartAutoBalance outside DisplayPresetSpec with balanced legacy default', () => {
    expect(SMART_AUTO_BALANCES).toEqual(['balanced', 'collage-first', 'single-first']);
    expect(DEFAULT_SETTINGS.smartAutoBalance).toBe('balanced');
    expect(normalizeSettings({ smartAutoBalance: 'collage-first' }).smartAutoBalance).toBe(
      'collage-first'
    );
    expect(normalizeSettings({ smartAutoBalance: 'single-first' }).smartAutoBalance).toBe(
      'single-first'
    );
    expect(normalizeSettings({ smartAutoBalance: 'invalid' }).smartAutoBalance).toBe('balanced');
    const df = normalizeSettings({
      ...applyDisplayPreset(DEFAULT_SETTINGS, 'digital-frame'),
      smartAutoBalance: 'collage-first'
    });
    expect(detectDisplayPreset(df)).toBe('digital-frame');
    expect(applyDisplayPreset(df, 'slideshow').smartAutoBalance).toBe('collage-first');
  });
});
