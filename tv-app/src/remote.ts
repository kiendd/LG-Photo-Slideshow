export type UiMode = 'setup' | 'playing' | 'menu' | 'qr' | 'exit-confirm';

export type FocusDirection = 'left' | 'right' | 'up' | 'down';

export type RemoteAction =
  | 'prev'
  | 'next'
  | 'toggle-controls'
  | 'toggle-overlay'
  | 'confirm-exit'
  | 'focus-left'
  | 'focus-right'
  | 'focus-up'
  | 'focus-down'
  | 'activate'
  | 'close'
  | 'none';

export interface KeyEventLike {
  keyCode?: number;
  key?: string;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

const KEY_LEFT = 37;
const KEY_UP = 38;
const KEY_RIGHT = 39;
const KEY_DOWN = 40;
const KEY_ENTER = 13;
const KEY_SPACE = 32;
const KEY_BACK_WEBOS = 461;
const KEY_ESCAPE = 27;
const KEY_BACKSPACE = 8;
const KEY_PLAY = 415;
const KEY_PAUSE = 19;
const KEY_PLAY_PAUSE_ALT = 10252;
const KEY_INFO = 457;

function isBackKey(e: KeyEventLike): boolean {
  return (
    e.keyCode === KEY_BACK_WEBOS ||
    e.keyCode === KEY_ESCAPE ||
    e.keyCode === KEY_BACKSPACE ||
    e.key === 'GoBack' ||
    e.key === 'Escape' ||
    e.key === 'Backspace'
  );
}

function isPlayPauseKey(e: KeyEventLike): boolean {
  return (
    e.keyCode === KEY_PLAY ||
    e.keyCode === KEY_PAUSE ||
    e.keyCode === KEY_PLAY_PAUSE_ALT ||
    e.keyCode === KEY_SPACE ||
    e.key === 'MediaPlay' ||
    e.key === 'MediaPause' ||
    e.key === 'MediaPlayPause' ||
    e.key === ' '
  );
}

function isInfoKey(e: KeyEventLike): boolean {
  return e.keyCode === KEY_INFO || e.key === 'Info' || e.key === 'i' || e.key === 'I';
}

export function mapKeyToAction(e: KeyEventLike, mode: UiMode): RemoteAction {
  if (mode === 'setup') {
    if (isBackKey(e)) return 'close';
    return 'none';
  }

  if (mode === 'qr' || mode === 'exit-confirm' || mode === 'menu') {
    if (isBackKey(e)) return 'close';
    if (e.keyCode === KEY_LEFT || e.key === 'ArrowLeft') return 'focus-left';
    if (e.keyCode === KEY_RIGHT || e.key === 'ArrowRight') return 'focus-right';
    if (e.keyCode === KEY_UP || e.key === 'ArrowUp') return 'focus-up';
    if (e.keyCode === KEY_DOWN || e.key === 'ArrowDown') return 'focus-down';
    if (e.keyCode === KEY_ENTER || e.key === 'Enter') return 'activate';
    return 'none';
  }

  // Playing mode
  if (isBackKey(e)) return 'confirm-exit';
  if (e.keyCode === KEY_LEFT || e.key === 'ArrowLeft') return 'prev';
  if (e.keyCode === KEY_RIGHT || e.key === 'ArrowRight') return 'next';
  if (e.keyCode === KEY_ENTER || e.key === 'Enter' || isPlayPauseKey(e)) {
    return 'toggle-controls';
  }
  if (
    e.keyCode === KEY_UP ||
    e.keyCode === KEY_DOWN ||
    e.key === 'ArrowUp' ||
    e.key === 'ArrowDown' ||
    isInfoKey(e)
  ) {
    return 'toggle-overlay';
  }

  return 'none';
}

export function pickNextFocusIndex(
  rects: RectLike[],
  currentIdx: number,
  direction: FocusDirection
): number {
  if (rects.length === 0) return -1;
  if (currentIdx < 0 || currentIdx >= rects.length) return 0;

  const cur = rects[currentIdx];
  const curCx = cur.left + cur.width / 2;
  const curCy = cur.top + cur.height / 2;

  let bestIdx = -1;
  let bestScore = Infinity;

  for (let i = 0; i < rects.length; i++) {
    if (i === currentIdx) continue;
    const r = rects[i];
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - curCx;
    const dy = cy - curCy;

    let primary = 0;
    let secondary = 0;
    if (direction === 'left') {
      if (dx >= -2) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'right') {
      if (dx <= 2) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'up') {
      if (dy >= -2) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    } else {
      if (dy <= 2) continue;
      primary = dy;
      secondary = Math.abs(dx);
    }

    // Weight perpendicular drift more heavily so rows/columns feel natural
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx !== -1) return bestIdx;
  // Linear wrap fallback for single-row bars or edge presses
  const step = direction === 'left' || direction === 'up' ? -1 : 1;
  return (currentIdx + step + rects.length) % rects.length;
}

export function moveFocus2D(container: HTMLElement, direction: FocusDirection): void {
  const items = Array.prototype.slice.call(
    container.querySelectorAll('[data-focusable="true"]')
  ) as HTMLElement[];
  if (items.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  const currentIdx = active ? items.indexOf(active) : -1;
  const rects = items.map((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  const nextIdx = pickNextFocusIndex(rects, currentIdx, direction);
  if (nextIdx >= 0 && items[nextIdx]) {
    items[nextIdx].focus();
    if (typeof items[nextIdx].scrollIntoView === 'function') {
      items[nextIdx].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
}

export function focusFirst(container: HTMLElement): void {
  const first = container.querySelector('[data-focusable="true"]') as HTMLElement | null;
  if (first) first.focus();
}
