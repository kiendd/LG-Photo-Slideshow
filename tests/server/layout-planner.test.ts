import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings-schema.js';
import type { PhotoItem } from '../../shared/types.js';
import {
  getCellMaxResolution,
  optimizeSlotOrder,
  planSlideFrames
} from '../../server/src/layout-planner.js';

function makePhoto(
  id: string,
  width: number,
  height: number,
  opts: Partial<PhotoItem> = {}
): PhotoItem {
  return {
    id,
    relPath: `${opts.album ?? 'AlbumA'}/${id}.jpg`,
    filename: `${id}.jpg`,
    folder: opts.album ?? 'AlbumA',
    album: opts.album ?? 'AlbumA',
    width,
    height,
    orientation: height > width ? 'portrait' : 'landscape',
    exifOrientation: 1,
    mtimeMs: 1000,
    sizeBytes: 50000,
    ...opts
  };
}

function assertPreservesAllPhotos(input: PhotoItem[], framePhotos: PhotoItem[][]): void {
  const seen = framePhotos.flat().map((p) => p.id).sort();
  const expected = input.map((p) => p.id).sort();
  expect(seen).toEqual(expected);
}

describe('server layout planner', () => {
  it('computes optimal cellMaxResolution per layout', () => {
    expect(getCellMaxResolution('single', 3840)).toBe(3840);
    expect(getCellMaxResolution('single', 1920)).toBe(1920);
    expect(getCellMaxResolution('pair', 1920)).toBe(1280);
    expect(getCellMaxResolution('trio', 3840)).toBe(960);
    expect(getCellMaxResolution('trio-cols', 1920)).toBe(960);
    expect(getCellMaxResolution('grid4', 3840)).toBe(960);
  });

  it('keeps panoramas single, pairs 3:4 portraits, groups 9:16 portraits into trio-cols', () => {
    const pano = makePhoto('pano', 3800, 1600); // aspect 2.375 >= 1.9
    const p34a = makePhoto('p34a', 1500, 2000); // 0.75
    const p34b = makePhoto('p34b', 1500, 2000); // 0.75
    const p916a = makePhoto('p916a', 1080, 1920); // 0.5625 <= 0.68
    const p916b = makePhoto('p916b', 1080, 1920);
    const p916c = makePhoto('p916c', 1080, 1920);

    const input = [pano, p34a, p34b, p916a, p916b, p916c];
    const frames = planSlideFrames(input, { ...DEFAULT_SETTINGS, layoutMode: 'smart-auto', sortOrder: 'name-asc' });

    const panoFrame = frames.find((f) => f.photos.some((p) => p.id === 'pano'));
    expect(panoFrame?.layout).toBe('single');
    expect(panoFrame?.photos).toHaveLength(1);

    const trioColsFrame = frames.find((f) => f.layout === 'trio-cols');
    expect(trioColsFrame?.photos.map((p) => p.id).sort()).toEqual(['p916a', 'p916b', 'p916c']);
    expect(trioColsFrame?.cellMaxResolution).toBe(960);

    const pairFrame = frames.find((f) => f.layout === 'pair');
    expect(pairFrame?.photos.map((p) => p.id).sort()).toEqual(['p34a', 'p34b']);
    expect(pairFrame?.cellMaxResolution).toBe(1280);

    assertPreservesAllPhotos(input, frames.map((f) => f.photos));
  });

  it('builds magazine trio (1 portrait left + 2 landscapes right) and groups same album/date', () => {
    const input = [
      makePhoto('a_l1', 1600, 1000, { album: 'DaLat', takenAt: '2024-05-01T10:00:00' }),
      makePhoto('b_l1', 1600, 1000, { album: 'HaNoi', takenAt: '2024-08-01T10:00:00' }),
      makePhoto('a_p1', 1500, 2000, { album: 'DaLat', takenAt: '2024-05-01T10:05:00' }),
      makePhoto('a_l2', 1600, 1000, { album: 'DaLat', takenAt: '2024-05-01T10:10:00' })
    ];

    const frames = planSlideFrames(input, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      sortOrder: 'name-asc'
    });

    const trio = frames.find((f) => f.layout === 'trio');
    expect(trio).toBeDefined();
    // Portrait must be placed in slot 0 (tall left slot)
    expect(trio!.photos[0].id).toBe('a_p1');
    // Both right-hand slots should come from the same DaLat album
    expect(trio!.photos[1].album).toBe('DaLat');
    expect(trio!.photos[2].album).toBe('DaLat');

    assertPreservesAllPhotos(input, frames.map((f) => f.photos));
  });

  it('forms grid4 for four 16:9 landscapes and optimizes manual trio slot ordering', () => {
    const landscapes = [
      makePhoto('l1', 1920, 1080),
      makePhoto('l2', 1920, 1080),
      makePhoto('l3', 1920, 1080),
      makePhoto('l4', 1920, 1080)
    ];
    const autoFrames = planSlideFrames(landscapes, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      sortOrder: 'name-asc'
    });
    expect(autoFrames).toHaveLength(1);
    expect(autoFrames[0].layout).toBe('grid4');
    expect(autoFrames[0].cellMaxResolution).toBe(960);

    // Manual trio slot optimization
    const reordered = optimizeSlotOrder(
      [
        makePhoto('land1', 1920, 1080),
        makePhoto('port1', 1200, 1800),
        makePhoto('land2', 1920, 1080)
      ],
      'trio'
    );
    expect(reordered[0].id).toBe('port1');
  });

  it('allows portrait Live Photos in collages, prioritizes landscape Live Photos by quota, and avoids >2 consecutive singles in random order', () => {
    const liveMeta = (id: string) => ({
      relPath: `${id}.mov`,
      durationSec: 2.5,
      mtimeMs: 1000,
      sizeBytes: 100000
    });
    // 10 portrait Live Photos + 10 landscape (6 Live + 4 still)
    const input: PhotoItem[] = [
      ...Array.from({ length: 10 }, (_, i) =>
        makePhoto(`pl${i}`, 1200, 1600, {
          mtimeMs: 1000 + i * 1000,
          livePhoto: liveMeta(`pl${i}`)
        })
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        makePhoto(`ll${i}`, 1920, 1080, {
          mtimeMs: 1500 + i * 1000,
          livePhoto: liveMeta(`ll${i}`)
        })
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        makePhoto(`ls${i}`, 1920, 1080, { mtimeMs: 8000 + i * 1000 })
      )
    ];

    const collageFirst = planSlideFrames(input, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      smartAutoBalance: 'collage-first',
      sortOrder: 'name-asc'
    });
    const balanced = planSlideFrames(input, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      smartAutoBalance: 'balanced',
      sortOrder: 'name-asc'
    });
    const singleFirst = planSlideFrames(input, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      smartAutoBalance: 'single-first',
      sortOrder: 'name-asc'
    });

    // Portrait Live Photos MUST participate in collages instead of all being forced single
    const portraitLiveSingleInBal = balanced.filter(
      (f) => f.layout === 'single' && f.photos[0].id.startsWith('pl')
    );
    expect(portraitLiveSingleInBal.length).toBeLessThanOrEqual(1);
    expect(balanced.some((f) => f.layout !== 'single' && f.photos.some((p) => p.id.startsWith('pl')))).toBe(true);

    // Priority (not forced 100%) across the 3 density options
    const countSingles = (arr: typeof balanced) => arr.filter((f) => f.layout === 'single').length;
    expect(countSingles(collageFirst)).toBeLessThan(countSingles(balanced));
    expect(countSingles(balanced)).toBeLessThan(countSingles(singleFirst));

    // In balanced, landscape singles prioritize Live Photos first
    const balLandSingles = balanced
      .filter((f) => f.layout === 'single' && f.photos[0].width > f.photos[0].height)
      .map((f) => f.photos[0]);
    expect(balLandSingles.some((p) => Boolean(p.livePhoto))).toBe(true);

    // Random interleaving prevents >2 consecutive single frames when collages remain
    const randFrames = planSlideFrames(
      input,
      {
        ...DEFAULT_SETTINGS,
        layoutMode: 'smart-auto',
        smartAutoBalance: 'balanced',
        sortOrder: 'random'
      },
      () => 0.37
    );
    let maxStreak = 0;
    let streak = 0;
    const totalCollages = randFrames.filter((f) => f.layout !== 'single').length;
    const totalSingles = randFrames.filter((f) => f.layout === 'single').length;
    if (totalCollages >= totalSingles) {
      for (const f of randFrames) {
        if (f.layout === 'single') {
          streak += 1;
          if (streak > maxStreak) maxStreak = streak;
        } else {
          streak = 0;
        }
      }
      expect(maxStreak).toBeLessThanOrEqual(2);
    }

    assertPreservesAllPhotos(input, collageFirst.map((f) => f.photos));
    assertPreservesAllPhotos(input, balanced.map((f) => f.photos));
    assertPreservesAllPhotos(input, singleFirst.map((f) => f.photos));
  });

  it('balances standard landscapes as single frames alongside collages in larger smart-auto groups', () => {
    const eightLandscapes = Array.from({ length: 8 }, (_, i) =>
      makePhoto(`ls${i}`, 1920, 1080, { mtimeMs: 1000 + i * 1000 })
    );
    const eightFrames = planSlideFrames(eightLandscapes, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      smartAutoBalance: 'balanced',
      sortOrder: 'name-asc'
    });
    // round(8 * 0.35) = 3 single + 1 grid4 + 1 leftover single = 4 single + 1 grid4
    expect(eightFrames.filter((f) => f.layout === 'single').length).toBeGreaterThanOrEqual(3);
    expect(eightFrames.filter((f) => f.layout === 'grid4')).toHaveLength(1);
    assertPreservesAllPhotos(eightLandscapes, eightFrames.map((f) => f.photos));

    const mixed: PhotoItem[] = [
      ...Array.from({ length: 12 }, (_, i) =>
        makePhoto(`ml${i}`, 1600, 1067, { mtimeMs: 1000 + i * 1000 })
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        makePhoto(`mp${i}`, 1200, 1600, { mtimeMs: 1500 + i * 1000 })
      )
    ];
    const mixedFrames = planSlideFrames(mixed, {
      ...DEFAULT_SETTINGS,
      layoutMode: 'smart-auto',
      smartAutoBalance: 'balanced',
      sortOrder: 'name-asc'
    });
    const singleLandscapes = mixedFrames.filter(
      (f) => f.layout === 'single' && f.photos[0].width > f.photos[0].height
    );
    expect(singleLandscapes.length).toBeGreaterThanOrEqual(3);
    expect(singleLandscapes.length).toBeLessThanOrEqual(6);
    expect(mixedFrames.some((f) => f.layout !== 'single')).toBe(true);
    assertPreservesAllPhotos(mixed, mixedFrames.map((f) => f.photos));
  });
});
