import {
  resolveKenBurnsVariant,
  resolveTransitionDurationSec,
  resolveTransitionType
} from '../../shared/settings-schema.js';
import type {
  ConcreteLayout,
  FitMode,
  FocalPoint,
  GapSize,
  ImageResolution,
  ImageVariant,
  MaxResolution,
  PlannedSlideFrame,
  Settings,
  SlideFrame,
  TransitionType
} from '../../shared/types.js';

export type ResolvedTransition = Exclude<TransitionType, 'random' | 'random-gentle'>;

export const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export interface CellRenderSpec {
  id: string;
  src: string;
  blurSrc?: string;
  liveVideoSrc?: string;
  alt: string;
  kenBurnsVariant: number;
  focal?: FocalPoint;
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

export function resolveTransition(
  type: TransitionType,
  rng: () => number = Math.random,
  prev?: TransitionType | null
): ResolvedTransition {
  return resolveTransitionType(type, prev, rng);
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

const PREFETCH_HISTORY_MAX = 48;
const prefetchSeenOrder: string[] = [];
const prefetchSeenSet = new Set<string>();
const prefetchQueue: string[] = [];
let prefetchActive = 0;

export interface PrefetchOptions {
  maxConcurrent?: number;
  createImage?: () => HTMLImageElement;
}

export function resetPrefetchCache(): void {
  prefetchSeenOrder.length = 0;
  prefetchSeenSet.clear();
  prefetchQueue.length = 0;
  prefetchActive = 0;
}

function pumpPrefetchQueue(maxConcurrent: number, createImage: () => HTMLImageElement): void {
  while (prefetchActive < maxConcurrent && prefetchQueue.length > 0) {
    const url = prefetchQueue.shift();
    if (!url) break;
    prefetchActive += 1;
    let img: HTMLImageElement;
    try {
      img = createImage();
    } catch {
      prefetchActive = Math.max(0, prefetchActive - 1);
      continue;
    }
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      releaseImageElement(img);
      prefetchActive = Math.max(0, prefetchActive - 1);
      pumpPrefetchQueue(maxConcurrent, createImage);
    };
    img.onload = done;
    img.onerror = done;
    try {
      img.src = url;
    } catch {
      done();
    }
  }
}

export function prefetchImageUrls(urls: string[], options: PrefetchOptions = {}): void {
  const maxConcurrent = Math.max(1, Math.min(4, options.maxConcurrent ?? 3));
  const createImage =
    options.createImage ??
    (() => {
      if (typeof Image === 'function') return new Image();
      throw new Error('Image unavailable');
    });

  for (const raw of urls) {
    if (!raw || prefetchSeenSet.has(raw)) continue;
    prefetchSeenSet.add(raw);
    prefetchSeenOrder.push(raw);
    while (prefetchSeenOrder.length > PREFETCH_HISTORY_MAX) {
      const oldest = prefetchSeenOrder.shift();
      if (oldest !== undefined) prefetchSeenSet.delete(oldest);
    }
    prefetchQueue.push(raw);
  }
  pumpPrefetchQueue(maxConcurrent, createImage);
}

export interface BuildFrameOptions {
  prevTransition?: TransitionType | null;
  prevKbVariant?: number | null;
}

export function buildFrameRenderSpec(
  frame: SlideFrame | PlannedSlideFrame,
  settings: Settings,
  getImageUrl: (id: string, maxRes: ImageResolution, variant?: ImageVariant) => string,
  rng: () => number = Math.random,
  overrideMaxRes?: ImageResolution,
  getLivePhotoUrl?: (id: string, maxRes: 720 | 960 | 1280) => string,
  options?: BuildFrameOptions
): FrameRenderSpec {
  const isUltraSmooth = settings.performanceMode === 'ultra-smooth';
  const transition = isUltraSmooth
    ? settings.transitionType === 'cut'
      ? 'cut'
      : 'fade'
    : resolveTransitionType(settings.transitionType, options?.prevTransition, rng);
  const transitionDurationMs =
    transition === 'cut'
      ? 0
      : Math.round(resolveTransitionDurationSec(settings, rng) * 1000);
  const plannedRes =
    'cellMaxResolution' in frame && frame.cellMaxResolution ? frame.cellMaxResolution : undefined;
  const cellMaxResolution =
    overrideMaxRes ?? plannedRes ?? resolveCellMaxResolution(frame.layout, settings.maxResolution);
  const kbEnabled = !isUltraSmooth && settings.kenBurns && settings.kenBurnsMode !== 'off';
  let lastKb = options?.prevKbVariant ?? null;

  return {
    layoutClass: `layout-${frame.layout}`,
    fitMode: settings.fitMode,
    gapPx: gapSizeToPx(settings.gapSize),
    cellMaxResolution,
    transition,
    transitionDurationMs,
    kenBurns: kbEnabled,
    kenBurnsDurationSec: Math.max(4, settings.slideDurationSec + 2),
    cells: frame.photos.map((photo) => {
      const kbVariant = kbEnabled ? resolveKenBurnsVariant(settings.kenBurnsMode, lastKb, rng) : -1;
      lastKb = kbVariant;
      return {
        id: photo.id,
        src: getImageUrl(photo.id, cellMaxResolution, 'photo'),
        blurSrc:
          settings.fitMode === 'fit-blur'
            ? getImageUrl(photo.id, cellMaxResolution, 'blur')
            : undefined,
        liveVideoSrc:
          settings.livePhotoEnabled && photo.livePhoto && getLivePhotoUrl
            ? getLivePhotoUrl(photo.id, 960)
            : undefined,
        alt: photo.filename,
        kenBurnsVariant: kbVariant,
        focal: photo.focal
      };
    })
  };
}

function waitForImageDecoded(img: HTMLImageElement, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);

    const runDecode = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };

    if (img.complete) {
      runDecode();
    } else {
      img.onload = runDecode;
      img.onerror = finish;
    }
  });
}

function waitForStageImagesDecoded(stageEl: HTMLElement, timeoutMs = 20000): Promise<void> {
  const imgs = stageEl.querySelectorAll('img');
  const tasks: Array<Promise<void>> = [];
  for (let i = 0; i < imgs.length; i++) {
    tasks.push(waitForImageDecoded(imgs[i], timeoutMs));
  }
  return Promise.all(tasks).then(() => undefined);
}

function clearStageImages(stageEl: HTMLElement): void {
  const imgs = stageEl.querySelectorAll('img');
  for (let i = 0; i < imgs.length; i++) {
    releaseImageElement(imgs[i]);
  }
  const videos = stageEl.querySelectorAll('video');
  for (let i = 0; i < videos.length; i++) {
    const v = videos[i] as HTMLVideoElement;
    try {
      v.pause();
      v.removeAttribute('src');
      if (typeof v.load === 'function') v.load();
    } catch {
      // Ignore video teardown errors on stubs
    }
  }
  stageEl.innerHTML = '';
}

function playLiveVideos(stageEl: HTMLElement): void {
  const videos = stageEl.querySelectorAll('video');
  for (let i = 0; i < videos.length; i++) {
    const v = videos[i] as HTMLVideoElement;
    const src = v.getAttribute('data-live-src');
    if (!src) continue;
    v.muted = true;
    v.playsInline = true;
    const hideVideo = () => {
      v.className = 'cell-live-video';
      try {
        v.pause();
        v.removeAttribute('src');
        if (typeof v.load === 'function') v.load();
      } catch {
        // Ignore cleanup errors
      }
    };
    v.onplaying = () => {
      v.className = 'cell-live-video playing';
    };
    v.onended = hideVideo;
    v.onerror = hideVideo;
    v.src = src;
    try {
      const p = v.play();
      if (p && typeof p.catch === 'function') {
        p.catch(hideVideo);
      }
    } catch {
      hideVideo();
    }
  }
}

function populateStage(stageEl: HTMLElement, spec: FrameRenderSpec): void {
  clearStageImages(stageEl);
  const grid = document.createElement('div');
  grid.className = `collage-grid ${spec.layoutClass} fit-${spec.fitMode}`;
  const isSingle = spec.layoutClass === 'layout-single';
  grid.style.gridGap = isSingle ? '0px' : `${spec.gapPx}px`;
  if (!isSingle && spec.gapPx > 0) {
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
    if (spec.fitMode === 'fill' && cellSpec.focal) {
      fg.style.objectPosition = `${Math.round(cellSpec.focal.x * 100)}% ${Math.round(cellSpec.focal.y * 100)}%`;
    }
    if (spec.kenBurns && cellSpec.kenBurnsVariant >= 0) {
      fg.className += ` ken-burns-${cellSpec.kenBurnsVariant}`;
      fg.style.animationDuration = `${spec.kenBurnsDurationSec}s`;
    }
    fg.src = cellSpec.src;
    fg.alt = cellSpec.alt;
    cell.appendChild(fg);

    if (cellSpec.liveVideoSrc) {
      const vid = document.createElement('video');
      vid.className = 'cell-live-video';
      vid.muted = true;
      vid.playsInline = true;
      vid.setAttribute('muted', 'muted');
      vid.setAttribute('playsinline', 'playsinline');
      vid.setAttribute('data-live-src', cellSpec.liveVideoSrc);
      cell.appendChild(vid);
    }

    grid.appendChild(cell);
  }

  stageEl.appendChild(grid);
}

export interface RenderOptions {
  key?: string;
  immediate?: boolean;
  onTransitionComplete?: () => void;
}

export class SlideRenderer {
  private readonly stages: [HTMLElement, HTMLElement];
  private activeIdx = 0;
  private transitionTimer: number | null = null;
  private pendingRaf1: number | null = null;
  private pendingRaf2: number | null = null;
  private endCleanup: (() => void) | null = null;
  private renderSeq = 0;
  private prepareSeq = 0;
  private transitioning = false;
  private preparedKey: string | null = null;
  private preparedStageIdx: number | null = null;
  private preparedPromise: Promise<void> | null = null;

  constructor(stageA: HTMLElement, stageB: HTMLElement) {
    this.stages = [stageA, stageB];
    stageA.className = 'stage-layer active kb-active';
    stageB.className = 'stage-layer';
  }

  isTransitioning(): boolean {
    return this.transitioning;
  }

  isPrepared(key: string): boolean {
    const nextIdx = this.activeIdx === 0 ? 1 : 0;
    return this.preparedKey === key && this.preparedStageIdx === nextIdx;
  }

  clearPrepared(): void {
    this.prepareSeq += 1;
    this.preparedKey = null;
    this.preparedStageIdx = null;
    this.preparedPromise = null;
  }

  async prepareNext(spec: FrameRenderSpec, key: string): Promise<void> {
    if (this.transitioning) return;
    const targetIdx = this.activeIdx === 0 ? 1 : 0;
    if (this.preparedKey === key && this.preparedStageIdx === targetIdx && this.preparedPromise) {
      return this.preparedPromise;
    }

    const pSeq = (this.prepareSeq += 1);
    const targetStage = this.stages[targetIdx];
    targetStage.style.transition = 'none';
    targetStage.className = 'stage-layer prepared';
    populateStage(targetStage, spec);

    this.preparedKey = key;
    this.preparedStageIdx = targetIdx;
    const promise = waitForStageImagesDecoded(targetStage).then(() => {
      if (pSeq !== this.prepareSeq) return;
    });
    this.preparedPromise = promise;
    return promise;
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

  private cancelActiveTransition(): void {
    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
    if (this.endCleanup) {
      this.endCleanup();
      this.endCleanup = null;
    }
    this.transitioning = false;
  }

  async render(spec: FrameRenderSpec, options: RenderOptions = {}): Promise<boolean> {
    const seq = (this.renderSeq += 1);
    this.cancelPendingRafs();

    const nextIdx = this.activeIdx === 0 ? 1 : 0;
    const currentStage = this.stages[this.activeIdx];
    const nextStage = this.stages[nextIdx];

    const reusePrepared = Boolean(
      options.key &&
        this.preparedKey === options.key &&
        this.preparedStageIdx === nextIdx
    );

    if (reusePrepared) {
      const pending = this.preparedPromise;
      this.clearPrepared();
      if (pending) {
        await pending;
      }
      if (seq !== this.renderSeq) return false;
    } else {
      this.clearPrepared();
      this.cancelActiveTransition();
      nextStage.style.transition = 'none';
      nextStage.className = 'stage-layer prepared';
      populateStage(nextStage, spec);
      await waitForStageImagesDecoded(nextStage);
      if (seq !== this.renderSeq) return false;
    }

    this.cancelActiveTransition();

    const finishInstant = () => {
      nextStage.style.transition = 'none';
      currentStage.style.transition = 'none';
      nextStage.className = 'stage-layer active kb-active';
      currentStage.className = 'stage-layer';
      clearStageImages(currentStage);
      this.activeIdx = nextIdx;
      this.transitioning = false;
      playLiveVideos(nextStage);
      if (options.onTransitionComplete) options.onTransitionComplete();
    };

    if (options.immediate || spec.transition === 'cut' || spec.transitionDurationMs <= 0) {
      finishInstant();
      return true;
    }

    const ms = spec.transitionDurationMs;
    const tName = spec.transition;
    const easing = tName === 'fade' ? 'ease-in-out' : 'cubic-bezier(0.22, 1, 0.36, 1)';

    // Phase separation: pause Ken Burns on outgoing & incoming stages during transition
    this.transitioning = true;
    nextStage.style.transition = 'none';
    currentStage.style.transition = 'none';
    nextStage.className = `stage-layer is-transitioning enter-${tName}`;
    currentStage.className = 'stage-layer is-transitioning active';
    void nextStage.offsetWidth;

    this.activeIdx = nextIdx;

    let finalized = false;
    const finalizeTransition = () => {
      if (finalized) return;
      finalized = true;
      this.cancelActiveTransition();
      if (seq !== this.renderSeq) return;
      nextStage.style.transition = 'none';
      nextStage.className = 'stage-layer active kb-active';
      currentStage.style.transition = 'none';
      currentStage.className = 'stage-layer';
      clearStageImages(currentStage);
      playLiveVideos(nextStage);
      if (options.onTransitionComplete) options.onTransitionComplete();
    };

    this.pendingRaf1 = window.requestAnimationFrame(() => {
      this.pendingRaf1 = null;
      if (seq !== this.renderSeq) return;
      this.pendingRaf2 = window.requestAnimationFrame(() => {
        this.pendingRaf2 = null;
        if (seq !== this.renderSeq) return;

        const timing = `${ms}ms ${easing}`;
        nextStage.style.transition = `transform ${timing}, opacity ${timing}, clip-path ${timing}`;
        currentStage.style.transition = `transform ${timing}, opacity ${timing}, clip-path ${timing}`;

        if (typeof nextStage.addEventListener === 'function') {
          const onEnd = () => finalizeTransition();
          nextStage.addEventListener('transitionend', onEnd);
          this.endCleanup = () => {
            if (typeof nextStage.removeEventListener === 'function') {
              nextStage.removeEventListener('transitionend', onEnd);
            }
          };
        }

        nextStage.className = `stage-layer is-transitioning active active-${tName}`;
        currentStage.className = `stage-layer is-transitioning exit-${tName}`;

        this.transitionTimer = window.setTimeout(finalizeTransition, ms + 80);
      });
    });

    return true;
  }

  async swapCell(
    cellIdx: number,
    cellSpec: CellRenderSpec,
    options: {
      fitMode: FitMode;
      kenBurns: boolean;
      kenBurnsDurationSec: number;
      transition: ResolvedTransition;
      transitionDurationMs: number;
      immediate?: boolean;
      onTransitionComplete?: () => void;
    }
  ): Promise<boolean> {
    const activeStage = this.stages[this.activeIdx];
    const targetCell = activeStage.querySelector(`.collage-cell.cell-${cellIdx}`) as HTMLElement | null;
    if (!targetCell) return false;

    const seq = (this.renderSeq += 1);
    const layer = document.createElement('div');
    layer.className = 'cell-swap-layer';

    if (options.fitMode === 'fit-blur') {
      const bg = document.createElement('img');
      bg.className = 'cell-bg-blur';
      bg.src = cellSpec.blurSrc ?? cellSpec.src;
      bg.alt = '';
      bg.setAttribute('aria-hidden', 'true');
      layer.appendChild(bg);
    }

    const fg = document.createElement('img');
    fg.className = 'cell-fg';
    if (options.fitMode === 'fill' && cellSpec.focal) {
      fg.style.objectPosition = `${Math.round(cellSpec.focal.x * 100)}% ${Math.round(cellSpec.focal.y * 100)}%`;
    }
    if (options.kenBurns && cellSpec.kenBurnsVariant >= 0) {
      fg.className += ` ken-burns-${cellSpec.kenBurnsVariant}`;
      fg.style.animationDuration = `${options.kenBurnsDurationSec}s`;
    }
    fg.src = cellSpec.src;
    fg.alt = cellSpec.alt;
    layer.appendChild(fg);

    if (cellSpec.liveVideoSrc) {
      const vid = document.createElement('video');
      vid.className = 'cell-live-video';
      vid.muted = true;
      vid.playsInline = true;
      vid.setAttribute('muted', 'muted');
      vid.setAttribute('playsinline', 'playsinline');
      vid.setAttribute('data-live-src', cellSpec.liveVideoSrc);
      layer.appendChild(vid);
    }

    targetCell.appendChild(layer);
    await waitForStageImagesDecoded(layer);
    if (seq !== this.renderSeq) {
      clearStageImages(layer);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      return false;
    }

    const finishSwap = () => {
      const children = Array.prototype.slice.call(targetCell.childNodes) as HTMLElement[];
      for (const ch of children) {
        if (ch === layer) continue;
        if (ch.tagName === 'IMG') {
          releaseImageElement(ch as HTMLImageElement);
        } else if (typeof ch.querySelectorAll === 'function') {
          clearStageImages(ch);
        }
        targetCell.removeChild(ch);
      }
      // Unwrap layer children into targetCell cleanly
      layer.style.transition = 'none';
      while (layer.firstChild) {
        targetCell.appendChild(layer.firstChild);
      }
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      this.transitioning = false;
      playLiveVideos(targetCell);
      if (options.onTransitionComplete) options.onTransitionComplete();
    };

    if (options.immediate || options.transition === 'cut' || options.transitionDurationMs <= 0) {
      finishSwap();
      return true;
    }

    const ms = options.transitionDurationMs;
    const tName = options.transition;
    const easing = tName === 'fade' ? 'ease-in-out' : 'cubic-bezier(0.22, 1, 0.36, 1)';
    this.transitioning = true;
    layer.className = `cell-swap-layer enter-${tName}`;
    void layer.offsetWidth;

    let done = false;
    const completeOnce = () => {
      if (done) return;
      done = true;
      this.cancelActiveTransition();
      if (seq !== this.renderSeq) return;
      finishSwap();
    };

    this.pendingRaf1 = window.requestAnimationFrame(() => {
      this.pendingRaf1 = null;
      if (seq !== this.renderSeq) return;
      this.pendingRaf2 = window.requestAnimationFrame(() => {
        this.pendingRaf2 = null;
        if (seq !== this.renderSeq) return;
        const timing = `${ms}ms ${easing}`;
        layer.style.transition = `transform ${timing}, opacity ${timing}, clip-path ${timing}`;
        layer.className = 'cell-swap-layer active';
        this.transitionTimer = window.setTimeout(completeOnce, ms + 80);
      });
    });

    return true;
  }
}
