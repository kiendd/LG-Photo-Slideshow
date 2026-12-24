import { describe, expect, it, vi } from 'vitest';
import {
  TvApiClient,
  detectDefaultServerUrl,
  normalizeServerUrl,
  type EventSourceLike,
  type StorageLike
} from '../../tv-app/src/api.js';
import { DEFAULT_SETTINGS } from '../../shared/settings-schema.js';

function createMemoryStorage(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    }
  };
}

class FakeEventSource implements EventSourceLike {
  static instances: FakeEventSource[] = [];
  readonly url: string;
  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<(e: { data: string }) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (e: { data: string }) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(listener);
    this.listeners.set(type, arr);
  }

  emit(type: string, payload: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn({ data: JSON.stringify(payload) });
    }
  }

  close(): void {
    this.closed = true;
  }
}

describe('api client', () => {
  it('normalizes server URLs and detects default from storage or http origin', () => {
    expect(normalizeServerUrl('192.168.1.10:3456')).toBe('http://192.168.1.10:3456');
    expect(normalizeServerUrl('http://192.168.1.10:3456/')).toBe('http://192.168.1.10:3456');
    expect(normalizeServerUrl('   ')).toBeNull();
    expect(normalizeServerUrl('192.168.1.10')).toBe('http://192.168.1.10:3456');

    const storage = createMemoryStorage();
    expect(detectDefaultServerUrl(storage, { protocol: 'http:', origin: 'http://10.0.0.5:3456' })).toBe(
      'http://10.0.0.5:3456'
    );
    expect(detectDefaultServerUrl(storage, { protocol: 'file:', origin: 'null' })).toBeNull();

    storage.setItem('lg-slideshow:serverUrl', 'http://192.168.1.20:3456');
    expect(detectDefaultServerUrl(storage, { protocol: 'file:', origin: 'null' })).toBe(
      'http://192.168.1.20:3456'
    );
  });

  it('persists serverUrl, fetches endpoints, receives SSE updates, and reconnects with backoff', async () => {
    FakeEventSource.instances = [];
    const storage = createMemoryStorage();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/status')) {
        return {
          ok: true,
          json: async () => ({
            state: 'ready',
            usbRoot: '/usb',
            photoCount: 3,
            folderCount: 1,
            skippedCount: 0,
            updatedAt: '2026-12-24T00:00:00Z'
          })
        };
      }
      return { ok: true, json: async () => DEFAULT_SETTINGS };
    });

    const delays: number[] = [];
    const scheduled: Array<() => void> = [];
    const client = new TvApiClient({
      storage,
      fetchImpl: fetchMock as unknown as typeof fetch,
      createEventSource: (url) => new FakeEventSource(url),
      setTimeoutFn: ((fn: () => void, ms: number) => {
        delays.push(ms);
        scheduled.push(fn);
        return scheduled.length;
      }) as unknown as typeof setTimeout,
      clearTimeoutFn: (() => {}) as unknown as typeof clearTimeout
    });

    client.saveServerUrl('192.168.1.50:3456');
    expect(client.loadServerUrl()).toBe('http://192.168.1.50:3456');
    expect(client.getImageUrl('abc123', 1920)).toBe('http://192.168.1.50:3456/api/image/abc123?max=1920');
    expect(client.getQrUrl()).toBe('http://192.168.1.50:3456/api/qr.svg');
    expect(await client.testConnection('192.168.1.50:3456')).toBe(true);

    const connStates: string[] = [];
    const receivedSettings: unknown[] = [];
    const disconnect = client.connectEvents({
      onConnectionChange: (s) => connStates.push(s),
      onSettings: (s) => receivedSettings.push(s)
    });

    const es1 = FakeEventSource.instances[0];
    es1.onopen?.();
    es1.emit('settings:updated', { ...DEFAULT_SETTINGS, slideDurationSec: 15 });
    expect(connStates).toEqual(['connected']);
    expect(receivedSettings).toHaveLength(1);

    // Simulate drop -> exponential backoff 1000ms -> 2000ms
    es1.onerror?.();
    expect(connStates[connStates.length - 1]).toBe('reconnecting');
    expect(delays).toEqual([1000]);
    scheduled.shift()?.();

    const es2 = FakeEventSource.instances[1];
    expect(es2.url).toBe('http://192.168.1.50:3456/api/events');
    es2.onerror?.();
    expect(delays).toEqual([1000, 2000]);

    disconnect();
    expect(es2.closed).toBe(true);
  });
});

import { mapKeyToAction } from '../../tv-app/src/remote.js';

describe('remote controller', () => {
  it('maps LG webOS key codes correctly while playing slideshow', () => {
    expect(mapKeyToAction({ keyCode: 37, key: 'ArrowLeft' }, 'playing')).toBe('prev');
    expect(mapKeyToAction({ keyCode: 39, key: 'ArrowRight' }, 'playing')).toBe('next');
    expect(mapKeyToAction({ keyCode: 13, key: 'Enter' }, 'playing')).toBe('toggle-controls');
    expect(mapKeyToAction({ keyCode: 415, key: 'MediaPlay' }, 'playing')).toBe('toggle-controls');
    expect(mapKeyToAction({ keyCode: 19, key: 'MediaPause' }, 'playing')).toBe('toggle-controls');
    expect(mapKeyToAction({ keyCode: 32, key: ' ' }, 'playing')).toBe('toggle-controls');
    expect(mapKeyToAction({ keyCode: 38, key: 'ArrowUp' }, 'playing')).toBe('toggle-overlay');
    expect(mapKeyToAction({ keyCode: 40, key: 'ArrowDown' }, 'playing')).toBe('toggle-overlay');
    expect(mapKeyToAction({ keyCode: 457, key: 'Info' }, 'playing')).toBe('toggle-overlay');
    expect(mapKeyToAction({ keyCode: 461, key: 'GoBack' }, 'playing')).toBe('confirm-exit');
    expect(mapKeyToAction({ keyCode: 27, key: 'Escape' }, 'playing')).toBe('confirm-exit');
  });

  it('maps navigation and back actions correctly inside menus and setup', () => {
    expect(mapKeyToAction({ keyCode: 37, key: 'ArrowLeft' }, 'menu')).toBe('focus-prev');
    expect(mapKeyToAction({ keyCode: 39, key: 'ArrowRight' }, 'menu')).toBe('focus-next');
    expect(mapKeyToAction({ keyCode: 38, key: 'ArrowUp' }, 'menu')).toBe('focus-prev');
    expect(mapKeyToAction({ keyCode: 40, key: 'ArrowDown' }, 'menu')).toBe('focus-next');
    expect(mapKeyToAction({ keyCode: 13, key: 'Enter' }, 'menu')).toBe('activate');
    expect(mapKeyToAction({ keyCode: 461, key: 'GoBack' }, 'menu')).toBe('close');
    expect(mapKeyToAction({ keyCode: 461, key: 'GoBack' }, 'exit-confirm')).toBe('close');
    expect(mapKeyToAction({ keyCode: 37, key: 'ArrowLeft' }, 'setup')).toBe('none');
  });
});

import {
  cycleNextLayout,
  cycleOptionValue,
  formatSettingDisplay,
  toggleFolderSelection
} from '../../tv-app/src/ui-controls.js';

describe('tv controls helpers', () => {
  it('cycles layout modes, option lists, and toggles folder selections cleanly', () => {
    expect(cycleNextLayout('smart-auto')).toBe('single');
    expect(cycleNextLayout('mix')).toBe('smart-auto');
    expect(cycleOptionValue([5, 10, 15, 30], 10)).toBe(15);
    expect(cycleOptionValue([5, 10, 15, 30], 30)).toBe(5);
    expect(toggleFolderSelection([], 'Trip')).toEqual(['Trip']);
    expect(toggleFolderSelection(['Trip'], 'Trip')).toEqual([]);
    expect(toggleFolderSelection(['Trip'], 'Family')).toEqual(['Trip', 'Family']);
    expect(formatSettingDisplay('fitMode', 'fit-blur')).toBe('Fit nền mờ');
    expect(formatSettingDisplay('maxResolution', 1920)).toBe('1080p (1920px)');
  });
});

import { formatOverlayData, getPixelShiftPosition } from '../../tv-app/src/overlay.js';
import { KeepAwakeController, SILENT_MP4_DATA_URI } from '../../tv-app/src/keep-awake.js';

describe('info overlay and keep-awake', () => {
  it('formats clock, photo date, and album name according to overlay settings', () => {
    const frame = {
      layout: 'single' as const,
      photos: [
        {
          id: 'p1',
          relPath: 'DaLat/img1.jpg',
          filename: 'img1.jpg',
          folder: 'DaLat',
          album: 'DaLat',
          width: 1920,
          height: 1080,
          orientation: 'landscape' as const,
          exifOrientation: 1,
          takenAt: '2024-08-15T14:30:00',
          mtimeMs: 0,
          sizeBytes: 100
        }
      ]
    };

    const now = new Date('2026-12-24T09:05:00');
    const full = formatOverlayData(frame, { showClock: true, showDate: true, showAlbum: true }, now);
    expect(full.visible).toBe(true);
    expect(full.clockText).toBe('09:05');
    expect(full.metaText).toContain('15/08/2024');
    expect(full.metaText).toContain('DaLat');

    const withCountdown = formatOverlayData(
      frame,
      { showClock: true, showDate: true, showAlbum: true },
      now,
      { remainingSec: 7, paused: false }
    );
    expect(withCountdown.metaText).toContain('Còn 7s');

    const withPaused = formatOverlayData(
      frame,
      { showClock: false, showDate: false, showAlbum: false },
      now,
      { remainingSec: 7, paused: true }
    );
    expect(withPaused.visible).toBe(true);
    expect(withPaused.metaText).toContain('Tạm dừng');

    const hidden = formatOverlayData(
      frame,
      { showClock: false, showDate: false, showAlbum: false },
      now
    );
    expect(hidden.visible).toBe(false);
  });

  it('cycles pixel-shift corner and pixel offsets to avoid static burn-in', () => {
    const p0 = getPixelShiftPosition(0);
    const p1 = getPixelShiftPosition(1);
    const p2 = getPixelShiftPosition(2);
    expect(p0).not.toEqual(p1);
    expect(p1.corner).not.toBe(p2.corner);
  });

  it('configures inline silent 1x1 looping MP4 data URI for KeepAwakeController', () => {
    expect(SILENT_MP4_DATA_URI.startsWith('data:video/mp4;base64,')).toBe(true);
    const fakeVideo = {
      autoplay: false,
      loop: false,
      muted: false,
      playsInline: false,
      src: '',
      style: {} as CSSStyleDeclaration,
      setAttribute: vi.fn(),
      play: vi.fn(async () => {}),
      pause: vi.fn()
    };
    const ctrl = new KeepAwakeController(fakeVideo as unknown as HTMLVideoElement);
    ctrl.enable();
    expect(fakeVideo.loop).toBe(true);
    expect(fakeVideo.muted).toBe(true);
    expect(fakeVideo.play).toHaveBeenCalledTimes(1);
    ctrl.disable();
    expect(fakeVideo.pause).toHaveBeenCalledTimes(1);
  });
});
