export type UiMode = 'setup' | 'playing' | 'menu' | 'qr' | 'exit-confirm';

export type RemoteAction =
  | 'prev'
  | 'next'
  | 'toggle-controls'
  | 'toggle-overlay'
  | 'confirm-exit'
  | 'focus-prev'
  | 'focus-next'
  | 'activate'
  | 'close'
  | 'none';

export interface KeyEventLike {
  keyCode?: number;
  key?: string;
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
    return 'none';
  }

  if (mode === 'qr' || mode === 'exit-confirm') {
    if (isBackKey(e)) return 'close';
    if (e.keyCode === KEY_LEFT || e.keyCode === KEY_UP) return 'focus-prev';
    if (e.keyCode === KEY_RIGHT || e.keyCode === KEY_DOWN) return 'focus-next';
    if (e.keyCode === KEY_ENTER || e.key === 'Enter') return 'activate';
    return 'none';
  }

  if (mode === 'menu') {
    if (isBackKey(e)) return 'close';
    if (e.keyCode === KEY_LEFT || e.keyCode === KEY_UP) return 'focus-prev';
    if (e.keyCode === KEY_RIGHT || e.keyCode === KEY_DOWN) return 'focus-next';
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

export function moveFocusWithin(container: HTMLElement, delta: -1 | 1): void {
  const items = Array.prototype.slice.call(
    container.querySelectorAll('[data-focusable="true"]')
  ) as HTMLElement[];
  if (items.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  let idx = active ? items.indexOf(active) : -1;
  if (idx === -1) {
    idx = 0;
  } else {
    idx = (idx + delta + items.length) % items.length;
  }
  items[idx].focus();
}

export function focusFirst(container: HTMLElement): void {
  const first = container.querySelector('[data-focusable="true"]') as HTMLElement | null;
  if (first) first.focus();
}
