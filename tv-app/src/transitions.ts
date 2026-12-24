import type {
  ConcreteLayout,
  FitMode,
  GapSize,
  MaxResolution,
  Settings,
  SlideFrame,
  TransitionType
} from '../../shared/types.js';

export type ResolvedTransition = 'fade' | 'slide' | 'push' | 'cross-zoom' | 'cut';

export interface CellRenderSpec {
  id: string;
  src: string;
  alt: string;
  kenBurnsVariant: number;
}

export interface FrameRenderSpec {
  layoutClass: `layout-${ConcreteLayout}`;
  fitMode: FitMode;
  gapPx: number;
  transition: ResolvedTransition;
  transitionDurationMs: number;
  kenBurns: boolean;
  kenBurnsDurationSec: number;
  cells: CellRenderSpec[];
}

const RANDOM_TRANSITIONS: ResolvedTransition[] = ['fade', 'slide', 'push', 'cross-zoom'];

export function resolveTransition(
  type: TransitionType,
  rng: () => number = Math.random
): ResolvedTransition {
  if (type === 'random') {
    const idx = Math.min(RANDOM_TRANSITIONS.length - 1, Math.floor(rng() * RANDOM_TRANSITIONS.length));
    return RANDOM_TRANSITIONS[idx];
  }
  return type;
}

export function gapSizeToPx(gap: GapSize): number {
  switch (gap) {
    case 'none':
      return 0;
    case 'thin':
      return 6;
    case 'medium':
      return 14;
  }
}

export function buildFrameRenderSpec(
  frame: SlideFrame,
  settings: Settings,
  getImageUrl: (id: string, maxRes: MaxResolution) => string,
  rng: () => number = Math.random
): FrameRenderSpec {
  const transition = resolveTransition(settings.transitionType, rng);
  const transitionDurationMs =
    transition === 'cut'
      ? 0
      : Math.round(Math.max(0.5, Math.min(2.0, settings.transitionDurationSec)) * 1000);

  return {
    layoutClass: `layout-${frame.layout}`,
    fitMode: settings.fitMode,
    gapPx: gapSizeToPx(settings.gapSize),
    transition,
    transitionDurationMs,
    kenBurns: settings.kenBurns,
    kenBurnsDurationSec: Math.max(4, settings.slideDurationSec + 2),
    cells: frame.photos.map((photo, index) => ({
      id: photo.id,
      src: getImageUrl(photo.id, settings.maxResolution),
      alt: photo.filename,
      kenBurnsVariant: index % 2
    }))
  };
}

function loadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = () => resolve();
    img.onload = done;
    img.onerror = done;
    img.src = src;
  });
}

function clearStageImages(stageEl: HTMLElement): void {
  const imgs = stageEl.querySelectorAll('img');
  for (let i = 0; i < imgs.length; i++) {
    imgs[i].removeAttribute('src');
  }
  stageEl.innerHTML = '';
}

function populateStage(stageEl: HTMLElement, spec: FrameRenderSpec): void {
  stageEl.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = `collage-grid ${spec.layoutClass} fit-${spec.fitMode}`;
  grid.style.gridGap = `${spec.gapPx}px`;
  if (spec.gapPx > 0) {
    grid.style.padding = `${spec.gapPx}px`;
  }

  for (let i = 0; i < spec.cells.length; i++) {
    const cellSpec = spec.cells[i];
    const cell = document.createElement('div');
    cell.className = `collage-cell cell-${i}`;

    if (spec.fitMode === 'fit-blur') {
      const bg = document.createElement('img');
      bg.className = 'cell-bg-blur';
      bg.src = cellSpec.src;
      bg.alt = '';
      bg.setAttribute('aria-hidden', 'true');
      cell.appendChild(bg);
    }

    const fg = document.createElement('img');
    fg.className = 'cell-fg';
    if (spec.kenBurns) {
      fg.className += cellSpec.kenBurnsVariant === 0 ? ' ken-burns-a' : ' ken-burns-b';
      fg.style.animationDuration = `${spec.kenBurnsDurationSec}s`;
    }
    fg.src = cellSpec.src;
    fg.alt = cellSpec.alt;
    cell.appendChild(fg);

    grid.appendChild(cell);
  }

  stageEl.appendChild(grid);
}

export class SlideRenderer {
  private readonly stages: [HTMLElement, HTMLElement];
  private activeIdx = 0;
  private transitionTimer: number | null = null;
  private preloaded: HTMLImageElement[] = [];

  constructor(stageA: HTMLElement, stageB: HTMLElement) {
    this.stages = [stageA, stageB];
    stageA.className = 'stage-layer active';
    stageB.className = 'stage-layer';
  }

  preload(urls: string[]): void {
    this.preloaded = urls.map((url) => {
      const img = new Image();
      img.src = url;
      return img;
    });
  }

  async render(spec: FrameRenderSpec): Promise<void> {
    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }

    const nextIdx = this.activeIdx === 0 ? 1 : 0;
    const currentStage = this.stages[this.activeIdx];
    const nextStage = this.stages[nextIdx];

    // Preload images before swapping so transitions start smoothly
    await Promise.all(spec.cells.map((c) => loadImage(c.src)));

    populateStage(nextStage, spec);

    if (spec.transition === 'cut' || spec.transitionDurationMs <= 0) {
      nextStage.style.transition = 'none';
      currentStage.style.transition = 'none';
      nextStage.className = 'stage-layer active';
      currentStage.className = 'stage-layer';
      clearStageImages(currentStage);
      this.activeIdx = nextIdx;
      return;
    }

    const ms = spec.transitionDurationMs;
    const tName = spec.transition;

    // Reset positions before animating
    nextStage.style.transition = 'none';
    currentStage.style.transition = 'none';
    nextStage.className = `stage-layer enter-${tName}`;
    currentStage.className = 'stage-layer active';

    // Force layout flush so Chromium 68 runs transition deterministically
    void nextStage.offsetWidth;

    const timing = `${ms}ms ease-in-out`;
    nextStage.style.transition = `transform ${timing}, opacity ${timing}`;
    currentStage.style.transition = `transform ${timing}, opacity ${timing}`;

    nextStage.className = 'stage-layer active';
    currentStage.className = `stage-layer exit-${tName}`;
    this.activeIdx = nextIdx;

    this.transitionTimer = window.setTimeout(() => {
      this.transitionTimer = null;
      currentStage.style.transition = 'none';
      currentStage.className = 'stage-layer';
      clearStageImages(currentStage);
    }, ms + 60);
  }
}
