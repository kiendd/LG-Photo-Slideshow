import type {
  ConcreteLayout,
  ImageResolution,
  MaxResolution,
  PhotoItem,
  PlannedSlideFrame,
  Settings,
  SmartAutoBalance,
  SortOrder
} from '../../shared/types.js';

const PANORAMA_ASPECT = 1.9;
const TALL_PORTRAIT_MAX_ASPECT = 0.68;
const PORTRAIT_OR_SQUARE_MAX_ASPECT = 1.05;
const LANDSCAPE_MIN_ASPECT = 1.15;

const SLOT_ASPECTS: Record<ConcreteLayout, number[]> = {
  single: [16 / 9],
  pair: [8 / 9, 8 / 9],
  'trio-cols': [16 / 27, 16 / 27, 16 / 27],
  // 1.4fr left spanning 2 rows (1.036 aspect) + 2 right stacked (1.48 aspect)
  trio: [1.04, 1.48, 1.48],
  grid4: [16 / 9, 16 / 9, 16 / 9, 16 / 9]
};

const MIX_POOL: ConcreteLayout[] = ['single', 'pair', 'trio', 'grid4'];

export function getCellMaxResolution(
  layout: ConcreteLayout,
  configuredMax: MaxResolution
): ImageResolution {
  if (layout === 'single') return configuredMax;
  if (layout === 'pair') return 1280;
  return 960;
}

function photoAspect(photo: PhotoItem): number {
  if (photo.width <= 0 || photo.height <= 0) return 16 / 9;
  return photo.width / photo.height;
}

function photoTimestamp(photo: PhotoItem): number {
  if (photo.takenAt) {
    const ms = Date.parse(photo.takenAt);
    if (!Number.isNaN(ms)) return ms;
  }
  return photo.mtimeMs;
}

export function slotAspectPenalty(photo: PhotoItem, slotAspect: number): number {
  const ratio = photoAspect(photo) / slotAspect;
  return Math.abs(Math.log(Math.max(0.05, ratio)));
}

function permute<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const p of permute(rest)) {
      result.push([items[i], ...p]);
    }
  }
  return result;
}

export function optimizeSlotOrder(photos: PhotoItem[], layout: ConcreteLayout): PhotoItem[] {
  const slots = SLOT_ASPECTS[layout];
  if (photos.length <= 1 || photos.length > 4 || photos.length !== slots.length) {
    return [...photos];
  }
  if (layout === 'single' || layout === 'pair' || layout === 'grid4' || layout === 'trio-cols') {
    // Symmetric slots — preserve incoming order
    return [...photos];
  }

  let bestPerm = photos;
  let bestScore = Infinity;
  for (const cand of permute(photos)) {
    let score = 0;
    for (let i = 0; i < cand.length; i++) {
      score += slotAspectPenalty(cand[i], slots[i]);
    }
    if (score < bestScore) {
      bestScore = score;
      bestPerm = cand;
    }
  }
  return bestPerm;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function sortPhotos(photos: PhotoItem[], sortOrder: SortOrder, rng: () => number): PhotoItem[] {
  const copy = [...photos];
  switch (sortOrder) {
    case 'name-asc':
      return copy.sort((a, b) => a.relPath.localeCompare(b.relPath));
    case 'name-desc':
      return copy.sort((a, b) => b.relPath.localeCompare(a.relPath));
    case 'date-asc':
      return copy.sort((a, b) => photoTimestamp(a) - photoTimestamp(b));
    case 'date-desc':
      return copy.sort((a, b) => photoTimestamp(b) - photoTimestamp(a));
    case 'random':
      return shuffle(copy, rng);
  }
}

function layoutTargetCount(layout: ConcreteLayout): number {
  switch (layout) {
    case 'single':
      return 1;
    case 'pair':
      return 2;
    case 'trio':
    case 'trio-cols':
      return 3;
    case 'grid4':
      return 4;
  }
}

function makeFrame(
  layout: ConcreteLayout,
  photos: PhotoItem[],
  maxRes: MaxResolution
): PlannedSlideFrame {
  const ordered = optimizeSlotOrder(photos, layout);
  return {
    layout,
    photos: ordered,
    cellMaxResolution: getCellMaxResolution(layout, maxRes)
  };
}

function pickClosestPair(anchor: PhotoItem, pool: PhotoItem[]): [PhotoItem, PhotoItem] {
  const anchorTs = photoTimestamp(anchor);
  const scored = pool
    .map((p, idx) => ({ p, idx, diff: Math.abs(photoTimestamp(p) - anchorTs) }))
    .sort((a, b) => a.diff - b.diff);
  return [scored[0].p, scored[1].p];
}

function interleaveFrames(
  frames: PlannedSlideFrame[],
  rng: () => number
): PlannedSlideFrame[] {
  const singles = shuffle(
    frames.filter((f) => f.layout === 'single'),
    rng
  );
  const collages = shuffle(
    frames.filter((f) => f.layout !== 'single'),
    rng
  );
  if (singles.length === 0 || collages.length === 0) {
    return shuffle(frames, rng);
  }

  const out: PlannedSlideFrame[] = [];
  let sIdx = 0;
  let cIdx = 0;
  let singleStreak = 0;
  while (sIdx < singles.length || cIdx < collages.length) {
    const canSingle = sIdx < singles.length;
    const canCollage = cIdx < collages.length;
    if (canSingle && (!canCollage || (singleStreak < 2 && rng() < 0.45))) {
      out.push(singles[sIdx++]);
      singleStreak += 1;
    } else if (canCollage) {
      out.push(collages[cIdx++]);
      singleStreak = 0;
    }
  }
  return out;
}

function pickEvenlySpaced<T>(items: T[], count: number): { picked: T[]; rest: T[] } {
  if (count <= 0) return { picked: [], rest: [...items] };
  if (count >= items.length) return { picked: [...items], rest: [] };
  const pickedSet = new Set<number>();
  for (let i = 0; i < count; i++) {
    const idx = Math.floor((i * items.length) / count);
    pickedSet.add(idx);
  }
  const picked: T[] = [];
  const rest: T[] = [];
  for (let i = 0; i < items.length; i++) {
    if (pickedSet.has(i)) picked.push(items[i]);
    else rest.push(items[i]);
  }
  return { picked, rest };
}

function computeLandscapeHeroTarget(count: number, balance: SmartAutoBalance): number {
  if (balance === 'collage-first') {
    return count > 4 ? Math.max(1, Math.floor(count * 0.15)) : 0;
  }
  if (balance === 'single-first') {
    return count >= 2 ? Math.round(count * 0.65) : 0;
  }
  // 'balanced' default
  return count > 4 ? Math.round(count * 0.35) : 0;
}

function planSmartAutoGroup(
  groupPhotos: PhotoItem[],
  maxRes: MaxResolution,
  balance: SmartAutoBalance
): PlannedSlideFrame[] {
  const frames: PlannedSlideFrame[] = [];
  const panoramas: PhotoItem[] = [];
  const tallPortraits: PhotoItem[] = [];
  const portraitsOrSquares: PhotoItem[] = [];
  const landscapes: PhotoItem[] = [];
  const others: PhotoItem[] = [];

  for (const photo of groupPhotos) {
    const ar = photoAspect(photo);
    // Only ultra-wide panoramas are forced single; portrait Live Photos join vertical collages
    if (ar >= PANORAMA_ASPECT) {
      panoramas.push(photo);
    } else if (ar <= TALL_PORTRAIT_MAX_ASPECT) {
      tallPortraits.push(photo);
    } else if (ar <= PORTRAIT_OR_SQUARE_MAX_ASPECT) {
      portraitsOrSquares.push(photo);
    } else if (ar >= LANDSCAPE_MIN_ASPECT) {
      landscapes.push(photo);
    } else {
      others.push(photo);
    }
  }

  // 1. Panoramas always displayed full-screen single
  for (const p of panoramas) {
    frames.push(makeFrame('single', [p], maxRes));
  }

  // 1b. Landscape hero singles: prioritize (do NOT force 100%) landscape Live Photos up to quota
  const heroTarget = computeLandscapeHeroTarget(landscapes.length, balance);
  if (heroTarget > 0) {
    const liveLand = landscapes.filter((p) => Boolean(p.livePhoto));
    const stillLand = landscapes.filter((p) => !p.livePhoto);
    const livePick = pickEvenlySpaced(liveLand, Math.min(heroTarget, liveLand.length));
    const remainNeed = heroTarget - livePick.picked.length;
    const stillPick = pickEvenlySpaced(stillLand, remainNeed);

    for (const p of livePick.picked) {
      frames.push(makeFrame('single', [p], maxRes));
    }
    for (const p of stillPick.picked) {
      frames.push(makeFrame('single', [p], maxRes));
    }
    landscapes.length = 0;
    landscapes.push(...livePick.rest, ...stillPick.rest);
    landscapes.sort((a, b) => photoTimestamp(a) - photoTimestamp(b));
  }

  // 2. Groups of 3 tall portraits (e.g., 9:16) -> 3 columns
  while (tallPortraits.length >= 3) {
    const trio = tallPortraits.splice(0, 3);
    frames.push(makeFrame('trio-cols', trio, maxRes));
  }

  // Merge leftover tall portraits & square/other items into portrait/square pool
  const flexPortraits = [...portraitsOrSquares, ...tallPortraits, ...others];

  // 3. Magazine trio (1 portrait/square left + 2 closest-in-time landscapes right)
  while (flexPortraits.length >= 1 && landscapes.length >= 2) {
    const anchor = flexPortraits.shift()!;
    const [r1, r2] = pickClosestPair(anchor, landscapes);
    landscapes.splice(landscapes.indexOf(r1), 1);
    landscapes.splice(landscapes.indexOf(r2), 1);
    frames.push(makeFrame('trio', [anchor, r1, r2], maxRes));
  }

  // 4. Pairs of remaining portraits / squares
  while (flexPortraits.length >= 2) {
    const pair = flexPortraits.splice(0, 2);
    frames.push(makeFrame('pair', pair, maxRes));
  }

  // 5. Remaining landscapes -> grid4 when >= 4, otherwise single
  while (landscapes.length >= 4) {
    const quad = landscapes.splice(0, 4);
    frames.push(makeFrame('grid4', quad, maxRes));
  }
  for (const l of landscapes) {
    frames.push(makeFrame('single', [l], maxRes));
  }

  // 6. Any single leftover portrait/square
  for (const p of flexPortraits) {
    frames.push(makeFrame('single', [p], maxRes));
  }

  return frames;
}

export function planSlideFrames(
  photos: PhotoItem[],
  settings: Pick<Settings, 'sortOrder' | 'layoutMode' | 'maxResolution'> & {
    smartAutoBalance?: SmartAutoBalance;
  },
  rng: () => number = Math.random
): PlannedSlideFrame[] {
  if (photos.length === 0) return [];

  const sorted = sortPhotos(photos, settings.sortOrder, rng);
  const balance: SmartAutoBalance = settings.smartAutoBalance ?? 'balanced';

  if (settings.layoutMode === 'smart-auto') {
    const byAlbum = new Map<string, PhotoItem[]>();
    for (const p of sorted) {
      const key = p.album || 'Root';
      const arr = byAlbum.get(key) ?? [];
      arr.push(p);
      byAlbum.set(key, arr);
    }

    const frames: PlannedSlideFrame[] = [];
    for (const group of byAlbum.values()) {
      // Keep date-sorted order within album for natural storytelling
      const byDate = [...group].sort((a, b) => photoTimestamp(a) - photoTimestamp(b));
      frames.push(...planSmartAutoGroup(byDate, settings.maxResolution, balance));
    }

    return settings.sortOrder === 'random' ? interleaveFrames(frames, rng) : frames;
  }

  // Manual layout modes (single / pair / trio / grid4 / mix)
  const frames: PlannedSlideFrame[] = [];
  let idx = 0;
  while (idx < sorted.length) {
    const chosen: ConcreteLayout =
      settings.layoutMode === 'mix'
        ? MIX_POOL[Math.min(MIX_POOL.length - 1, Math.floor(rng() * MIX_POOL.length))]
        : settings.layoutMode;

    const count = Math.min(layoutTargetCount(chosen), sorted.length - idx);
    const chunk = sorted.slice(idx, idx + count);
    idx += count;

    const actualLayout: ConcreteLayout =
      chunk.length === 1
        ? 'single'
        : chunk.length === 2
          ? 'pair'
          : chunk.length === 3
            ? chosen === 'trio-cols'
              ? 'trio-cols'
              : 'trio'
            : 'grid4';

    frames.push(makeFrame(actualLayout, chunk, settings.maxResolution));
  }

  return frames;
}
