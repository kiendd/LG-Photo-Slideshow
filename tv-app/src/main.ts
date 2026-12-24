import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  resolveSlideDurationSec
} from '../../shared/settings-schema.js';
import type {
  FolderInfo,
  PhotoItem,
  PlannedSlideFrame,
  Settings,
  SlideFrame,
  SourceStatus
} from '../../shared/types.js';
import { TvApiClient, detectDefaultServerUrl } from './api.js';
import { FrameHistory } from './collage.js';
import { KeepAwakeController } from './keep-awake.js';
import { InfoOverlayController, PauseCoordinator } from './overlay.js';
import { PlaylistCursor } from './playlist.js';
import { mapKeyToAction, moveFocus2D, type UiMode } from './remote.js';
import { SlideRenderer, buildFrameRenderSpec, resolveCellMaxResolution } from './transitions.js';
import { TvControlsUi } from './ui-controls.js';
import { SetupUi } from './ui-setup.js';

function requiresSlideRefetch(prev: Settings, next: Settings): boolean {
  return (
    JSON.stringify(prev.folders) !== JSON.stringify(next.folders) ||
    prev.includeSubfolders !== next.includeSubfolders ||
    prev.sortOrder !== next.sortOrder ||
    prev.layoutMode !== next.layoutMode ||
    prev.maxResolution !== next.maxResolution
  );
}

function buildFrameKey(frame: SlideFrame | PlannedSlideFrame, settings: Settings): string {
  const cellRes =
    'cellMaxResolution' in frame && frame.cellMaxResolution
      ? frame.cellMaxResolution
      : resolveCellMaxResolution(frame.layout, settings.maxResolution);
  return [
    frame.layout,
    frame.photos.map((p) => p.id).join(','),
    cellRes,
    settings.fitMode,
    settings.gapSize,
    settings.performanceMode,
    settings.kenBurns ? 'kb1' : 'kb0'
  ].join('|');
}

function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el;
}

class SlideshowApp {
  private readonly api = new TvApiClient();
  private readonly renderer = new SlideRenderer(getEl('stage-a'), getEl('stage-b'));
  private readonly overlay = new InfoOverlayController(
    getEl('info-overlay'),
    getEl('status-toast'),
    getEl('slide-progress'),
    getEl('slide-progress-fill'),
    getEl('loading-indicator'),
    getEl('loading-text')
  );
  private readonly keepAwake = new KeepAwakeController();
  private readonly history = new FrameHistory(200);
  private readonly appEl = getEl('app');
  private readonly stageEl = getEl('stage');
  private readonly floatingControlsEl = getEl('floating-controls');
  private readonly floatingSettingsBtn = getEl('btn-floating-settings');
  private readonly floatingMenuBtn = getEl('btn-floating-menu');
  private readonly emptyState = getEl('empty-state');
  private readonly emptyTitle = getEl('empty-title');
  private readonly emptyMessage = getEl('empty-message');

  private settings: Settings = normalizeSettings(DEFAULT_SETTINGS);
  private folders: FolderInfo[] = [];
  private photos: PhotoItem[] = [];
  private plannedFrames: PlannedSlideFrame[] = [];
  private plannedIndex = -1;
  private usingServerSlides = false;
  private cursor: PlaylistCursor = new PlaylistCursor([], 'random', 'smart-auto');
  private currentFrame: SlideFrame | PlannedSlideFrame | null = null;
  private sourceStatus: SourceStatus | null = null;

  private uiMode: UiMode = 'playing';
  private readonly pauseState = new PauseCoordinator();
  private slideTimer: number | null = null;
  private slideDeadlineMs: number | null = null;
  private currentFrameDurationSec = 10;
  private currentSlideTotalMs = 0;
  private remainingMsWhenPaused: number | null = null;
  private floatingHideTimer: number | null = null;
  private startupHintShown = false;
  private frameSeq = 0;
  private renderInFlight = false;
  private disconnectEvents: (() => void) | null = null;
  private lastKnownModal: HTMLElement | null = null;

  private readonly setupUi: SetupUi;
  private readonly controlsUi: TvControlsUi;

  constructor() {
    this.setupUi = new SetupUi({
      container: getEl('setup-screen'),
      api: this.api,
      onConnected: () => {
        void this.startConnectedSession();
      },
      onCancel: () => {
        this.uiMode = 'playing';
      }
    });

    this.controlsUi = new TvControlsUi(
      {
        quickBar: getEl('quick-bar'),
        settingsOverlay: getEl('settings-overlay'),
        qrModal: getEl('qr-modal'),
        exitModal: getEl('exit-modal')
      },
      {
        getSettings: () => this.settings,
        getFolders: () => this.folders,
        isPaused: () => this.pauseState.isManualPaused(),
        getQrImageUrl: () => this.api.getQrUrl(),
        getConfigUrl: () => this.api.getConfigPageUrl(),
        onTogglePause: () => this.togglePause(),
        onUpdateSettings: (patch) => {
          void this.applyAndPersistSettings(patch);
        },
        onOpenSettings: () => {
          this.enterMenuPause();
          this.uiMode = 'menu';
          this.lastKnownModal = getEl('settings-overlay');
          this.controlsUi.showSettingsOverlay();
        },
        onOpenQr: () => {
          this.enterMenuPause();
          this.uiMode = 'qr';
          this.lastKnownModal = getEl('qr-modal');
          this.controlsUi.showQrModal();
        },
        onOpenServerSetup: () => {
          this.enterMenuPause();
          this.controlsUi.hideAll();
          this.uiMode = 'setup';
          this.lastKnownModal = getEl('setup-screen');
          this.setupUi.show(this.api.getServerUrl());
        },
        onCloseAll: () => {
          this.controlsUi.hideAll();
          this.uiMode = 'playing';
          this.lastKnownModal = null;
          this.exitMenuPause();
        },
        onExitApp: () => {
          this.closeApp();
        }
      }
    );
  }

  init(): void {
    this.overlay.start();
    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
    window.addEventListener('mousemove', () => {
      if (this.uiMode === 'playing') {
        this.revealFloatingControls();
      }
    });
    this.stageEl.addEventListener('click', () => {
      if (this.uiMode !== 'playing') return;
      this.hideFloatingControls();
      this.enterMenuPause();
      this.uiMode = 'menu';
      this.lastKnownModal = getEl('quick-bar');
      this.controlsUi.showQuickBar();
    });
    this.floatingSettingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideFloatingControls();
      this.enterMenuPause();
      this.uiMode = 'menu';
      this.lastKnownModal = getEl('settings-overlay');
      this.controlsUi.showSettingsOverlay();
    });
    this.floatingMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideFloatingControls();
      this.enterMenuPause();
      this.uiMode = 'menu';
      this.lastKnownModal = getEl('quick-bar');
      this.controlsUi.showQuickBar();
    });

    const initialUrl = detectDefaultServerUrl(window.localStorage, window.location);
    if (!initialUrl) {
      this.uiMode = 'setup';
      this.setupUi.show(null);
      return;
    }

    this.api.saveServerUrl(initialUrl);
    void this.startConnectedSession();
  }

  private async startConnectedSession(): Promise<void> {
    this.uiMode = 'playing';
    this.lastKnownModal = null;
    this.controlsUi.hideAll();
    this.setupUi.hide();
    this.keepAwake.enable();

    if (this.disconnectEvents) {
      this.disconnectEvents();
      this.disconnectEvents = null;
    }

    await this.loadAllData();
    this.subscribeEvents();
  }

  private hasContent(): boolean {
    return this.usingServerSlides ? this.plannedFrames.length > 0 : this.photos.length > 0;
  }

  private async loadAllData(): Promise<void> {
    try {
      const [settings, folders] = await Promise.all([
        this.api.getSettings(),
        this.api.getFolders()
      ]);
      this.settings = normalizeSettings(settings);
      this.overlay.setUltraSmooth(this.settings.performanceMode === 'ultra-smooth');
      this.folders = folders;
      await this.refreshSlidesOrPhotos();
      this.controlsUi.refreshSettingsIfOpen();
    } catch {
      this.overlay.showToast('Mất kết nối tới server — đang thử kết nối lại...', 'warning', true);
      if (!this.currentFrame) {
        this.showEmpty(
          'Đang chờ kết nối Companion Server',
          `Không thể liên hệ ${this.api.getServerUrl() ?? ''}. Đang tự động thử lại...`
        );
      }
    }
  }

  private subscribeEvents(): void {
    this.disconnectEvents = this.api.connectEvents({
      onConnectionChange: (state) => {
        if (state === 'reconnecting') {
          this.overlay.showToast('Mất kết nối mạng LAN — đang thử lại...', 'warning', true);
        } else {
          this.overlay.hideToast();
          void this.loadAllData();
        }
      },
      onSettings: (nextSettings) => {
        const prev = this.settings;
        this.settings = normalizeSettings(nextSettings);
        this.overlay.setUltraSmooth(this.settings.performanceMode === 'ultra-smooth');
        const needRefetch = requiresSlideRefetch(prev, this.settings);

        this.cursor.updateConfig(this.settings.sortOrder, this.settings.layoutMode);
        this.overlay.update(this.currentFrame, this.settings.overlay);
        this.controlsUi.refreshSettingsIfOpen();

        if (needRefetch) {
          void this.refreshSlidesOrPhotos();
        } else if (this.currentFrame) {
          void this.renderFrame(this.currentFrame, true, true);
        }
      },
      onLibraryUpdated: () => {
        void this.refreshLibraryAndFolders();
      },
      onSourceStatus: (status) => {
        this.sourceStatus = status;
        this.updateSourceBanner();
      }
    });
  }

  private async refreshFoldersOnly(): Promise<void> {
    try {
      this.folders = await this.api.getFolders();
      this.controlsUi.refreshSettingsIfOpen();
    } catch {
      // Ignore transient error; SSE reconnect handles recovery
    }
  }

  private async refreshSlidesOrPhotos(): Promise<void> {
    try {
      const slidesRes = await this.api.getSlides();
      this.sourceStatus = slidesRes.status;
      this.setPlannedSlides(slidesRes.frames);
      this.updateSourceBanner();
      return;
    } catch {
      // Fallback to legacy /api/photos + client-side PlaylistCursor
    }

    try {
      const photosRes = await this.api.getPhotos();
      this.sourceStatus = photosRes.status;
      this.setPhotos(photosRes.photos);
      this.updateSourceBanner();
    } catch {
      // Keep showing current frame
    }
  }

  private async refreshLibraryAndFolders(): Promise<void> {
    await Promise.all([this.refreshFoldersOnly(), this.refreshSlidesOrPhotos()]);
  }

  private updateSourceBanner(): void {
    if (!this.sourceStatus) return;
    if (this.sourceStatus.state === 'disconnected') {
      this.overlay.showToast('Nguồn USB tạm ngắt — đang chờ kết nối lại', 'warning', true);
      if (!this.currentFrame) {
        this.showEmpty(
          'Nguồn USB tạm ngắt',
          'Hãy cắm lại ổ USB chứa ảnh vào Raspberry Pi 2 để tự động chiếu tiếp.'
        );
      }
    } else if (this.sourceStatus.state === 'error') {
      this.overlay.showToast(
        this.sourceStatus.message ?? 'Lỗi đọc nguồn USB',
        'warning',
        true
      );
    } else if (this.sourceStatus.state === 'ready') {
      this.overlay.hideToast();
    }
  }

  private setPlannedSlides(frames: PlannedSlideFrame[]): void {
    this.usingServerSlides = true;
    this.plannedFrames = frames;
    this.plannedIndex = -1;
    this.history.clear();

    if (frames.length === 0) {
      if (!this.currentFrame) {
        this.showEmpty(
          'Không có ảnh nào trong thư mục đã chọn',
          'Hãy chép ảnh JPG/PNG/WebP vào USB hoặc bấm OK → Cài đặt để đổi thư mục.'
        );
      }
      this.stopTimer();
      return;
    }

    this.hideEmpty();
    this.plannedIndex = 0;
    const first = frames[0];
    this.history.push(first);
    void this.renderFrame(first, true, true);
  }

  private setPhotos(photos: PhotoItem[]): void {
    this.usingServerSlides = false;
    this.plannedFrames = [];
    this.plannedIndex = -1;
    this.photos = photos;
    this.cursor = new PlaylistCursor(photos, this.settings.sortOrder, this.settings.layoutMode);
    this.history.clear();

    if (photos.length === 0) {
      if (!this.currentFrame) {
        this.showEmpty(
          'Không có ảnh nào trong thư mục đã chọn',
          'Hãy chép ảnh JPG/PNG/WebP vào USB hoặc bấm OK → Cài đặt để đổi thư mục.'
        );
      }
      this.stopTimer();
      return;
    }

    this.hideEmpty();
    const first = this.cursor.nextFrame();
    if (first) {
      this.history.push(first);
      void this.renderFrame(first, true, true);
    }
  }

  private showEmpty(title: string, message: string): void {
    this.emptyTitle.textContent = title;
    this.emptyMessage.textContent = message;
    this.emptyState.classList.remove('hidden');
  }

  private hideEmpty(): void {
    this.emptyState.classList.add('hidden');
  }

  private async renderFrame(
    frame: SlideFrame | PlannedSlideFrame,
    startCountdown = false,
    preloadAfter = false,
    immediate = false
  ): Promise<void> {
    const seq = (this.frameSeq += 1);
    const isInitialFrame = !this.currentFrame;
    this.currentFrame = frame;
    this.renderInFlight = true;
    this.hideEmpty();
    if (startCountdown) {
      this.stopTimer();
      this.remainingMsWhenPaused = null;
      this.overlay.hideProgressBar();
    }

    const key = buildFrameKey(frame, this.settings);
    const frameDurationSec = resolveSlideDurationSec(this.settings);
    this.currentFrameDurationSec = frameDurationSec;
    const spec = buildFrameRenderSpec(
      frame,
      { ...this.settings, slideDurationSec: frameDurationSec },
      (id, max, variant) => this.api.getImageUrl(id, max, 'high', variant)
    );

    const alreadyPrepared = this.renderer.isPrepared(key);
    if (!alreadyPrepared) {
      this.overlay.showLoading(
        isInitialFrame ? 'Đang tải và tối ưu ảnh từ USB...' : 'Đang tải khung tiếp theo...',
        isInitialFrame ? 0 : 300
      );
    }

    const willAnimate = !immediate && spec.transition !== 'cut' && spec.transitionDurationMs > 0;
    this.overlay.setTransitioning(willAnimate);

    const finishFrame = () => {
      if (seq !== this.frameSeq) return;
      this.renderInFlight = false;
      this.overlay.setTransitioning(false);
      this.overlay.update(frame, this.settings.overlay);
      if (!this.startupHintShown) {
        this.startupHintShown = true;
        this.overlay.showToast('Bấm OK hoặc chạm màn hình để mở Cài đặt', 'info', false);
      }
      if (startCountdown) {
        this.scheduleNextTick();
      }
      if (preloadAfter) {
        this.prepareUpcoming();
      }
    };

    const committed = await this.renderer.render(spec, {
      key,
      immediate,
      onTransitionComplete: finishFrame
    });
    if (seq !== this.frameSeq) {
      return;
    }
    this.overlay.hideLoading();
    if (!committed) {
      this.renderInFlight = false;
      this.overlay.setTransitioning(false);
    }
  }

  private peekUpcomingFrame(): SlideFrame | PlannedSlideFrame | null {
    if (this.usingServerSlides) {
      if (this.plannedFrames.length === 0) return null;
      const nextIdx = (this.plannedIndex + 1) % this.plannedFrames.length;
      return this.plannedFrames[nextIdx];
    }
    return this.cursor.peekFrame();
  }

  private prepareUpcoming(): void {
    const upcoming = this.peekUpcomingFrame();
    if (!upcoming) return;
    const key = buildFrameKey(upcoming, this.settings);
    const spec = buildFrameRenderSpec(upcoming, this.settings, (id, max, variant) =>
      this.api.getImageUrl(id, max, 'low', variant)
    );
    void this.renderer.prepareNext(spec, key);
  }

  private showNext(fromRemote = false): void {
    if (!this.hasContent()) return;
    const immediate = fromRemote && (this.renderer.isTransitioning() || this.renderInFlight);
    const fromHistory = this.history.forward();
    if (fromHistory) {
      if (this.usingServerSlides && this.plannedFrames.length > 0) {
        const idx = this.plannedFrames.indexOf(fromHistory as PlannedSlideFrame);
        if (idx >= 0) this.plannedIndex = idx;
      }
      void this.renderFrame(fromHistory, true, true, immediate);
      return;
    }

    if (this.usingServerSlides) {
      const nextIdx = this.plannedIndex + 1;
      if (nextIdx >= this.plannedFrames.length) {
        if (this.settings.sortOrder === 'random') {
          void this.reshuffleAndAdvance(immediate);
          return;
        }
        this.plannedIndex = 0;
      } else {
        this.plannedIndex = nextIdx;
      }
      const next = this.plannedFrames[this.plannedIndex];
      if (!next) return;
      this.history.push(next);
      void this.renderFrame(next, true, true, immediate);
      return;
    }

    const next = this.cursor.nextFrame();
    if (!next) return;
    this.history.push(next);
    void this.renderFrame(next, true, true, immediate);
  }

  private async reshuffleAndAdvance(immediate = false): Promise<void> {
    try {
      const slidesRes = await this.api.getSlides(true);
      this.sourceStatus = slidesRes.status;
      if (slidesRes.frames.length > 0) {
        this.plannedFrames = slidesRes.frames;
      }
    } catch {
      // Offline/transient failure: loop cleanly back to index 0
    }
    if (this.plannedFrames.length === 0) return;
    this.plannedIndex = 0;
    const next = this.plannedFrames[0];
    this.history.push(next);
    void this.renderFrame(next, true, true, immediate);
  }

  private showPrev(fromRemote = false): void {
    const prev = this.history.back();
    if (!prev) return;
    const immediate = fromRemote && (this.renderer.isTransitioning() || this.renderInFlight);
    if (this.usingServerSlides && this.plannedFrames.length > 0) {
      const idx = this.plannedFrames.indexOf(prev as PlannedSlideFrame);
      if (idx >= 0) this.plannedIndex = idx;
    }
    void this.renderFrame(prev, true, false, immediate);
  }

  private freezePlaybackProgress(): void {
    const total = this.currentSlideTotalMs || Math.max(3, this.settings.slideDurationSec) * 1000;
    const remain =
      this.remainingMsWhenPaused !== null
        ? this.remainingMsWhenPaused
        : this.slideDeadlineMs !== null
          ? Math.max(0, this.slideDeadlineMs - Date.now())
          : total;
    this.remainingMsWhenPaused = remain;
    this.stopTimer();
    const ratio = total > 0 ? Math.max(0, Math.min(1, 1 - remain / total)) : 0;
    this.overlay.pauseProgressBar(ratio);
    this.overlay.setCountdown(Math.ceil(remain / 1000), true);
  }

  private revealFloatingControls(): void {
    this.floatingControlsEl.classList.remove('hidden');
    if (this.floatingHideTimer !== null) {
      window.clearTimeout(this.floatingHideTimer);
    }
    this.floatingHideTimer = window.setTimeout(() => {
      this.floatingHideTimer = null;
      this.floatingControlsEl.classList.add('hidden');
    }, 4500);
  }

  private hideFloatingControls(): void {
    if (this.floatingHideTimer !== null) {
      window.clearTimeout(this.floatingHideTimer);
      this.floatingHideTimer = null;
    }
    this.floatingControlsEl.classList.add('hidden');
  }

  private enterMenuPause(): void {
    this.hideFloatingControls();
    const wasPaused = this.pauseState.isPaused();
    this.pauseState.enterMenu();
    this.appEl.classList.add('menu-open');
    if (!wasPaused) {
      this.freezePlaybackProgress();
    }
  }

  private exitMenuPause(): void {
    const stillPaused = this.pauseState.exitMenu();
    this.appEl.classList.remove('menu-open');
    if (!stillPaused) {
      const resumeMs = this.remainingMsWhenPaused;
      this.remainingMsWhenPaused = null;
      this.scheduleNextTick(resumeMs ?? undefined);
    }
  }

  private togglePause(): void {
    const manualPaused = this.pauseState.toggleManual();
    if (manualPaused) {
      this.freezePlaybackProgress();
      this.overlay.showToast('Đã tạm dừng trình chiếu', 'info', false);
    } else {
      this.overlay.showToast('Tiếp tục trình chiếu', 'info', false);
      if (!this.pauseState.isPaused()) {
        const resumeMs = this.remainingMsWhenPaused;
        this.remainingMsWhenPaused = null;
        this.scheduleNextTick(resumeMs ?? undefined);
      }
    }
  }

  private stopTimer(): void {
    if (this.slideTimer !== null) {
      window.clearTimeout(this.slideTimer);
      this.slideTimer = null;
    }
    this.slideDeadlineMs = null;
  }

  private scheduleNextTick(overrideDurationMs?: number): void {
    this.stopTimer();
    if (this.pauseState.isPaused() || !this.hasContent()) return;
    if (this.sourceStatus && this.sourceStatus.state === 'disconnected') {
      this.overlay.hideProgressBar();
      return;
    }

    const totalMs = Math.max(3, this.currentFrameDurationSec || this.settings.slideDurationSec) * 1000;
    const waitMs =
      overrideDurationMs !== undefined ? Math.max(250, Math.min(totalMs, overrideDurationMs)) : totalMs;
    const startRatio = totalMs > 0 ? Math.max(0, Math.min(1, 1 - waitMs / totalMs)) : 0;

    this.currentSlideTotalMs = totalMs;
    this.slideDeadlineMs = Date.now() + waitMs;
    this.overlay.startProgressBar(waitMs, startRatio);

    this.slideTimer = window.setTimeout(() => {
      this.slideTimer = null;
      this.slideDeadlineMs = null;
      this.showNext();
    }, waitMs);
  }

  private async applyAndPersistSettings(patch: Partial<Settings>): Promise<void> {
    const optimistic = normalizeSettings(patch, this.settings);
    const prev = this.settings;
    this.settings = optimistic;
    this.overlay.setUltraSmooth(optimistic.performanceMode === 'ultra-smooth');
    this.cursor.updateConfig(optimistic.sortOrder, optimistic.layoutMode);
    this.overlay.update(this.currentFrame, optimistic.overlay);

    const needRefetch = requiresSlideRefetch(prev, optimistic);

    if (!needRefetch && this.currentFrame) {
      void this.renderFrame(this.currentFrame, true, true);
    }

    try {
      const saved = await this.api.updateSettings(patch);
      this.settings = normalizeSettings(saved);
      if (needRefetch) {
        await this.refreshSlidesOrPhotos();
      }
      this.controlsUi.refreshSettingsIfOpen();
    } catch {
      this.overlay.showToast('Không lưu được cấu hình lên server', 'warning', false);
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const action = mapKeyToAction(e, this.uiMode);
    if (action === 'none') return;
    e.preventDefault();

    switch (action) {
      case 'prev':
        this.showPrev(true);
        break;
      case 'next':
        this.showNext(true);
        break;
      case 'toggle-controls':
        this.enterMenuPause();
        this.uiMode = 'menu';
        this.lastKnownModal = getEl('quick-bar');
        this.controlsUi.showQuickBar();
        break;
      case 'toggle-overlay': {
        const shown = this.overlay.toggleVisibility();
        this.overlay.showToast(shown ? 'Hiện thông tin ảnh' : 'Ẩn thông tin ảnh', 'info', false);
        break;
      }
      case 'confirm-exit':
        this.enterMenuPause();
        this.uiMode = 'exit-confirm';
        this.lastKnownModal = getEl('exit-modal');
        this.controlsUi.showExitModal();
        break;
      case 'focus-left':
        if (this.lastKnownModal) moveFocus2D(this.lastKnownModal, 'left');
        break;
      case 'focus-right':
        if (this.lastKnownModal) moveFocus2D(this.lastKnownModal, 'right');
        break;
      case 'focus-up':
        if (this.lastKnownModal) moveFocus2D(this.lastKnownModal, 'up');
        break;
      case 'focus-down':
        if (this.lastKnownModal) moveFocus2D(this.lastKnownModal, 'down');
        break;
      case 'activate': {
        const active = document.activeElement as HTMLElement | null;
        if (active && typeof active.click === 'function') {
          active.click();
        }
        break;
      }
      case 'close':
        this.controlsUi.hideAll();
        this.uiMode = 'playing';
        this.lastKnownModal = null;
        this.exitMenuPause();
        break;
    }
  }

  private closeApp(): void {
    this.stopTimer();
    this.overlay.stop();
    this.keepAwake.disable();
    if (this.disconnectEvents) this.disconnectEvents();
    const win = window as unknown as {
      webOS?: { platformBack?: () => void };
      close?: () => void;
    };
    if (win.webOS && typeof win.webOS.platformBack === 'function') {
      win.webOS.platformBack();
    } else if (typeof win.close === 'function') {
      win.close();
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new SlideshowApp();
  app.init();
});
