import type { LayoutMode, PhotoItem, SlideFrame, SortOrder } from '../../shared/types.js';
import { buildNextFrame } from './collage.js';

function photoTimestamp(photo: PhotoItem): number {
  if (photo.takenAt) {
    const ms = Date.parse(photo.takenAt);
    if (!Number.isNaN(ms)) return ms;
  }
  return photo.mtimeMs;
}

export function orderPhotos(
  photos: PhotoItem[],
  sortOrder: SortOrder,
  rng: () => number = Math.random
): PhotoItem[] {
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
    case 'random': {
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }
  }
}

export class PlaylistCursor {
  private rawPhotos: PhotoItem[];
  private ordered: PhotoItem[];
  private sortOrder: SortOrder;
  private layoutMode: LayoutMode;
  private index = 0;
  private readonly rng: () => number;

  constructor(
    photos: PhotoItem[],
    sortOrder: SortOrder,
    layoutMode: LayoutMode,
    rng: () => number = Math.random
  ) {
    this.rng = rng;
    this.rawPhotos = [...photos];
    this.sortOrder = sortOrder;
    this.layoutMode = layoutMode;
    this.ordered = orderPhotos(photos, sortOrder, rng);
  }

  getLength(): number {
    return this.ordered.length;
  }

  updateConfig(sortOrder: SortOrder, layoutMode: LayoutMode): void {
    const sortChanged = sortOrder !== this.sortOrder;
    this.sortOrder = sortOrder;
    this.layoutMode = layoutMode;
    if (sortChanged) {
      this.ordered = orderPhotos(this.rawPhotos, sortOrder, this.rng);
      this.index = 0;
    }
  }

  setPhotos(photos: PhotoItem[]): void {
    this.rawPhotos = [...photos];
    this.ordered = orderPhotos(photos, this.sortOrder, this.rng);
    if (this.ordered.length === 0) {
      this.index = 0;
    } else if (this.index >= this.ordered.length) {
      this.index = 0;
    }
  }

  peekFrame(): SlideFrame | null {
    if (this.ordered.length === 0) return null;
    return buildNextFrame(this.ordered, this.index, this.layoutMode, this.rng).frame;
  }

  nextFrame(): SlideFrame | null {
    if (this.ordered.length === 0) return null;
    const res = buildNextFrame(this.ordered, this.index, this.layoutMode, this.rng);
    this.index = res.nextIndex;
    if (res.wrapped && this.sortOrder === 'random') {
      this.ordered = orderPhotos(this.rawPhotos, 'random', this.rng);
    }
    return res.frame;
  }
}
