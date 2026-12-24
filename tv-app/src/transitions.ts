import type {
  ConcreteLayout,
  FitMode,
  GapSize,
  ImageResolution,
  ImageVariant,
  MaxResolution,
  PlannedSlideFrame,
  Settings,
  SlideFrame,
  TransitionType
} from '../../shared/types.js';

export type ResolvedTransition = 'fade' | 'slide' | 'push' | 'cross-zoom' | 'cut';

export const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export interface CellRenderSpec {
  id: string;
  src: string;
  blurSrc?: string;
  alt: string;
  kenBurnsVariant: number;
}

export interface FrameRenderSpec {
  layoutClass: `layout-${ConcreteLayout}`;
  fitMode: FitMode;
  gapPx: number;
  cellMaxResolution: ImageResolution;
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

export function resolveCellMaxResolution(
  layout: ConcreteLayout,
  configuredMax: MaxResolution
): ImageResolution {
  if (layout === 'single') return configuredMax;
  if (layout === 'pair') return 1280;
  return 960;
}

export function releaseImageElement(img: HTMLImageElement): void {
  img.onload = null;
  img.onerror = null;
  try {
    img.src = TRANSPARENT_PIXEL;
  } catch {
    // Ignore read-only stubs
  }
  img.removeAttribute('src');
}

export function buildFrameRenderSpec(
  frame: SlideFrame | PlannedSlideFrame,
  settings: Settings,
  getImageUrl: (id: string, maxRes: ImageResolution, variant?: ImageVariant) => string,
  rng: () => number = Math.random,
  overrideMaxRes?: ImageResolution
): FrameRenderSpec {
  const transition = resolveTransition(settings.transitionType, rng);
  const transitionDurationMs =
    transition === 'cut'
      ? 0
      : Math.round(Math.max(0.5, Math.min(2.0, settings.transitionDurationSec)) * 1000);
  const plannedRes =
    'cellMaxResolution' in frame && frame.cellMaxResolution ? frame.cellMaxResolution : undefined;
  const cellMaxResolution =
    overrideMaxRes ?? plannedRes ?? resolveCellMaxResolution(frame.layout, settings.maxResolution);

  return {
    layoutClass: `layout-${frame.layout}`,
    fitMode: settings.fitMode,
    gapPx: gapSizeToPx(settings.gapSize),
    cellMaxResolution,
    transition,
    transitionDurationMs,
    kenBurns: settings.kenBurns,
    kenBurnsDurationSec: Math.max(4, settings.slideDurationSec + 2),
    cells: frame.photos.map((photo, index) => ({
      id: photo.id,
      src: getImageUrl(photo.id, cellMaxResolution, 'photo'),
      blurSrc:
        settings.fitMode === 'fit-blur'
          ? getImageUrl(photo.id, cellMaxResolution, 'blur')
          : undefined,
      alt: photo.filename,
      kenBurnsVariant: index % 2
    }))
  };
}

function loadImage(src: string, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      releaseImageElement(img);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    img.onload = finish;
    img.onerror = finish;
    img.src = src;
  });
}

function clearStageImages(stageEl: HTMLElement): void {
  const imgs = stageEl.querySelectorAll('img');
  for (let i = 0; i < imgs.length; i++) {
    releaseImageElement(imgs[i]);
  }
  stageEl.innerHTML = '';
}

function populateStage(stageEl: HTMLElement, spec: FrameRenderSpec): void {
  clearStageImages(stageEl);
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
      bg.src = cellSpec.blurSrc ?? cellSpec.src;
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
  private pendingRaf1: number | null = null;
  private pendingRaf2: number | null = null;
  private renderSeq = 0;
  private preloaded: HTMLImageElement[] = [];

  constructor(stageA: HTMLElement, stageB: HTMLElement) {
    this.stages = [stageA, stageB];
    stageA.className = 'stage-layer active';
    stageB.className = 'stage-layer';
  }

  releasePreloaded(): void {
    for (let i = 0; i < this.preloaded.length; i++) {
      releaseImageElement(this.preloaded[i]);
    }
    this.preloaded = [];
  }

  preload(urls: string[]): void {
    this.releasePreloaded();
    const capped = urls.slice(0, 8);
    this.preloaded = capped.map((url) => {
      const img = new Image();
      img.src = url;
      return img;
    });
  }

  private cancelPendingRafs(): void {
    if (this.pendingRaf1 !== null) {
      window.cancelAnimationFrame(this.pendingRaf1);
      this.pendingRaf1 = null;
    }
    if (this.pendingRaf2 !== null) {
      window.cancelAnimationFrame(this.pendingRaf2);
      this.pendingRaf2 = null;
    }
  }

  async render(spec: FrameRenderSpec): Promise<boolean> {
    const seq = (this.renderSeq += 1);
    this.cancelPendingRafs();

    const urlsToLoad: string[] = [];
    for (const c of spec.cells) {
      urlsToLoad.push(c.src);
      if (c.blurSrc) urlsToLoad.push(c.blurSrc);
    }

    await Promise.all(urlsToLoad.map((url) => loadImage(url)));
    if (seq !== this.renderSeq) {
      return false;
    }

    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }

    const nextIdx = this.activeIdx === 0 ? 1 : 0;
    const currentStage = this.stages[this.activeIdx];
    const nextStage = this.stages[nextIdx];

    this.releasePreloaded();
    populateStage(nextStage, spec);

    if (spec.transition === 'cut' || spec.transitionDurationMs <= 0) {
      nextStage.style.transition = 'none';
      currentStage.style.transition = 'none';
      nextStage.className = 'stage-layer active';
      currentStage.className = 'stage-layer';
      clearStageImages(currentStage);
      this.activeIdx = nextIdx;
      return true;
    }

    const ms = spec.transitionDurationMs;
    const tName = spec.transition;
    const easing = tName === 'fade' ? 'ease-in-out' : 'cubic-bezier(0.22, 1, 0.36, 1)';

    nextStage.style.transition = 'none';
    currentStage.style.transition = 'none';
    nextStage.className = `stage-layer is-transitioning enter-${tName}`;
    currentStage.className = 'stage-layer is-transitioning active';
    void nextStage.offsetWidth;

    this.activeIdx = nextIdx;

    this.pendingRaf1 = window.requestAnimationFrame(() => {
      this.pendingRaf1 = null;
      if (seq !== this.renderSeq) return;
      this.pendingRaf2 = window.requestAnimationFrame(() => {
        this.pendingRaf2 = null;
        if (seq !== this.renderSeq) return;

        const timing = `${ms}ms ${easing}`;
        nextStage.style.transition = `transform ${timing}, opacity ${timing}`;
        currentStage.style.transition = `transform ${timing}, opacity ${timing}`;

        nextStage.className = 'stage-layer is-transitioning active';
        currentStage.className = `stage-layer is-transitioning exit-${tName}`;

        this.transitionTimer = window.setTimeout(() => {
          this.transitionTimer = null;
          if (seq !== this.renderSeq) return;
          nextStage.style.transition = 'none';
          nextStage.className = 'stage-layer active';
          currentStage.style.transition = 'none';
          currentStage.className = 'stage-layer';
          clearStageImages(currentStage);
        }, ms + 80);
      });
    });

    return true;
  }
}
