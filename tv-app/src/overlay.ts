import type { OverlaySettings, SlideFrame } from '../../shared/types.js';

export interface OverlayData {
  visible: boolean;
  clockText: string;
  metaText: string;
}

export interface PixelShiftPosition {
  corner: 'bl' | 'br';
  offsetX: number;
  offsetY: number;
}

const SHIFT_POSITIONS: PixelShiftPosition[] = [
  { corner: 'bl', offsetX: 0, offsetY: 0 },
  { corner: 'bl', offsetX: 5, offsetY: -4 },
  { corner: 'br', offsetX: 0, offsetY: 0 },
  { corner: 'br', offsetX: -5, offsetY: -4 },
  { corner: 'bl', offsetX: 3, offsetY: -6 },
  { corner: 'br', offsetX: -3, offsetY: -6 }
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatPhotoDateTime(iso?: string): string | null {
  if (!iso) return null;
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) return null;
  const datePart = `${match[3]}/${match[2]}/${match[1]}`;
  if (match[4] && match[5]) {
    return `${datePart} ${match[4]}:${match[5]}`;
  }
  return datePart;
}

export interface OverlayCountdown {
  remainingSec: number;
  paused: boolean;
}

export function formatOverlayData(
  frame: SlideFrame | null,
  settings: OverlaySettings,
  now: Date = new Date(),
  countdown?: OverlayCountdown | null
): OverlayData {
  const clockText = settings.showClock ? `${pad2(now.getHours())}:${pad2(now.getMinutes())}` : '';

  const parts: string[] = [];
  if (frame && frame.photos.length > 0) {
    if (settings.showDate) {
      const dates: string[] = [];
      for (const p of frame.photos) {
        const formatted = formatPhotoDateTime(p.takenAt);
        if (formatted && dates.indexOf(formatted) === -1) {
          dates.push(formatted);
        }
      }
      if (dates.length > 0) {
        parts.push(dates.join(' • '));
      }
    }
    if (settings.showLocation) {
      const locations: string[] = [];
      for (const p of frame.photos) {
        if (p.location && locations.indexOf(p.location) === -1) {
          locations.push(p.location);
        }
      }
      if (locations.length > 0) {
        parts.push(`📍 ${locations.join(' • ')}`);
      }
    }
    if (settings.showAlbum) {
      const albums: string[] = [];
      for (const p of frame.photos) {
        const albumName = p.album ? p.album.trim() : '';
        if (albumName && albumName.toLowerCase() !== 'root' && albums.indexOf(albumName) === -1) {
          albums.push(albumName);
        }
      }
      if (albums.length > 0) {
        parts.push(albums.join(' • '));
      }
    }
  }

  if (countdown) {
    if (countdown.paused) {
      parts.push('Tạm dừng');
    } else if (countdown.remainingSec > 0) {
      parts.push(`Còn ${countdown.remainingSec}s`);
    }
  }

  const metaText = parts.join('  |  ');
  return {
    visible: Boolean(clockText || metaText),
    clockText,
    metaText
  };
}

export function getPixelShiftPosition(step: number): PixelShiftPosition {
  const len = SHIFT_POSITIONS.length;
  const idx = ((Math.floor(step) % len) + len) % len;
  return SHIFT_POSITIONS[idx];
}

export class PauseCoordinator {
  private manualPaused = false;
  private menuPaused = false;
  private backgroundPaused = false;

  isPaused(): boolean {
    return this.manualPaused || this.menuPaused || this.backgroundPaused;
  }

  isManualPaused(): boolean {
    return this.manualPaused;
  }

  isMenuPaused(): boolean {
    return this.menuPaused;
  }

  isBackgroundPaused(): boolean {
    return this.backgroundPaused;
  }

  setManualPaused(paused: boolean): boolean {
    this.manualPaused = paused;
    return this.isPaused();
  }

  toggleManual(): boolean {
    this.manualPaused = !this.manualPaused;
    return this.manualPaused;
  }

  enterMenu(): boolean {
    this.menuPaused = true;
    return this.isPaused();
  }

  exitMenu(): boolean {
    this.menuPaused = false;
    return this.isPaused();
  }

  enterBackground(): boolean {
    this.backgroundPaused = true;
    return this.isPaused();
  }

  exitBackground(): boolean {
    this.backgroundPaused = false;
    return this.isPaused();
  }
}

export class InfoOverlayController {
  private readonly infoEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly progressEl: HTMLElement | null;
  private readonly progressFillEl: HTMLElement | null;
  private readonly loadingEl: HTMLElement | null;
  private readonly loadingTextEl: HTMLElement | null;
  private clockEl: HTMLElement | null = null;
  private metaEl: HTMLElement | null = null;
  private lastClockText = '';
  private lastMetaText = '';
  private forceHidden = false;
  private transitioning = false;
  private pendingRender = false;
  private pendingShift = false;
  private ultraSmooth = false;
  private showProgressBar = true;
  private currentFrame: SlideFrame | null = null;
  private currentSettings: OverlaySettings = {
    showClock: true,
    showDate: true,
    showAlbum: true,
    showLocation: true
  };
  private countdown: OverlayCountdown | null = null;
  private deadlineMs: number | null = null;
  private shiftStep = 0;
  private clockTimer: number | null = null;
  private shiftTimer: number | null = null;
  private toastTimer: number | null = null;
  private loadingTimer: number | null = null;
  private progressRaf1: number | null = null;
  private progressRaf2: number | null = null;

  constructor(
    infoEl: HTMLElement,
    toastEl: HTMLElement,
    progressEl?: HTMLElement | null,
    progressFillEl?: HTMLElement | null,
    loadingEl?: HTMLElement | null,
    loadingTextEl?: HTMLElement | null
  ) {
    this.infoEl = infoEl;
    this.toastEl = toastEl;
    this.progressEl = progressEl ?? null;
    this.progressFillEl = progressFillEl ?? null;
    this.loadingEl = loadingEl ?? null;
    this.loadingTextEl = loadingTextEl ?? null;
  }

  start(): void {
    this.stop();
    this.render();
    this.clockTimer = window.setInterval(() => {
      if (this.deadlineMs !== null && (!this.countdown || !this.countdown.paused)) {
        const remain = Math.max(0, Math.ceil((this.deadlineMs - Date.now()) / 1000));
        this.countdown = { remainingSec: remain, paused: false };
      }
      this.render();
    }, 1000);
    // Shift position subtly every 2 minutes to prevent static burn-in
    this.shiftTimer = window.setInterval(() => {
      this.shiftStep += 1;
      this.applyShift();
    }, 120000);
    this.applyShift();
  }

  stop(): void {
    if (this.clockTimer !== null) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.shiftTimer !== null) {
      window.clearInterval(this.shiftTimer);
      this.shiftTimer = null;
    }
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.hideLoading();
    this.cancelProgressRafs();
  }

  showLoading(message: string, delayMs = 300): void {
    if (!this.loadingEl || !this.loadingTextEl) return;
    if (this.loadingTimer !== null) {
      window.clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    const reveal = () => {
      this.loadingTimer = null;
      if (this.loadingTextEl) this.loadingTextEl.textContent = message;
      if (this.loadingEl) this.loadingEl.classList.remove('hidden');
    };
    if (delayMs <= 0) {
      reveal();
    } else {
      this.loadingTimer = window.setTimeout(reveal, delayMs);
    }
  }

  hideLoading(): void {
    if (this.loadingTimer !== null) {
      window.clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    if (this.loadingEl) {
      this.loadingEl.classList.add('hidden');
    }
  }

  private cancelProgressRafs(): void {
    if (this.progressRaf1 !== null) {
      window.cancelAnimationFrame(this.progressRaf1);
      this.progressRaf1 = null;
    }
    if (this.progressRaf2 !== null) {
      window.cancelAnimationFrame(this.progressRaf2);
      this.progressRaf2 = null;
    }
  }

  update(frame: SlideFrame | null, settings: OverlaySettings): void {
    this.currentFrame = frame;
    this.currentSettings = settings;
    this.render();
  }

  setCountdown(remainingSec: number | null, paused: boolean): void {
    if (remainingSec === null) {
      this.countdown = null;
      this.deadlineMs = null;
    } else {
      this.countdown = { remainingSec: Math.max(0, Math.ceil(remainingSec)), paused };
      this.deadlineMs = paused ? null : Date.now() + remainingSec * 1000;
    }
    this.render();
  }

  setTransitioning(active: boolean): void {
    this.transitioning = active;
    if (!active) {
      if (this.pendingShift) {
        this.pendingShift = false;
        this.applyShift();
      }
      if (this.pendingRender) {
        this.pendingRender = false;
        this.render();
      }
    }
  }

  setUltraSmooth(enabled: boolean): void {
    if (this.ultraSmooth === enabled) return;
    this.ultraSmooth = enabled;
    if (enabled && this.progressEl && this.progressFillEl) {
      this.cancelProgressRafs();
      this.progressEl.classList.add('hidden');
      this.progressFillEl.style.transition = 'none';
      this.progressFillEl.style.transform = 'scaleX(0)';
    }
    this.render();
  }

  setShowProgressBar(enabled: boolean): void {
    this.showProgressBar = enabled;
    if (!enabled && this.progressEl && this.progressFillEl) {
      this.cancelProgressRafs();
      this.progressEl.classList.add('hidden');
      this.progressFillEl.style.transition = 'none';
      this.progressFillEl.style.transform = 'scaleX(0)';
    }
  }

  startProgressBar(durationMs: number, startRatio = 0): void {
    if (!this.progressEl || !this.progressFillEl) return;
    this.cancelProgressRafs();
    const safeDuration = Math.max(100, durationMs);
    this.deadlineMs = Date.now() + safeDuration;
    this.countdown = { remainingSec: Math.ceil(safeDuration / 1000), paused: false };
    this.render();

    if (this.ultraSmooth || !this.showProgressBar) {
      this.progressEl.classList.add('hidden');
      this.progressFillEl.style.transition = 'none';
      this.progressFillEl.style.transform = 'scaleX(0)';
      return;
    }

    const clampedStart = Math.max(0, Math.min(1, startRatio));
    const fill = this.progressFillEl;
    this.progressEl.classList.remove('hidden');
    fill.style.transition = 'none';
    fill.style.transform = `scaleX(${clampedStart})`;
    void fill.offsetWidth;

    this.progressRaf1 = window.requestAnimationFrame(() => {
      this.progressRaf1 = null;
      this.progressRaf2 = window.requestAnimationFrame(() => {
        this.progressRaf2 = null;
        fill.style.transition = `transform ${safeDuration}ms linear`;
        fill.style.transform = 'scaleX(1)';
      });
    });
  }

  pauseProgressBar(progressRatio: number): void {
    if (!this.progressEl || !this.progressFillEl) return;
    this.cancelProgressRafs();
    if (!this.showProgressBar || this.ultraSmooth) {
      this.progressEl.classList.add('hidden');
      return;
    }
    const clamped = Math.max(0, Math.min(1, progressRatio));
    this.progressEl.classList.remove('hidden');
    this.progressFillEl.style.transition = 'none';
    this.progressFillEl.style.transform = `scaleX(${clamped})`;
  }

  hideProgressBar(): void {
    if (!this.progressEl || !this.progressFillEl) return;
    this.cancelProgressRafs();
    this.deadlineMs = null;
    this.countdown = null;
    this.progressEl.classList.add('hidden');
    this.progressFillEl.style.transition = 'none';
    this.progressFillEl.style.transform = 'scaleX(0)';
    this.render();
  }

  toggleVisibility(): boolean {
    this.forceHidden = !this.forceHidden;
    this.render();
    return !this.forceHidden;
  }

  private applyShift(): void {
    if (this.transitioning) {
      this.pendingShift = true;
      return;
    }
    const pos = getPixelShiftPosition(this.shiftStep);
    this.infoEl.className = this.infoEl.className.replace(/\bcorner-(bl|br)\b/g, '').trim();
    this.infoEl.classList.add(pos.corner === 'bl' ? 'corner-bl' : 'corner-br');
    this.infoEl.style.transform = `translate3d(${pos.offsetX}px, ${pos.offsetY}px, 0)`;
  }

  private ensureInfoNodes(): void {
    if (!this.clockEl) {
      const clock = document.createElement('div');
      clock.className = 'info-clock';
      this.infoEl.appendChild(clock);
      this.clockEl = clock;
    }
    if (!this.metaEl) {
      const meta = document.createElement('div');
      meta.className = 'info-meta';
      this.infoEl.appendChild(meta);
      this.metaEl = meta;
    }
  }

  private render(): void {
    if (this.transitioning) {
      this.pendingRender = true;
      return;
    }
    if (this.forceHidden) {
      this.infoEl.classList.add('hidden');
      return;
    }
    const effectiveCountdown =
      this.ultraSmooth && (!this.countdown || !this.countdown.paused) ? null : this.countdown;
    const data = formatOverlayData(
      this.currentFrame,
      this.currentSettings,
      new Date(),
      effectiveCountdown
    );
    if (!data.visible) {
      if (this.metaEl && this.lastMetaText !== '') {
        this.metaEl.textContent = '';
        this.lastMetaText = '';
      }
      if (this.clockEl && this.lastClockText !== '') {
        this.clockEl.textContent = '';
        this.lastClockText = '';
      }
      this.infoEl.classList.add('hidden');
      return;
    }

    this.ensureInfoNodes();
    if (this.clockEl) {
      if (data.clockText) {
        if (this.lastClockText !== data.clockText) {
          this.clockEl.textContent = data.clockText;
          this.lastClockText = data.clockText;
        }
        this.clockEl.classList.remove('hidden');
      } else {
        if (this.lastClockText !== '') {
          this.clockEl.textContent = '';
          this.lastClockText = '';
        }
        this.clockEl.classList.add('hidden');
      }
    }
    if (this.metaEl) {
      if (data.metaText) {
        if (this.lastMetaText !== data.metaText) {
          this.metaEl.textContent = data.metaText;
          this.lastMetaText = data.metaText;
        }
        this.metaEl.classList.remove('hidden');
      } else {
        if (this.lastMetaText !== '') {
          this.metaEl.textContent = '';
          this.lastMetaText = '';
        }
        this.metaEl.classList.add('hidden');
      }
    }
    this.infoEl.classList.remove('hidden');
  }

  showToast(message: string, variant: 'warning' | 'info' = 'warning', sticky = false): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastEl.textContent = message;
    this.toastEl.className = variant === 'info' ? 'status-toast info' : 'status-toast';
    if (!sticky) {
      this.toastTimer = window.setTimeout(() => {
        this.toastTimer = null;
        this.hideToast();
      }, 4500);
    }
  }

  hideToast(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastEl.classList.add('hidden');
  }
}
