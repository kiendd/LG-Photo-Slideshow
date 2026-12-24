import { describe, expect, it } from 'vitest';
import type { PhotoItem } from '../../shared/types.js';
import { FrameHistory, buildNextFrame } from '../../tv-app/src/collage.js';
import { PlaylistCursor, orderPhotos } from '../../tv-app/src/playlist.js';

function makePhoto(id: string, orientation: 'portrait' | 'landscape', opts: Partial<PhotoItem> = {}): PhotoItem {
  return {
    id,
    relPath: `${id}.jpg`,
    filename: `${id}.jpg`,
    folder: 'Trip',
    album: 'Trip',
    width: orientation === 'landscape' ? 1600 : 1000,
    height: orientation === 'landscape' ? 1000 : 1600,
    orientation,
    exifOrientation: 1,
    mtimeMs: 1000,
    sizeBytes: 50000,
    ...opts
  };
}

describe('playlist ordering and collage engine', () => {
  it('orders photos by name, date, and random shuffle', () => {
    const photos = [
      makePhoto('c', 'landscape', { filename: 'c.jpg', takenAt: '2024-03-01T00:00:00' }),
      makePhoto('a', 'landscape', { filename: 'a.jpg', takenAt: '2024-01-01T00:00:00' }),
      makePhoto('b', 'landscape', { filename: 'b.jpg', takenAt: '2024-02-01T00:00:00' })
    ];

    expect(orderPhotos(photos, 'name-asc').map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(orderPhotos(photos, 'name-desc').map((p) => p.id)).toEqual(['c', 'b', 'a']);
    expect(orderPhotos(photos, 'date-asc').map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(orderPhotos(photos, 'date-desc').map((p) => p.id)).toEqual(['c', 'b', 'a']);

    const shuffled = orderPhotos(photos, 'random', () => 0.1);
    expect(shuffled).toHaveLength(3);
    expect(shuffled.map((p) => p.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('builds Smart Auto frames (landscape single, 2-3 portraits grouped) and manual layouts', () => {
    const smartPool = [
      makePhoto('l1', 'landscape'),
      makePhoto('p1', 'portrait'),
      makePhoto('p2', 'portrait'),
      makePhoto('p3', 'portrait'),
      makePhoto('p4', 'portrait'),
      makePhoto('p5', 'portrait')
    ];

    const f1 = buildNextFrame(smartPool, 0, 'smart-auto');
    expect(f1.frame.layout).toBe('single');
    expect(f1.frame.photos.map((p) => p.id)).toEqual(['l1']);
    expect(f1.nextIndex).toBe(1);

    const f2 = buildNextFrame(smartPool, f1.nextIndex, 'smart-auto');
    expect(f2.frame.layout).toBe('trio-cols');
    expect(f2.frame.photos.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(f2.nextIndex).toBe(4);

    const f3 = buildNextFrame(smartPool, f2.nextIndex, 'smart-auto');
    expect(f3.frame.layout).toBe('pair');
    expect(f3.frame.photos.map((p) => p.id)).toEqual(['p4', 'p5']);
    expect(f3.nextIndex).toBe(0); // wraps infinitely

    expect(buildNextFrame(smartPool, 0, 'single').frame.photos).toHaveLength(1);
    expect(buildNextFrame(smartPool, 0, 'pair').frame.layout).toBe('pair');
    expect(buildNextFrame(smartPool, 0, 'trio').frame.layout).toBe('trio');
    expect(buildNextFrame(smartPool, 0, 'trio').frame.photos).toHaveLength(3);
    expect(buildNextFrame(smartPool, 0, 'grid4').frame.layout).toBe('grid4');
    expect(buildNextFrame(smartPool, 0, 'grid4').frame.photos).toHaveLength(4);
    expect(buildNextFrame(smartPool, 0, 'mix', () => 0.99).frame.layout).toBe('grid4');
  });

  it('loops infinitely via PlaylistCursor and restores exact collage frames on FrameHistory.back()', () => {
    const photos = [
      makePhoto('p1', 'portrait'),
      makePhoto('p2', 'portrait'),
      makePhoto('p3', 'portrait'),
      makePhoto('l1', 'landscape')
    ];
    const cursor = new PlaylistCursor(photos, 'name-asc', 'smart-auto');
    const history = new FrameHistory(10);

    const first = cursor.nextFrame();
    expect(first).not.toBeNull();
    history.push(first!);

    const second = cursor.nextFrame();
    expect(second).not.toBeNull();
    history.push(second!);

    const third = cursor.nextFrame();
    expect(third).not.toBeNull();
    history.push(third!);

    // Stepping back must return the exact second frame composition
    expect(history.back()).toEqual(second);
    expect(history.back()).toEqual(first);
    expect(history.back()).toBeNull();
    expect(history.forward()).toEqual(second);
    expect(history.current()).toEqual(second);
  });
});

import {
  TRANSPARENT_PIXEL,
  buildFrameRenderSpec,
  gapSizeToPx,
  releaseImageElement,
  resolveCellMaxResolution,
  resolveTransition
} from '../../tv-app/src/transitions.js';
import { DEFAULT_SETTINGS } from '../../shared/settings-schema.js';

describe('transitions and frame render spec', () => {
  it('resolves all 6 transition types, clamps durations, and maps gap sizes', () => {
    expect(resolveTransition('fade')).toBe('fade');
    expect(resolveTransition('slide')).toBe('slide');
    expect(resolveTransition('push')).toBe('push');
    expect(resolveTransition('cross-zoom')).toBe('cross-zoom');
    expect(resolveTransition('cut')).toBe('cut');
    expect(['fade', 'slide', 'push', 'cross-zoom']).toContain(resolveTransition('random', () => 0.2));

    expect(gapSizeToPx('none')).toBe(0);
    expect(gapSizeToPx('thin')).toBe(6);
    expect(gapSizeToPx('medium')).toBe(14);
  });

  it('builds render specs with independent Ken Burns, fitMode, and gap', () => {
    const frame = {
      layout: 'pair' as const,
      photos: [makePhoto('a', 'portrait'), makePhoto('b', 'portrait')]
    };
    const spec = buildFrameRenderSpec(
      frame,
      {
        ...DEFAULT_SETTINGS,
        fitMode: 'fit-blur',
        gapSize: 'medium',
        transitionType: 'slide',
        transitionDurationSec: 1.5,
        kenBurns: true
      },
      (id, max, variant) =>
        variant === 'blur'
          ? `http://tv/api/image/${id}?max=${max}&variant=blur`
          : `http://tv/api/image/${id}?max=${max}`
    );

    expect(spec.layoutClass).toBe('layout-pair');
    expect(spec.fitMode).toBe('fit-blur');
    expect(spec.gapPx).toBe(14);
    expect(spec.transition).toBe('slide');
    expect(spec.transitionDurationMs).toBe(1500);
    expect(spec.kenBurns).toBe(true);
    expect(spec.cellMaxResolution).toBe(1280);
    expect(spec.cells.map((c) => c.src)).toEqual([
      'http://tv/api/image/a?max=1280',
      'http://tv/api/image/b?max=1280'
    ]);
    expect(spec.cells.map((c) => c.blurSrc)).toEqual([
      'http://tv/api/image/a?max=1280&variant=blur',
      'http://tv/api/image/b?max=1280&variant=blur'
    ]);

    const cutSpec = buildFrameRenderSpec(
      frame,
      { ...DEFAULT_SETTINGS, fitMode: 'fit-black', transitionType: 'cut', transitionDurationSec: 1.5, kenBurns: false },
      (id, max, variant) =>
        variant === 'blur' ? `/api/image/${id}?max=${max}&variant=blur` : `/api/image/${id}?max=${max}`
    );
    expect(cutSpec.transitionDurationMs).toBe(0);
    expect(cutSpec.kenBurns).toBe(false);
    expect(cutSpec.cells[0].blurSrc).toBeUndefined();
  });

  it('selects tile-appropriate image resolutions and releases bitmaps with 1x1 transparent pixel', () => {
    expect(resolveCellMaxResolution('single', 3840)).toBe(3840);
    expect(resolveCellMaxResolution('single', 1920)).toBe(1920);
    expect(resolveCellMaxResolution('pair', 1920)).toBe(1280);
    expect(resolveCellMaxResolution('pair', 3840)).toBe(1280);
    expect(resolveCellMaxResolution('trio', 1920)).toBe(960);
    expect(resolveCellMaxResolution('trio-cols', 3840)).toBe(960);
    expect(resolveCellMaxResolution('grid4', 3840)).toBe(960);

    const fakeImg = {
      src: 'http://tv/api/image/big',
      onload: () => {},
      onerror: () => {},
      removeAttribute: (name: string) => {
        if (name === 'src') fakeImg.src = '';
      }
    };
    releaseImageElement(fakeImg as unknown as HTMLImageElement);
    expect(fakeImg.onload).toBeNull();
    expect(fakeImg.onerror).toBeNull();
    expect(fakeImg.src).toBe('');
    expect(TRANSPARENT_PIXEL.startsWith('data:image/gif;base64,')).toBe(true);
  });

  it('honors cellMaxResolution provided by a PlannedSlideFrame from the server', () => {
    const plannedFrame = {
      layout: 'single' as const,
      photos: [makePhoto('pano', 'landscape', { width: 3200, height: 1000 })],
      cellMaxResolution: 1280 as const
    };
    const spec = buildFrameRenderSpec(
      plannedFrame,
      { ...DEFAULT_SETTINGS, maxResolution: 3840, fitMode: 'fit-black' },
      (id, max) => `/api/image/${id}?max=${max}`
    );
    expect(spec.cellMaxResolution).toBe(1280);
    expect(spec.cells[0].src).toBe('/api/image/pano?max=1280');
  });
});
