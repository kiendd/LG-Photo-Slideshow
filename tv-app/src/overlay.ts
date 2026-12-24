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
  { corner: 'bl', offsetX: 8, offsetY: -6 },
  { corner: 'br', offsetX: 0, offsetY: 0 },
  { corner: 'br', offsetX: -8, offsetY: -6 },
  { corner: 'bl', offsetX: 4, offsetY: -10 },
  { corner: 'br', offsetX: -4, offsetY: -10 }
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatPhotoDate(iso?: string): string | null {
  if (!iso) return null;
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatOverlayData(
  frame: SlideFrame | null,
  settings: OverlaySettings,
  now: Date = new Date()
): OverlayData {
  const clockText = settings.showClock ? `${pad2(now.getHours())}:${pad2(now.getMinutes())}` : '';

  const parts: string[] = [];
  if (frame && frame.photos.length > 0) {
    const primary = frame.photos[0];
    if (settings.showDate) {
      const formatted = formatPhotoDate(primary.takenAt);
      if (formatted) parts.push(formatted);
    }
    if (settings.showAlbum) {
      const albums: string[] = [];
      for (const p of frame.photos) {
        if (p.album && albums.indexOf(p.album) === -1) {
          albums.push(p.album);
        }
      }
      if (albums.length > 0) {
        parts.push(albums.join(' • '));
      }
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

export class InfoOverlayController {
  private readonly infoEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private forceHidden = false;
  private currentFrame: SlideFrame | null = null;
  private currentSettings: OverlaySettings = { showClock: true, showDate: true, showAlbum: true };
  private shiftStep = 0;
  private clockTimer: number | null = null;
  private shiftTimer: number | null = null;
  private toastTimer: number | null = null;

  constructor(infoEl: HTMLElement, toastEl: HTMLElement) {
    this.infoEl = infoEl;
    this.toastEl = toastEl;
  }

  start(): void {
    this.stop();
    this.render();
    this.clockTimer = window.setInterval(() => this.render(), 15000);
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
  }

  update(frame: SlideFrame | null, settings: OverlaySettings): void {
    this.currentFrame = frame;
    this.currentSettings = settings;
    this.render();
  }

  toggleVisibility(): boolean {
    this.forceHidden = !this.forceHidden;
    this.render();
    return !this.forceHidden;
  }

  private applyShift(): void {
    const pos = getPixelShiftPosition(this.shiftStep);
    this.infoEl.className = this.infoEl.className.replace(/\bcorner-(bl|br)\b/g, '').trim();
    this.infoEl.classList.add(pos.corner === 'bl' ? 'corner-bl' : 'corner-br');
    this.infoEl.style.transform = `translate3d(${pos.offsetX}px, ${pos.offsetY}px, 0)`;
  }

  private render(): void {
    if (this.forceHidden) {
      this.infoEl.classList.add('hidden');
      return;
    }
    const data = formatOverlayData(this.currentFrame, this.currentSettings, new Date());
    if (!data.visible) {
      this.infoEl.classList.add('hidden');
      return;
    }

    this.infoEl.innerHTML = '';
    if (data.clockText) {
      const clock = document.createElement('div');
      clock.className = 'info-clock';
      clock.textContent = data.clockText;
      this.infoEl.appendChild(clock);
    }
    if (data.metaText) {
      const meta = document.createElement('div');
      meta.className = 'info-meta';
      meta.textContent = data.metaText;
      this.infoEl.appendChild(meta);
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
