import type {
  ConcreteLayout,
  FrameUpdateMode,
  LayoutMode,
  PhotoItem,
  PlannedSlideFrame,
  SlideFrame
} from '../../shared/types.js';

export type SwapPlanResult =
  | { kind: 'whole-frame' }
  | {
      kind: 'single-cell';
      cellIndex: number;
      nextFrame: SlideFrame | PlannedSlideFrame;
    };

export class CollageSwapPlanner {
  private lastSwappedCell = -1;
  private consecutiveSwaps = 0;
  private poolCursor = 0;

  reset(): void {
    this.lastSwappedCell = -1;
    this.consecutiveSwaps = 0;
  }

  planNextStep(
    currentFrame: SlideFrame | PlannedSlideFrame,
    pool: PhotoItem[],
    frameUpdateMode: FrameUpdateMode,
    layoutMode: LayoutMode,
    rng: () => number = Math.random
  ): SwapPlanResult {
    const cellCount = currentFrame.photos.length;
    if (cellCount < 2 || frameUpdateMode === 'whole-frame' || pool.length <= cellCount) {
      this.consecutiveSwaps = 0;
      return { kind: 'whole-frame' };
    }

    const isMixed = layoutMode === 'smart-auto' || layoutMode === 'mix';
    if (isMixed && this.consecutiveSwaps >= cellCount) {
      this.consecutiveSwaps = 0;
      return { kind: 'whole-frame' };
    }

    if (frameUpdateMode === 'random' && rng() >= 0.6) {
      this.consecutiveSwaps = 0;
      return { kind: 'whole-frame' };
    }

    const slotCandidates: number[] = [];
    for (let i = 0; i < cellCount; i++) {
      if (i !== this.lastSwappedCell || cellCount === 1) {
        slotCandidates.push(i);
      }
    }
    const rSlot = Math.max(0, Math.min(0.9999999, rng()));
    const cellIndex = slotCandidates[Math.floor(rSlot * slotCandidates.length)];

    const visibleIds = new Set(currentFrame.photos.map((p) => p.id));
    const preferPortrait =
      currentFrame.layout === 'pair' ||
      currentFrame.layout === 'trio-cols' ||
      (currentFrame.layout === 'trio' && cellIndex > 0);
    const targetOrient = preferPortrait ? 'portrait' : currentFrame.photos[cellIndex].orientation;

    let replacement: PhotoItem | null = null;
    let fallback: PhotoItem | null = null;
    const len = pool.length;
    for (let offset = 0; offset < len; offset++) {
      const idx = (this.poolCursor + offset) % len;
      const cand = pool[idx];
      if (visibleIds.has(cand.id)) continue;
      if (!fallback) fallback = cand;
      if (cand.orientation === targetOrient) {
        replacement = cand;
        this.poolCursor = (idx + 1) % len;
        break;
      }
    }
    if (!replacement && fallback) {
      replacement = fallback;
      const fbIdx = pool.indexOf(fallback);
      this.poolCursor = fbIdx >= 0 ? (fbIdx + 1) % len : (this.poolCursor + 1) % len;
    }
    if (!replacement) {
      this.consecutiveSwaps = 0;
      return { kind: 'whole-frame' };
    }

    const nextPhotos = currentFrame.photos.slice();
    nextPhotos[cellIndex] = replacement;
    const nextFrame: SlideFrame | PlannedSlideFrame =
      'cellMaxResolution' in currentFrame
        ? {
            layout: currentFrame.layout,
            photos: nextPhotos,
            cellMaxResolution: currentFrame.cellMaxResolution
          }
        : {
            layout: currentFrame.layout,
            photos: nextPhotos
          };

    this.lastSwappedCell = cellIndex;
    this.consecutiveSwaps += 1;
    return { kind: 'single-cell', cellIndex, nextFrame };
  }
}

export interface NextFrameResult {
  frame: SlideFrame;
  nextIndex: number;
  wrapped: boolean;
}

const MIX_POOL: ConcreteLayout[] = ['single', 'pair', 'trio', 'grid4'];

function targetCount(layout: ConcreteLayout): number {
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

export function buildNextFrame(
  pool: PhotoItem[],
  startIndex: number,
  layoutMode: LayoutMode,
  rng: () => number = Math.random
): NextFrameResult {
  if (pool.length === 0) {
    return {
      frame: { layout: 'single', photos: [] },
      nextIndex: 0,
      wrapped: false
    };
  }

  const len = pool.length;
  const safeStart = ((startIndex % len) + len) % len;

  if (layoutMode === 'smart-auto') {
    const first = pool[safeStart];
    if (first.orientation === 'landscape') {
      const nextRaw = safeStart + 1;
      return {
        frame: { layout: 'single', photos: [first] },
        nextIndex: nextRaw % len,
        wrapped: nextRaw >= len
      };
    }

    // Group up to 3 consecutive portrait photos (without wrapping inside the same frame)
    const portraits: PhotoItem[] = [first];
    let idx = safeStart + 1;
    while (idx < len && portraits.length < 3 && pool[idx].orientation === 'portrait') {
      portraits.push(pool[idx]);
      idx += 1;
    }

    const layout: ConcreteLayout =
      portraits.length === 3 ? 'trio-cols' : portraits.length === 2 ? 'pair' : 'single';
    return {
      frame: { layout, photos: portraits },
      nextIndex: idx % len,
      wrapped: idx >= len
    };
  }

  const chosen: ConcreteLayout =
    layoutMode === 'mix'
      ? MIX_POOL[Math.min(MIX_POOL.length - 1, Math.floor(rng() * MIX_POOL.length))]
      : layoutMode;

  const desired = Math.min(targetCount(chosen), len);
  const photos: PhotoItem[] = [];
  for (let i = 0; i < desired; i++) {
    photos.push(pool[(safeStart + i) % len]);
  }
  const actualLayout: ConcreteLayout =
    photos.length === 1
      ? 'single'
      : photos.length === 2
        ? 'pair'
        : photos.length === 3
          ? chosen === 'trio-cols'
            ? 'trio-cols'
            : 'trio'
          : 'grid4';

  const nextRaw = safeStart + desired;
  return {
    frame: { layout: actualLayout, photos },
    nextIndex: nextRaw % len,
    wrapped: nextRaw >= len
  };
}

export class FrameHistory {
  private readonly maxSize: number;
  private frames: SlideFrame[] = [];
  private cursor = -1;

  constructor(maxSize = 200) {
    this.maxSize = Math.max(2, maxSize);
  }

  push(frame: SlideFrame): void {
    // Discard forward branch if user stepped back then advanced differently
    if (this.cursor < this.frames.length - 1) {
      this.frames = this.frames.slice(0, this.cursor + 1);
    }
    this.frames.push({ layout: frame.layout, photos: [...frame.photos] });
    if (this.frames.length > this.maxSize) {
      const overflow = this.frames.length - this.maxSize;
      this.frames.splice(0, overflow);
    }
    this.cursor = this.frames.length - 1;
  }

  current(): SlideFrame | null {
    if (this.cursor < 0 || this.cursor >= this.frames.length) return null;
    return this.frames[this.cursor];
  }

  back(): SlideFrame | null {
    if (this.cursor <= 0) return null;
    this.cursor -= 1;
    return this.frames[this.cursor];
  }

  forward(): SlideFrame | null {
    if (this.cursor >= this.frames.length - 1) return null;
    this.cursor += 1;
    return this.frames[this.cursor];
  }

  canGoBack(): boolean {
    return this.cursor > 0;
  }

  clear(): void {
    this.frames = [];
    this.cursor = -1;
  }
}
