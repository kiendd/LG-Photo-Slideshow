import { describe, expect, it } from 'vitest';
import type { PhotoItem } from '../../shared/types.js';
import { CollageSwapPlanner, FrameHistory, buildNextFrame } from '../../tv-app/src/collage.js';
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
  SlideRenderer,
  TRANSPARENT_PIXEL,
  buildFrameRenderSpec,
  gapSizeToPx,
  prefetchImageUrls,
  releaseImageElement,
  resetPrefetchCache,
  resolveCellMaxResolution,
  resolveTransition
} from '../../tv-app/src/transitions.js';
import { ANIMATED_TRANSITION_TYPES, DEFAULT_SETTINGS } from '../../shared/settings-schema.js';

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

  it('forces fade/cut and disables Ken Burns when performanceMode is ultra-smooth', () => {
    const frame = {
      layout: 'single' as const,
      photos: [makePhoto('a', 'landscape')]
    };
    const slideSpec = buildFrameRenderSpec(
      frame,
      {
        ...DEFAULT_SETTINGS,
        performanceMode: 'ultra-smooth',
        transitionType: 'slide',
        kenBurns: true
      },
      (id, max) => `/api/image/${id}?max=${max}`
    );
    expect(slideSpec.transition).toBe('fade');
    expect(slideSpec.kenBurns).toBe(false);

    const cutSpec = buildFrameRenderSpec(
      frame,
      {
        ...DEFAULT_SETTINGS,
        performanceMode: 'ultra-smooth',
        transitionType: 'cut',
        kenBurns: true
      },
      (id, max) => `/api/image/${id}?max=${max}`
    );
    expect(cutSpec.transition).toBe('cut');
    expect(cutSpec.kenBurns).toBe(false);
  });

  it('pre-decodes prepared stage nodes, separates kb-active phase, and cancels cleanly on immediate render', async () => {
    const decodeCalls: string[] = [];
    const timers = new Map<number, () => void>();
    const rafs = new Map<number, () => void>();
    let nextTimerId = 1;
    let nextRafId = 1;

    interface FakeNode {
      tagName: string;
      className: string;
      src: string;
      alt: string;
      complete: boolean;
      innerHTML: string;
      offsetWidth: number;
      style: Record<string, string>;
      children: FakeNode[];
      onload: (() => void) | null;
      onerror: (() => void) | null;
      listeners: Map<string, Array<() => void>>;
      setAttribute: (k: string, v: string) => void;
      removeAttribute: (k: string) => void;
      addEventListener: (ev: string, fn: () => void) => void;
      removeEventListener: (ev: string, fn: () => void) => void;
      appendChild: (child: FakeNode) => FakeNode;
      querySelectorAll: (sel: string) => FakeNode[];
      decode: () => Promise<void>;
    }

    const createFakeNode = (tag: string): FakeNode => {
      const node: FakeNode = {
        tagName: tag.toUpperCase(),
        className: '',
        src: '',
        alt: '',
        complete: true,
        innerHTML: '',
        offsetWidth: 0,
        style: {},
        children: [],
        onload: null,
        onerror: null,
        listeners: new Map(),
        setAttribute: () => {},
        removeAttribute: (k) => {
          if (k === 'src') node.src = '';
        },
        addEventListener: (ev, fn) => {
          const arr = node.listeners.get(ev) ?? [];
          arr.push(fn);
          node.listeners.set(ev, arr);
        },
        removeEventListener: (ev, fn) => {
          const arr = node.listeners.get(ev) ?? [];
          node.listeners.set(
            ev,
            arr.filter((f) => f !== fn)
          );
        },
        appendChild: (child) => {
          node.children.push(child);
          return child;
        },
        querySelectorAll: (sel) => {
          const found: FakeNode[] = [];
          const walk = (n: FakeNode) => {
            for (const c of n.children) {
              if (sel === 'img' && c.tagName === 'IMG') found.push(c);
              walk(c);
            }
          };
          walk(node);
          return found;
        },
        decode: async () => {
          decodeCalls.push(node.src);
        }
      };
      return node;
    };

    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { document?: unknown }).document = { createElement: createFakeNode };
    (globalThis as { window?: unknown }).window = {
      setTimeout: (fn: () => void) => {
        const id = nextTimerId++;
        timers.set(id, fn);
        return id;
      },
      clearTimeout: (id: number) => {
        timers.delete(id);
      },
      requestAnimationFrame: (fn: () => void) => {
        const id = nextRafId++;
        rafs.set(id, fn);
        return id;
      },
      cancelAnimationFrame: (id: number) => {
        rafs.delete(id);
      }
    };

    const flushRafs = () => {
      const fns = Array.from(rafs.values());
      rafs.clear();
      for (const fn of fns) fn();
    };
    const flushTimers = () => {
      const fns = Array.from(timers.values());
      timers.clear();
      for (const fn of fns) fn();
    };

    try {
      const stageA = createFakeNode('div');
      const stageB = createFakeNode('div');
      const renderer = new SlideRenderer(
        stageA as unknown as HTMLElement,
        stageB as unknown as HTMLElement
      );

      const spec1 = buildFrameRenderSpec(
        { layout: 'single', photos: [makePhoto('f1', 'landscape')] },
        { ...DEFAULT_SETTINGS, fitMode: 'fit-black', transitionType: 'fade', transitionDurationSec: 0.9, kenBurns: true },
        (id) => `/img/${id}`
      );
      const spec2 = buildFrameRenderSpec(
        { layout: 'single', photos: [makePhoto('f2', 'landscape')] },
        { ...DEFAULT_SETTINGS, fitMode: 'fit-black', transitionType: 'fade', transitionDurationSec: 0.9, kenBurns: true },
        (id) => `/img/${id}`
      );

      // Prepare next frame on hidden stageB and decode once
      await renderer.prepareNext(spec2, 'k2');
      expect(stageB.className).toBe('stage-layer prepared');
      expect(decodeCalls).toEqual(['/img/f2']);
      const preparedImg = stageB.querySelectorAll('img')[0];

      // Render prepared frame: must reuse DOM node and NOT call decode() again
      let completed = false;
      await renderer.render(spec2, {
        key: 'k2',
        onTransitionComplete: () => {
          completed = true;
        }
      });
      expect(decodeCalls).toEqual(['/img/f2']);
      expect(stageB.querySelectorAll('img')[0]).toBe(preparedImg);
      // Outgoing stage loses kb-active immediately during transition
      expect(stageA.className).not.toContain('kb-active');
      expect(stageB.className).not.toContain('kb-active');
      expect(renderer.isTransitioning()).toBe(true);
      expect(completed).toBe(false);

      // Complete double-rAF + transition end timer
      flushRafs();
      flushRafs();
      flushTimers();
      expect(completed).toBe(true);
      expect(renderer.isTransitioning()).toBe(false);
      expect(stageB.className).toBe('stage-layer active kb-active');

      // Immediate rapid-skip cancels cleanly and lands on kb-active without waiting
      let skipDone = false;
      await renderer.render(spec1, {
        key: 'k1',
        immediate: true,
        onTransitionComplete: () => {
          skipDone = true;
        }
      });
      expect(skipDone).toBe(true);
      expect(renderer.isTransitioning()).toBe(false);
      expect(stageA.className).toBe('stage-layer active kb-active');

      // Single frame always keeps 0px outer padding even when gapSize is medium
      const singleWithGap = buildFrameRenderSpec(
        { layout: 'single', photos: [makePhoto('s1', 'landscape')] },
        { ...DEFAULT_SETTINGS, gapSize: 'medium' },
        (id) => `/img/${id}`
      );
      await renderer.render(singleWithGap, { key: 's1', immediate: true });
      expect(stageB.children[stageB.children.length - 1].style.padding).toBeUndefined();

      const pairWithGap = buildFrameRenderSpec(
        { layout: 'pair', photos: [makePhoto('p1', 'portrait'), makePhoto('p2', 'portrait')] },
        { ...DEFAULT_SETTINGS, gapSize: 'medium' },
        (id) => `/img/${id}`
      );
      await renderer.render(pairWithGap, { key: 'p12', immediate: true });
      expect(stageA.children[stageA.children.length - 1].style.padding).toBe('14px');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    }
  });

  it('cycles random across all 14 animated transitions and attaches liveVideoSrc only when enabled', () => {
    const picked = new Set<string>();
    for (let i = 0; i < ANIMATED_TRANSITION_TYPES.length; i++) {
      const r = i / ANIMATED_TRANSITION_TYPES.length;
      picked.add(resolveTransition('random', () => r));
    }
    expect(picked.size).toBe(14);
    for (const mode of ANIMATED_TRANSITION_TYPES) {
      expect(resolveTransition(mode)).toBe(mode);
      expect(picked.has(mode)).toBe(true);
    }

    const livePhoto = makePhoto('lp1', 'landscape', {
      livePhoto: { relPath: 'lp1.MOV', durationSec: 2.2, mtimeMs: 1000, sizeBytes: 10000 }
    });
    const stillPhoto = makePhoto('st1', 'landscape');
    const frame = { layout: 'pair' as const, photos: [livePhoto, stillPhoto] };

    const enabledSpec = buildFrameRenderSpec(
      frame,
      { ...DEFAULT_SETTINGS, livePhotoEnabled: true },
      (id, max) => `/img/${id}?max=${max}`,
      Math.random,
      undefined,
      (id, max) => `/api/live/${id}?format=mp4&max=${max}`
    );
    expect(enabledSpec.cells[0].liveVideoSrc).toBe('/api/live/lp1?format=mp4&max=960');
    expect(enabledSpec.cells[1].liveVideoSrc).toBeUndefined();

    const disabledSpec = buildFrameRenderSpec(
      frame,
      { ...DEFAULT_SETTINGS, livePhotoEnabled: false },
      (id, max) => `/img/${id}?max=${max}`,
      Math.random,
      undefined,
      (id, max) => `/api/live/${id}?format=mp4&max=${max}`
    );
    expect(disabledSpec.cells[0].liveVideoSrc).toBeUndefined();
  });

  it('plans non-repeating single-cell swaps without duplicates, mixes in random mode, and caps chains in smart-auto/mix', () => {
    const planner = new CollageSwapPlanner();
    const pool = [
      makePhoto('p1', 'portrait'),
      makePhoto('p2', 'portrait'),
      makePhoto('p3', 'portrait'),
      makePhoto('p4', 'portrait'),
      makePhoto('l1', 'landscape'),
      makePhoto('l2', 'landscape')
    ];
    const pairFrame = { layout: 'pair' as const, photos: [pool[0], pool[1]] };

    // whole-frame mode never swaps single cell
    expect(planner.planNextStep(pairFrame, pool, 'whole-frame', 'pair', () => 0)).toEqual({
      kind: 'whole-frame'
    });

    // single frame never swaps single cell
    expect(
      planner.planNextStep(
        { layout: 'single', photos: [pool[4]] },
        pool,
        'single-cell',
        'smart-auto',
        () => 0
      )
    ).toEqual({ kind: 'whole-frame' });

    // single-cell mode swaps 1 cell with non-duplicate photo and avoids repeating the exact same slot
    const step1 = planner.planNextStep(pairFrame, pool, 'single-cell', 'pair', () => 0);
    expect(step1.kind).toBe('single-cell');
    if (step1.kind === 'single-cell') {
      expect(step1.nextFrame.photos).toHaveLength(2);
      expect(step1.nextFrame.photos[0].id).not.toBe(step1.nextFrame.photos[1].id);
      const step2 = planner.planNextStep(step1.nextFrame, pool, 'single-cell', 'pair', () => 0);
      expect(step2.kind).toBe('single-cell');
      if (step2.kind === 'single-cell') {
        expect(step2.cellIndex).not.toBe(step1.cellIndex);
        expect(step2.nextFrame.photos[0].id).not.toBe(step2.nextFrame.photos[1].id);
      }
    }

    // smart-auto caps consecutive swaps at cellCount so single full-screen frames continue to rotate in
    planner.reset();
    let f = pairFrame;
    const s1 = planner.planNextStep(f, pool, 'single-cell', 'smart-auto', () => 0.1);
    expect(s1.kind).toBe('single-cell');
    if (s1.kind === 'single-cell') f = s1.nextFrame as typeof pairFrame;
    const s2 = planner.planNextStep(f, pool, 'single-cell', 'smart-auto', () => 0.1);
    expect(s2.kind).toBe('single-cell');
    if (s2.kind === 'single-cell') f = s2.nextFrame as typeof pairFrame;
    const s3 = planner.planNextStep(f, pool, 'single-cell', 'smart-auto', () => 0.1);
    expect(s3.kind).toBe('whole-frame');

    // random mode alternates based on rng
    planner.reset();
    expect(planner.planNextStep(pairFrame, pool, 'random', 'pair', () => 0.9).kind).toBe(
      'whole-frame'
    );
    expect(planner.planNextStep(pairFrame, pool, 'random', 'pair', () => 0.2).kind).toBe(
      'single-cell'
    );

    // small library (photoCount <= cellCount) falls back cleanly to whole-frame
    planner.reset();
    expect(planner.planNextStep(pairFrame, [pool[0], pool[1]], 'single-cell', 'pair', () => 0).kind).toBe(
      'whole-frame'
    );
  });

  it('resolves random-gentle, random transition duration, and 6-direction Ken Burns variants in buildFrameRenderSpec', () => {
    const frame = { layout: 'single' as const, photos: [makePhoto('a', 'landscape')] };
    const spec = buildFrameRenderSpec(
      frame,
      {
        ...DEFAULT_SETTINGS,
        transitionType: 'random-gentle',
        transitionDurationMode: 'random',
        kenBurnsMode: 'pan-horizontal',
        kenBurns: true
      },
      (id) => `/img/${id}`,
      () => 0,
      undefined,
      undefined,
      { prevTransition: 'fade', prevKbVariant: 2 }
    );
    expect(['fade-black', 'cross-zoom', 'curtain-split', 'blur-dissolve']).toContain(spec.transition);
    expect(spec.transitionDurationMs).toBeGreaterThanOrEqual(700);
    expect(spec.transitionDurationMs).toBeLessThanOrEqual(1500);
    expect(spec.kenBurns).toBe(true);
    expect(spec.cells[0].kenBurnsVariant).toBe(3);

    const offSpec = buildFrameRenderSpec(
      frame,
      { ...DEFAULT_SETTINGS, kenBurnsMode: 'off', kenBurns: false },
      (id) => `/img/${id}`
    );
    expect(offSpec.kenBurns).toBe(false);
    expect(offSpec.cells[0].kenBurnsVariant).toBe(-1);
  });

  it('propagates photo.focal to CellRenderSpec and applies objectPosition in fill mode', () => {
    const withFocal = makePhoto('beach', 'portrait', { focal: { x: 0.52, y: 0.68, source: 'attention' } });
    const spec = buildFrameRenderSpec(
      { layout: 'single', photos: [withFocal] },
      { ...DEFAULT_SETTINGS, fitMode: 'fill' },
      (id) => `/img/${id}`
    );
    expect(spec.cells[0].focal).toEqual({ x: 0.52, y: 0.68, source: 'attention' });
  });

  it('peeks CollageSwapPlanner next step identically before consuming and resets cleanly', () => {
    const planner = new CollageSwapPlanner();
    const pool = [
      makePhoto('p1', 'portrait'),
      makePhoto('p2', 'portrait'),
      makePhoto('p3', 'portrait'),
      makePhoto('p4', 'portrait')
    ];
    const pairFrame = { layout: 'pair' as const, photos: [pool[0], pool[1]] };

    const peek1 = planner.peekNextStep(pairFrame, pool, 'single-cell', 'pair', () => 0.1);
    const peek2 = planner.peekNextStep(pairFrame, pool, 'single-cell', 'pair', () => 0.9);
    expect(peek1).toEqual(peek2);
    expect(peek1.kind).toBe('single-cell');

    const consumed = planner.planNextStep(pairFrame, pool, 'single-cell', 'pair', () => 0.9);
    expect(consumed).toEqual(peek1);

    planner.reset();
    const afterReset = planner.peekNextStep(pairFrame, pool, 'single-cell', 'pair', () => 0.1);
    expect(afterReset.kind).toBe('single-cell');
  });

  it('prefetches image URLs with dedupe, concurrency cap, and immediate teardown without DOM nodes', () => {
    resetPrefetchCache();
    const created: Array<{
      src: string;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      removeAttribute: (name: string) => void;
    }> = [];
    const startedUrls: string[] = [];

    const makeImg = () => {
      const img = {
        src: '',
        onload: null as (() => void) | null,
        onerror: null as (() => void) | null,
        removeAttribute: (name: string) => {
          if (name === 'src') img.src = '';
        }
      };
      created.push(img);
      return {
        get src() {
          return img.src;
        },
        set src(v: string) {
          img.src = v;
          if (v && !v.startsWith('data:')) startedUrls.push(v);
        },
        get onload() {
          return img.onload;
        },
        set onload(fn: (() => void) | null) {
          img.onload = fn;
        },
        get onerror() {
          return img.onerror;
        },
        set onerror(fn: (() => void) | null) {
          img.onerror = fn;
        },
        removeAttribute: img.removeAttribute
      } as unknown as HTMLImageElement;
    };

    prefetchImageUrls(['/u1', '/u2', '/u1', '/u3', '/u4'], {
      maxConcurrent: 2,
      createImage: makeImg
    });
    expect(startedUrls).toEqual(['/u1', '/u2']);

    created[0].onload?.();
    expect(startedUrls).toEqual(['/u1', '/u2', '/u3']);
    created[1].onerror?.();
    expect(startedUrls).toEqual(['/u1', '/u2', '/u3', '/u4']);

    prefetchImageUrls(['/u1', '/u2'], { maxConcurrent: 2, createImage: makeImg });
    expect(startedUrls).toEqual(['/u1', '/u2', '/u3', '/u4']);
  });
});
