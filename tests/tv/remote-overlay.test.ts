import { describe, expect, it, vi } from 'vitest';
import {
  TvApiClient,
  detectDefaultServerUrl,
  normalizeServerUrl,
  reconcileSettings,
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
    expect(client.getQrUrl()).toContain('http://192.168.1.50:3456/api/qr.svg?deviceId=');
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
    expect(es2.url).toContain('http://192.168.1.50:3456/api/events?deviceId=');
    es2.onerror?.();
    expect(delays).toEqual([1000, 2000]);

    disconnect();
    expect(es2.closed).toBe(true);
  });

  it('fetches planned slides via /api/slides and passes reshuffle=1 when requested', async () => {
    const storage = createMemoryStorage();
    const calledUrls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calledUrls.push(url);
      return {
        ok: true,
        json: async () => ({
          frames: [],
          totalPhotos: 0,
          revision: 'rev1',
          status: {
            state: 'ready',
            usbRoot: '/usb',
            photoCount: 0,
            folderCount: 0,
            skippedCount: 0,
            updatedAt: '2026-12-24T00:00:00Z'
          }
        })
      };
    });

    const client = new TvApiClient({
      storage,
      fetchImpl: fetchMock as unknown as typeof fetch,
      createEventSource: (url) => new FakeEventSource(url),
      setTimeoutFn: (() => 0) as unknown as typeof setTimeout,
      clearTimeoutFn: (() => {}) as unknown as typeof clearTimeout,
      baseUrl: 'http://192.168.1.50:3456'
    });

    const res1 = await client.getSlides();
    expect(res1.revision).toBe('rev1');
    const res2 = await client.getSlides(true);
    expect(res2.totalPhotos).toBe(0);
    expect(calledUrls[0]).toContain('http://192.168.1.50:3456/api/slides?deviceId=');
    expect(calledUrls[1]).toContain('http://192.168.1.50:3456/api/slides?deviceId=');
    expect(calledUrls[1]).toContain('reshuffle=1');
  });

  it('persists deviceId & local settings, filters foreign SSE events, builds per-device QR, and reconciles timestamps', () => {
    FakeEventSource.instances = [];
    const storage = createMemoryStorage();
    const client = new TvApiClient({
      storage,
      fetchImpl: vi.fn(async () => ({ ok: true, json: async () => DEFAULT_SETTINGS })) as unknown as typeof fetch,
      createEventSource: (url) => new FakeEventSource(url),
      setTimeoutFn: (() => 1) as unknown as typeof setTimeout,
      clearTimeoutFn: (() => {}) as unknown as typeof clearTimeout,
      baseUrl: 'http://192.168.1.50:3456',
      deviceId: 'webtv-123'
    });

    expect(client.getDeviceId()).toBe('webtv-123');
    expect(client.getQrUrl()).toContain('deviceId=webtv-123');
    expect(client.getConfigPageUrl()).toBe('http://192.168.1.50:3456/config?device=webtv-123');

    client.saveLocalSettings({ ...DEFAULT_SETTINGS, slideDurationSec: 42 }, 5000);
    const local = client.loadLocalSettings();
    expect(local?.settings.slideDurationSec).toBe(42);
    expect(local?.updatedAt).toBe(5000);

    expect(reconcileSettings(false, 0, 100)).toBe('use-remote');
    expect(reconcileSettings(true, 100, 200)).toBe('use-remote');
    expect(reconcileSettings(true, 300, 200)).toBe('push-local');
    expect(reconcileSettings(true, 200, 200)).toBe('keep-local');

    const received: number[] = [];
    const cmds: string[] = [];
    const disconnect = client.connectEvents({
      onSettings: (s) => received.push(s.slideDurationSec),
      onMusicCommand: (c) => cmds.push(c.action)
    });
    const es = FakeEventSource.instances[0];
    // Event for another device MUST be ignored
    es.emit('settings:updated', { ...DEFAULT_SETTINGS, deviceId: 'mac-other', slideDurationSec: 99 });
    es.emit('music:command', { action: 'prev', deviceId: 'mac-other' });
    // Event for this device MUST be accepted
    es.emit('settings:updated', { ...DEFAULT_SETTINGS, deviceId: 'webtv-123', slideDurationSec: 17 });
    es.emit('music:command', { action: 'next', deviceId: 'webtv-123' });
    expect(received).toEqual([17]);
    expect(cmds).toEqual(['next']);
    disconnect();
  });
});

import { mapKeyToAction, pickNextFocusIndex } from '../../tv-app/src/remote.js';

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
    expect(mapKeyToAction({ keyCode: 37, key: 'ArrowLeft' }, 'menu')).toBe('focus-left');
    expect(mapKeyToAction({ keyCode: 39, key: 'ArrowRight' }, 'menu')).toBe('focus-right');
    expect(mapKeyToAction({ keyCode: 38, key: 'ArrowUp' }, 'menu')).toBe('focus-up');
    expect(mapKeyToAction({ keyCode: 40, key: 'ArrowDown' }, 'menu')).toBe('focus-down');
    expect(mapKeyToAction({ keyCode: 13, key: 'Enter' }, 'menu')).toBe('activate');
    expect(mapKeyToAction({ keyCode: 461, key: 'GoBack' }, 'menu')).toBe('close');
    expect(mapKeyToAction({ keyCode: 461, key: 'GoBack' }, 'exit-confirm')).toBe('close');
    expect(mapKeyToAction({ keyCode: 37, key: 'ArrowLeft' }, 'setup')).toBe('none');
  });

  it('picks 2D neighbors accurately inside a 2-column settings grid and pauses only when appropriate', () => {
    // 2x2 grid rects: [0:(0,0), 1:(200,0), 2:(0,80), 3:(200,80)]
    const rects = [
      { left: 0, top: 0, width: 180, height: 60 },
      { left: 200, top: 0, width: 180, height: 60 },
      { left: 0, top: 80, width: 180, height: 60 },
      { left: 200, top: 80, width: 180, height: 60 }
    ];
    expect(pickNextFocusIndex(rects, 0, 'right')).toBe(1);
    expect(pickNextFocusIndex(rects, 0, 'down')).toBe(2);
    expect(pickNextFocusIndex(rects, 3, 'left')).toBe(2);
    expect(pickNextFocusIndex(rects, 3, 'up')).toBe(1);
  });
});

import {
  TvControlsUi,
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
    expect(formatSettingDisplay('fitMode', 'fill')).toBe('Lấp đầy (cắt gọn)');
    expect(formatSettingDisplay('displayPreset', 'slideshow')).toBe('Slideshow gia đình');
    expect(formatSettingDisplay('displayPreset', 'digital-frame')).toBe('Khung tranh kỹ thuật số');
    expect(formatSettingDisplay('displayPreset', 'party')).toBe('Tiệc / Trưng bày');
    expect(formatSettingDisplay('displayPreset', 'custom')).toBe('Tuỳ chỉnh');
    expect(formatSettingDisplay('maxResolution', 1920)).toBe('1080p (1920px)');
    expect(formatSettingDisplay('performanceMode', 'balanced')).toBe('Cân bằng');
    expect(formatSettingDisplay('performanceMode', 'ultra-smooth')).toBe('Siêu mượt');
    expect(formatSettingDisplay('slideDurationMode', 'fixed')).toBe('Cố định');
    expect(formatSettingDisplay('slideDurationMode', 'random')).toBe('Ngẫu nhiên');
    expect(formatSettingDisplay('transitionType', 'random-gentle')).toBe('Ngẫu nhiên êm dịu');
    expect(formatSettingDisplay('kenBurnsMode', 'pan-horizontal')).toBe('Lia ngang');
    expect(formatSettingDisplay('kenBurnsMode', 'pan-vertical')).toBe('Lia dọc');
    expect(formatSettingDisplay('transitionDurationMode', 'random')).toBe('Ngẫu nhiên (0,7–1,5s)');
    expect(formatSettingDisplay('frameUpdateMode', 'single-cell')).toBe('Đổi từng ô');
    expect(formatSettingDisplay('frameUpdateMode', 'whole-frame')).toBe('Đổi cả khung');
    expect(formatSettingDisplay('smartAutoBalance', 'balanced')).toBe('Cân bằng');
    expect(formatSettingDisplay('smartAutoBalance', 'collage-first')).toBe('Ưu tiên ghép nhiều ảnh');
    expect(formatSettingDisplay('smartAutoBalance', 'single-first')).toBe('Ưu tiên 1 ảnh lớn');
  });

  it('opens TvControlsUi on Mode-First hub with 4 cards and supports tiered handleBack', () => {
    interface FakeEl {
      tagName: string;
      type: string;
      className: string;
      textContent: string;
      innerHTML: string;
      style: Record<string, string>;
      attrs: Record<string, string>;
      children: FakeEl[];
      onclick: (() => void) | null;
      classList: { add: (c: string) => void; remove: (c: string) => void; contains: (c: string) => boolean };
      setAttribute: (k: string, v: string) => void;
      appendChild: (c: FakeEl) => FakeEl;
      querySelectorAll: (sel: string) => FakeEl[];
      querySelector: (sel: string) => FakeEl | null;
      focus: () => void;
    }
    const makeEl = (tag: string): FakeEl => {
      const classes = new Set<string>();
      const el: FakeEl = {
        tagName: tag.toUpperCase(),
        type: '',
        className: '',
        textContent: '',
        innerHTML: '',
        style: {},
        attrs: {},
        children: [],
        onclick: null,
        classList: {
          add: (c) => { classes.add(c); },
          remove: (c) => { classes.delete(c); },
          contains: (c) => classes.has(c)
        },
        setAttribute: (k, v) => { el.attrs[k] = v; },
        appendChild: (c) => { el.children.push(c); return c; },
        querySelectorAll: (sel) => {
          const out: FakeEl[] = [];
          const walk = (n: FakeEl) => {
            for (const c of n.children) {
              if (sel === '[data-focusable="true"]' && c.attrs['data-focusable'] === 'true') {
                out.push(c);
              }
              walk(c);
            }
          };
          walk(el);
          return out;
        },
        querySelector: (sel) => el.querySelectorAll(sel)[0] ?? null,
        focus: () => {}
      };
      return el;
    };

    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      activeElement: null,
      createElement: (tag: string) => makeEl(tag)
    };
    try {
      let cur = { ...DEFAULT_SETTINGS, overlay: { ...DEFAULT_SETTINGS.overlay }, music: { ...DEFAULT_SETTINGS.music } };
      const settingsOverlay = makeEl('div');
      const ui = new TvControlsUi(
        {
          quickBar: makeEl('div') as unknown as HTMLElement,
          settingsOverlay: settingsOverlay as unknown as HTMLElement,
          qrModal: makeEl('div') as unknown as HTMLElement,
          exitModal: makeEl('div') as unknown as HTMLElement
        },
        {
          getSettings: () => cur,
          getFolders: () => [{ path: 'DaLat', name: 'DaLat', photoCount: 2, totalPhotoCount: 2 }],
          isPaused: () => false,
          getQrImageUrl: () => '/api/qr.svg',
          getConfigUrl: () => 'http://pi/config',
          onTogglePause: () => {},
          onUpdateSettings: (patch) => { cur = { ...cur, ...patch }; },
          onOpenSettings: () => {},
          onOpenQr: () => {},
          onOpenServerSetup: () => {},
          onCloseAll: () => {},
          onExitApp: () => {}
        }
      );

      ui.showSettingsOverlay();
      expect(ui.getSettingsView()).toBe('hub');
      const hubButtons = settingsOverlay.querySelectorAll('[data-focusable="true"]');
      const customCard = hubButtons.find((b) => b.attrs['data-mode-card'] === 'custom');
      const frameCard = hubButtons.find((b) => b.attrs['data-mode-card'] === 'digital-frame');
      expect(customCard).toBeDefined();
      expect(frameCard).toBeDefined();

      // Clicking a preset applies it immediately while remaining on hub
      frameCard!.onclick!();
      expect(cur.layoutMode).toBe('single');
      expect(ui.getSettingsView()).toBe('hub');

      // First Back on hub returns false (caller closes modal)
      expect(ui.handleBack()).toBe(false);

      // Drilling into custom opens details; Back returns to hub first
      customCard!.onclick!();
      expect(ui.getSettingsView()).toBe('details');

      // When performanceMode is ultra-smooth, warning note is shown in details view
      cur = { ...cur, performanceMode: 'ultra-smooth' };
      ui.refreshSettingsIfOpen();
      const texts: string[] = [];
      const collect = (n: FakeEl) => {
        if (n.textContent) texts.push(n.textContent);
        for (const c of n.children) collect(c);
      };
      collect(settingsOverlay);
      expect(texts.some((t) => t.includes('Siêu mượt') && t.includes('Cân bằng'))).toBe(true);
      expect(texts.some((t) => t.includes('Kiểu đổi ảnh khung ghép'))).toBe(true);
      expect(texts.some((t) => t.includes('Chế độ tốc độ chuyển cảnh'))).toBe(true);

      expect(ui.handleBack()).toBe(true);
      expect(ui.getSettingsView()).toBe('hub');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });
});

import {
  InfoOverlayController,
  PauseCoordinator,
  formatOverlayData,
  getPixelShiftPosition
} from '../../tv-app/src/overlay.js';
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
    const full = formatOverlayData(
      frame,
      { showClock: true, showDate: true, showAlbum: true, showLocation: true },
      now
    );
    expect(full.visible).toBe(true);
    expect(full.clockText).toBe('09:05');
    expect(full.metaText).toContain('15/08/2024 14:30');
    expect(full.metaText).toContain('DaLat');

    // Collage frame with multiple photos deduplicates locations and respects showLocation
    const collageFrame = {
      layout: 'pair' as const,
      photos: [
        { ...frame.photos[0], id: 'p1', location: 'Đà Lạt, Lâm Đồng' },
        { ...frame.photos[0], id: 'p2', location: 'Đà Lạt, Lâm Đồng' },
        { ...frame.photos[0], id: 'p3', location: 'Hội An, Quảng Nam' }
      ]
    };
    const withLoc = formatOverlayData(
      collageFrame,
      { showClock: false, showDate: false, showAlbum: false, showLocation: true },
      now
    );
    expect(withLoc.visible).toBe(true);
    expect(withLoc.metaText).toBe('📍 Đà Lạt, Lâm Đồng • Hội An, Quảng Nam');

    const noLoc = formatOverlayData(
      collageFrame,
      { showClock: false, showDate: false, showAlbum: false, showLocation: false },
      now
    );
    expect(noLoc.visible).toBe(false);

    const withCountdown = formatOverlayData(
      frame,
      { showClock: true, showDate: true, showAlbum: true, showLocation: true },
      now,
      { remainingSec: 7, paused: false }
    );
    expect(withCountdown.metaText).toContain('Còn 7s');

    const withPaused = formatOverlayData(
      frame,
      { showClock: false, showDate: false, showAlbum: false, showLocation: false },
      now,
      { remainingSec: 7, paused: true }
    );
    expect(withPaused.visible).toBe(true);
    expect(withPaused.metaText).toContain('Tạm dừng');

    const hidden = formatOverlayData(
      frame,
      { showClock: false, showDate: false, showAlbum: false, showLocation: false },
      now
    );
    expect(hidden.visible).toBe(false);

    // Hide placeholder "Root" / "root" / empty album even when showAlbum is enabled
    const rootFrame = {
      layout: 'single' as const,
      photos: [
        { ...frame.photos[0], id: 'r1', album: 'Root' },
        { ...frame.photos[0], id: 'r2', album: 'root' },
        { ...frame.photos[0], id: 'r3', album: '' }
      ]
    };
    const rootOnly = formatOverlayData(
      rootFrame,
      { showClock: false, showDate: false, showAlbum: true, showLocation: false },
      now
    );
    expect(rootOnly.visible).toBe(false);
    expect(rootOnly.metaText).toBe('');
  });

  it('cycles pixel-shift corner and pixel offsets to avoid static burn-in', () => {
    const p0 = getPixelShiftPosition(0);
    const p1 = getPixelShiftPosition(1);
    const p2 = getPixelShiftPosition(2);
    expect(p0).not.toEqual(p1);
    expect(p1.corner).not.toBe(p2.corner);
    for (let i = 0; i < 6; i++) {
      const p = getPixelShiftPosition(i);
      expect(Math.abs(p.offsetX)).toBeLessThanOrEqual(6);
      expect(p.offsetY).toBeGreaterThanOrEqual(-6);
      expect(p.offsetY).toBeLessThanOrEqual(0);
    }
  });

  it('separates manual pause from menu auto-pause cleanly', () => {
    const p = new PauseCoordinator();
    expect(p.isPaused()).toBe(false);

    // Opening menu pauses, closing resumes
    expect(p.enterMenu()).toBe(true);
    expect(p.isPaused()).toBe(true);
    expect(p.exitMenu()).toBe(false);
    expect(p.isPaused()).toBe(false);

    // Manual pause stays paused even after opening and closing menu
    p.setManualPaused(true);
    p.enterMenu();
    expect(p.exitMenu()).toBe(true);
    expect(p.isPaused()).toBe(true);
  });

  it('reuses DOM elements inside InfoOverlayController without rebuilding innerHTML on updates', () => {
    interface FakeEl {
      tagName: string;
      className: string;
      textContent: string;
      innerHTML: string;
      children: FakeEl[];
      style: Record<string, string>;
      classList: {
        add: (c: string) => void;
        remove: (c: string) => void;
        contains: (c: string) => boolean;
      };
      appendChild: (child: FakeEl) => FakeEl;
    }
    const makeFakeEl = (tag: string): FakeEl => {
      const classes = new Set<string>();
      const el: FakeEl = {
        tagName: tag,
        className: '',
        textContent: '',
        innerHTML: '',
        children: [],
        style: {},
        classList: {
          add: (c: string) => {
            classes.add(c);
          },
          remove: (c: string) => {
            classes.delete(c);
          },
          contains: (c: string) => classes.has(c)
        },
        appendChild: (child: FakeEl) => {
          el.children.push(child);
          return child;
        }
      };
      return el;
    };

    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => makeFakeEl(tag)
    };
    try {
      const infoEl = makeFakeEl('div');
      const toastEl = makeFakeEl('div');
      const ctrl = new InfoOverlayController(
        infoEl as unknown as HTMLElement,
        toastEl as unknown as HTMLElement
      );
      ctrl.setCountdown(9, false);
      const clockNode = infoEl.children[0];
      const metaNode = infoEl.children[1];
      expect(clockNode).toBeDefined();
      expect(metaNode.textContent).toContain('Còn 9s');

      ctrl.setCountdown(8, false);
      expect(infoEl.children[0]).toBe(clockNode);
      expect(infoEl.children[1]).toBe(metaNode);
      expect(metaNode.textContent).toContain('Còn 8s');

      // Clock-only hides meta pill cleanly; metadata-only hides clock pill cleanly
      ctrl.setCountdown(null, false);
      ctrl.update(null, { showClock: true, showDate: false, showAlbum: false, showLocation: false });
      expect(clockNode.classList.contains('hidden')).toBe(false);
      expect(metaNode.classList.contains('hidden')).toBe(true);

      ctrl.update(
        {
          layout: 'single',
          photos: [
            {
              id: 'p1',
              relPath: 'Trip/a.jpg',
              filename: 'a.jpg',
              folder: 'Trip',
              album: 'Trip',
              width: 1920,
              height: 1080,
              orientation: 'landscape',
              exifOrientation: 1,
              mtimeMs: 0,
              sizeBytes: 10
            }
          ]
        },
        { showClock: false, showDate: false, showAlbum: true, showLocation: false }
      );
      expect(clockNode.classList.contains('hidden')).toBe(true);
      expect(metaNode.classList.contains('hidden')).toBe(false);
      expect(metaNode.textContent).toBe('Trip');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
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

  it('defers overlay DOM updates during transitions and suppresses countdown/progress in ultra-smooth mode', () => {
    interface FakeEl {
      tagName: string;
      className: string;
      textContent: string;
      innerHTML: string;
      children: FakeEl[];
      style: Record<string, string>;
      offsetWidth: number;
      classList: {
        add: (c: string) => void;
        remove: (c: string) => void;
        contains: (c: string) => boolean;
      };
      appendChild: (child: FakeEl) => FakeEl;
    }
    const makeFakeEl = (tag: string): FakeEl => {
      const classes = new Set<string>();
      const el: FakeEl = {
        tagName: tag,
        className: '',
        textContent: '',
        innerHTML: '',
        children: [],
        style: {},
        offsetWidth: 0,
        classList: {
          add: (c: string) => {
            classes.add(c);
          },
          remove: (c: string) => {
            classes.delete(c);
          },
          contains: (c: string) => classes.has(c)
        },
        appendChild: (child: FakeEl) => {
          el.children.push(child);
          return child;
        }
      };
      return el;
    };

    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { createElement: makeFakeEl };
    try {
      const infoEl = makeFakeEl('div');
      const toastEl = makeFakeEl('div');
      const progressEl = makeFakeEl('div');
      const progressFillEl = makeFakeEl('div');
      progressEl.classList.add('hidden');

      const ctrl = new InfoOverlayController(
        infoEl as unknown as HTMLElement,
        toastEl as unknown as HTMLElement,
        progressEl as unknown as HTMLElement,
        progressFillEl as unknown as HTMLElement
      );

      ctrl.setCountdown(10, false);
      expect(infoEl.children[1].textContent).toContain('Còn 10s');

      // Defer updates while transitioning
      ctrl.setTransitioning(true);
      ctrl.setCountdown(9, false);
      expect(infoEl.children[1].textContent).toContain('Còn 10s');

      // Flush once transition completes
      ctrl.setTransitioning(false);
      expect(infoEl.children[1].textContent).toContain('Còn 9s');

      // Ultra-smooth hides progress bar and omits per-second countdown text
      ctrl.setUltraSmooth(true);
      ctrl.startProgressBar(10000, 0);
      expect(progressEl.classList.contains('hidden')).toBe(true);
      ctrl.setCountdown(7, false);
      expect(infoEl.children[1].textContent).not.toContain('Còn');
      // Manual pause indicator still shown
      ctrl.setCountdown(7, true);
      expect(infoEl.children[1].textContent).toContain('Tạm dừng');

      // Explicit showProgressBar=false hides progress bar even in balanced mode and pauseProgressBar
      ctrl.setUltraSmooth(false);
      ctrl.setShowProgressBar(false);
      ctrl.startProgressBar(10000, 0);
      expect(progressEl.classList.contains('hidden')).toBe(true);
      ctrl.pauseProgressBar(0.5);
      expect(progressEl.classList.contains('hidden')).toBe(true);

      // Re-enabling showProgressBar shows bar immediately on start/pause
      ctrl.setShowProgressBar(true);
      ctrl.pauseProgressBar(0.25);
      expect(progressEl.classList.contains('hidden')).toBe(false);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('exposes Live Photo & music API helpers, SSE music handlers, and labels for 16 transitions', async () => {
    FakeEventSource.instances = [];
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/music')) {
        return {
          ok: true,
          json: async () => ({
            tracks: [{ id: 't1', relPath: 'a.mp3', filename: 'a.mp3', title: 'a', sizeBytes: 10, mtimeMs: 1 }],
            totalTracks: 1,
            musicRootMode: 'music-dir',
            revision: 'r1',
            updatedAt: '2026-12-25T00:00:00Z'
          })
        };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });

    const client = new TvApiClient({
      storage: createMemoryStorage(),
      fetchImpl: fetchMock as unknown as typeof fetch,
      createEventSource: (url) => new FakeEventSource(url),
      setTimeoutFn: (() => 1) as unknown as typeof setTimeout,
      clearTimeoutFn: (() => {}) as unknown as typeof clearTimeout,
      baseUrl: 'http://192.168.1.99:3456'
    });

    expect(client.getLivePhotoUrl('p1', 960)).toBe('http://192.168.1.99:3456/api/live/p1?format=mp4&max=960');
    expect(client.getMusicTrackUrl('t1')).toBe('http://192.168.1.99:3456/api/music/t1');

    const music = await client.getMusicList();
    expect(music.totalTracks).toBe(1);

    await client.sendMusicCommand('next');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://192.168.1.99:3456/api/music/command',
      expect.objectContaining({ method: 'POST' })
    );

    const commands: string[] = [];
    let updatedCount = 0;
    const disconnect = client.connectEvents({
      onMusicUpdated: () => {
        updatedCount += 1;
      },
      onMusicCommand: (cmd) => {
        commands.push(cmd.action);
      }
    });
    const es = FakeEventSource.instances[0];
    es.emit('music:updated', { trackCount: 2 });
    es.emit('music:command', { action: 'next' });
    expect(updatedCount).toBe(1);
    expect(commands).toEqual(['next']);
    disconnect();

    expect(formatSettingDisplay('transitionType', 'fade-black')).toBe('Fade qua đen');
    expect(formatSettingDisplay('transitionType', 'iris-circle')).toBe('Vòng tròn Iris');
    expect(formatSettingDisplay('transitionType', 'cube-3d')).toBe('Xoay khối 3D');
    expect(formatSettingDisplay('transitionType', 'blur-dissolve')).toBe('Mờ chuyển tiếp');
    expect(formatSettingDisplay('musicOrder', 'name-asc')).toBe('Theo tên bài');
  });

  it('maps Back key in setup mode to close, supports background pause isolation, and resets device settings keeping serverUrl & deviceId', async () => {
    expect(mapKeyToAction({ keyCode: 461 }, 'setup')).toBe('close');
    expect(mapKeyToAction({ key: 'Escape' }, 'setup')).toBe('close');
    expect(mapKeyToAction({ key: 'ArrowLeft' }, 'setup')).toBe('none');

    const p = new PauseCoordinator();
    expect(p.enterBackground()).toBe(true);
    expect(p.isBackgroundPaused()).toBe(true);
    expect(p.exitBackground()).toBe(false);
    p.setManualPaused(true);
    p.enterBackground();
    expect(p.exitBackground()).toBe(true);
    expect(p.isPaused()).toBe(true);

    const storage = createMemoryStorage();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/settings/reset') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deviceId: 'tv-test-1',
            deviceName: 'Web TV',
            layoutMode: 'smart-auto',
            updatedAt: 99999
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    const client = new TvApiClient({
      storage,
      fetchImpl: fetchMock as unknown as typeof fetch,
      createEventSource: (url) => new FakeEventSource(url),
      setTimeoutFn: (() => 1) as unknown as typeof setTimeout,
      clearTimeoutFn: (() => {}) as unknown as typeof clearTimeout,
      baseUrl: 'http://192.168.1.99:3456',
      deviceId: 'tv-test-1'
    });
    client.saveServerUrl('http://192.168.1.99:3456');

    const resetEnv = await client.resetSettings(12345);
    expect(resetEnv.layoutMode).toBe('smart-auto');
    expect(resetEnv.updatedAt).toBe(99999);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/settings/reset?deviceId=tv-test-1'),
      expect.objectContaining({ method: 'POST' })
    );
    expect(client.getServerUrl()).toBe('http://192.168.1.99:3456');
    expect(client.getDeviceId()).toBe('tv-test-1');
  });
});
