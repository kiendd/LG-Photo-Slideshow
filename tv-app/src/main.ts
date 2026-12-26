import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  resolveKenBurnsVariant,
  resolveSlideDurationSec,
  resolveTransitionDurationSec,
  resolveTransitionType
} from '../../shared/settings-schema.js';
import type {
  FolderInfo,
  MusicCommandAction,
  MusicTrack,
  PhotoItem,
  PlannedSlideFrame,
  Settings,
  SlideFrame,
  SourceStatus,
  TransitionType
} from '../../shared/types.js';
import { TvApiClient, detectDefaultServerUrl, reconcileSettings } from './api.js';
import { CollageSwapPlanner, FrameHistory } from './collage.js';
import { KeepAwakeController } from './keep-awake.js';
import { InfoOverlayController, PauseCoordinator } from './overlay.js';
import { PlaylistCursor } from './playlist.js';
import { mapKeyToAction, moveFocus2D, type UiMode } from './remote.js';
import {
  SlideRenderer,
  buildFrameRenderSpec,
  prefetchImageUrls,
  resolveCellMaxResolution
} from './transitions.js';
import { TvControlsUi } from './ui-controls.js';
import { SetupUi } from './ui-setup.js';

function requiresSlideRefetch(prev: Settings, next: Settings): boolean {
  return (
    JSON.stringify(prev.folders) !== JSON.stringify(next.folders) ||
    prev.includeSubfolders !== next.includeSubfolders ||
    prev.sortOrder !== next.sortOrder ||
    prev.layoutMode !== next.layoutMode ||
    prev.smartAutoBalance !== next.smartAutoBalance ||
    prev.maxResolution !== next.maxResolution
  );
}

function requiresDurationReset(prev: Settings, next: Settings): boolean {
  return (
    prev.slideDurationMode !== next.slideDurationMode ||
    prev.slideDurationSec !== next.slideDurationSec ||
    prev.slideDurationMinSec !== next.slideDurationMinSec ||
    prev.slideDurationMaxSec !== next.slideDurationMaxSec
  );
}

function requiresVisualRerender(prev: Settings, next: Settings): boolean {
  return (
    prev.fitMode !== next.fitMode ||
    prev.gapSize !== next.gapSize ||
    prev.kenBurns !== next.kenBurns ||
    prev.kenBurnsMode !== next.kenBurnsMode ||
    prev.performanceMode !== next.performanceMode ||
    prev.livePhotoEnabled !== next.livePhotoEnabled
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
    settings.kenBurnsMode,
    settings.livePhotoEnabled ? 'lp1' : 'lp0'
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
  private readonly swapPlanner = new CollageSwapPlanner();
  private lastResolvedTransition: TransitionType | null = null;
  private lastKbVariant: number | null = null;
  private readonly appEl = getEl('app');
  private readonly stageEl = getEl('stage');
  private readonly floatingControlsEl = getEl('floating-controls');
  private readonly floatingSettingsBtn = getEl('btn-floating-settings');
  private readonly floatingMenuBtn = getEl('btn-floating-menu');
  private readonly emptyState = getEl('empty-state');
  private readonly emptyTitle = getEl('empty-title');
  private readonly emptyMessage = getEl('empty-message');

  private settings: Settings = normalizeSettings(DEFAULT_SETTINGS);
  private hasLocalSettings = false;
  private localSettingsUpdatedAt = 0;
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

  private musicTracks: MusicTrack[] = [];
  private musicQueue: MusicTrack[] = [];
  private musicPos = -1;
  private musicErrorStreak = 0;
  private audioEl: HTMLAudioElement | null = null;
  private audioNeedsGesture = false;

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
        },
        onResetSettings: () => {
          void this.resetSettingsToDefaults();
        },
        onMusicNext: () => this.skipMusic(1),
        onMusicPrev: () => this.skipMusic(-1)
      }
    );
  }

  init(): void {
    this.overlay.start();
    const localSaved = this.api.loadLocalSettings();
    if (localSaved) {
      this.settings = normalizeSettings(localSaved.settings);
      this.hasLocalSettings = true;
      this.localSettingsUpdatedAt = localSaved.updatedAt;
      this.overlay.setUltraSmooth(this.settings.performanceMode === 'ultra-smooth');
      this.overlay.setShowProgressBar(this.settings.showProgressBar);
    }
    window.addEventListener('keydown', (e) => {
      this.retryAudioIfBlocked();
      this.handleKeyDown(e);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.enterBackgroundPause();
      } else {
        this.exitBackgroundPause();
      }
    });
    window.addEventListener('pagehide', () => {
      this.silenceAudio(true);
      this.stopTimer();
      if (this.disconnectEvents) {
        this.disconnectEvents();
        this.disconnectEvents = null;
      }
    });
    window.addEventListener('beforeunload', () => {
      this.silenceAudio(true);
      this.stopTimer();
      if (this.disconnectEvents) {
        this.disconnectEvents();
        this.disconnectEvents = null;
      }
    });
    window.addEventListener('mousemove', () => {
      if (this.uiMode === 'playing') {
        this.revealFloatingControls();
      }
    });
    this.stageEl.addEventListener('click', () => {
      this.retryAudioIfBlocked();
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
      const [remoteEnv, folders] = await Promise.all([
        this.api.getSettings(),
        this.api.getFolders()
      ]);
      const remoteTs = typeof remoteEnv.updatedAt === 'number' ? remoteEnv.updatedAt : 0;
      const decision = reconcileSettings(
        this.hasLocalSettings,
        this.localSettingsUpdatedAt,
        remoteTs
      );
      if (decision === 'use-remote') {
        this.settings = normalizeSettings(remoteEnv, this.settings);
        this.hasLocalSettings = true;
        this.localSettingsUpdatedAt = remoteTs;
        this.api.saveLocalSettings(this.settings, this.localSettingsUpdatedAt);
      } else if (decision === 'push-local') {
        try {
          const saved = await this.api.updateSettings({
            ...this.settings,
            updatedAt: this.localSettingsUpdatedAt
          });
          if (typeof saved.updatedAt === 'number') {
            this.localSettingsUpdatedAt = saved.updatedAt;
            this.api.saveLocalSettings(this.settings, this.localSettingsUpdatedAt);
          }
        } catch {
          // Keep local settings even if push fails transiently
        }
      }
      this.overlay.setUltraSmooth(this.settings.performanceMode === 'ultra-smooth');
      this.overlay.setShowProgressBar(this.settings.showProgressBar);
      this.folders = folders;
      await this.refreshSlidesOrPhotos();
      await this.refreshMusicTracks();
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
        const next = normalizeSettings(nextSettings, prev);
        this.hasLocalSettings = true;
        if (typeof nextSettings.updatedAt === 'number' && nextSettings.updatedAt > 0) {
          this.localSettingsUpdatedAt = nextSettings.updatedAt;
        } else {
          this.localSettingsUpdatedAt = Date.now();
        }
        this.api.saveLocalSettings(next, this.localSettingsUpdatedAt);
        this.applySettingsLive(prev, next);
      },
      onLibraryUpdated: () => {
        void this.refreshLibraryAndFolders();
      },
      onSourceStatus: (status) => {
        this.sourceStatus = status;
        this.updateSourceBanner();
        this.syncAudioWithSourceStatus();
      },
      onMusicUpdated: () => {
        void this.refreshMusicTracks();
      },
      onMusicCommand: (cmd) => {
        this.handleMusicCommand(cmd.action);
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
      if (!this.pauseState.isPaused() && this.settings.showProgressBar) {
        this.overlay.pauseProgressBar(0);
      } else {
        this.overlay.hideProgressBar();
      }
    }

    const key = buildFrameKey(frame, this.settings);
    const frameDurationSec = resolveSlideDurationSec(this.settings);
    this.currentFrameDurationSec = frameDurationSec;
    const spec = buildFrameRenderSpec(
      frame,
      { ...this.settings, slideDurationSec: frameDurationSec },
      (id, max, variant) => this.api.getImageUrl(id, max, 'high', variant),
      Math.random,
      undefined,
      (id, max) => this.api.getLivePhotoUrl(id, max),
      {
        prevTransition: this.lastResolvedTransition,
        prevKbVariant: this.lastKbVariant
      }
    );
    this.lastResolvedTransition = spec.transition;
    if (spec.cells.length > 0 && spec.cells[spec.cells.length - 1].kenBurnsVariant >= 0) {
      this.lastKbVariant = spec.cells[spec.cells.length - 1].kenBurnsVariant;
    }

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
    if (upcoming) {
      const key = buildFrameKey(upcoming, this.settings);
      const spec = buildFrameRenderSpec(upcoming, this.settings, (id, max, variant) =>
        this.api.getImageUrl(id, max, 'low', variant)
      );
      void this.renderer.prepareNext(spec, key);
    }

    // Warm HTTP & Pi disk cache for predicted swap cell and frames +2, +3 without adding DOM stages
    const prefetchUrls: string[] = [];
    const appendFrameUrls = (frame: SlideFrame | PlannedSlideFrame) => {
      const cellRes =
        'cellMaxResolution' in frame && frame.cellMaxResolution
          ? frame.cellMaxResolution
          : resolveCellMaxResolution(frame.layout, this.settings.maxResolution);
      for (const p of frame.photos) {
        prefetchUrls.push(this.api.getImageUrl(p.id, cellRes, 'low', 'photo'));
        if (this.settings.fitMode === 'fit-blur') {
          prefetchUrls.push(this.api.getImageUrl(p.id, cellRes, 'low', 'blur'));
        }
      }
    };

    if (
      this.currentFrame &&
      this.currentFrame.photos.length >= 2 &&
      this.settings.frameUpdateMode !== 'whole-frame'
    ) {
      const swapPool = this.usingServerSlides
        ? this.plannedFrames.reduce<PhotoItem[]>((acc, f) => acc.concat(f.photos), [])
        : this.photos;
      const peeked = this.swapPlanner.peekNextStep(
        this.currentFrame,
        swapPool,
        this.settings.frameUpdateMode,
        this.settings.layoutMode
      );
      if (peeked.kind === 'single-cell') {
        const photo = peeked.nextFrame.photos[peeked.cellIndex];
        if (photo) {
          const cellRes =
            'cellMaxResolution' in peeked.nextFrame && peeked.nextFrame.cellMaxResolution
              ? peeked.nextFrame.cellMaxResolution
              : resolveCellMaxResolution(peeked.nextFrame.layout, this.settings.maxResolution);
          prefetchUrls.push(this.api.getImageUrl(photo.id, cellRes, 'low', 'photo'));
          if (this.settings.fitMode === 'fit-blur') {
            prefetchUrls.push(this.api.getImageUrl(photo.id, cellRes, 'low', 'blur'));
          }
        }
      }
    }

    if (this.usingServerSlides && this.plannedFrames.length > 2) {
      const len = this.plannedFrames.length;
      for (let offset = 2; offset <= 3 && offset < len; offset++) {
        appendFrameUrls(this.plannedFrames[(this.plannedIndex + offset) % len]);
      }
    }

    if (prefetchUrls.length > 0) {
      prefetchImageUrls(prefetchUrls, { maxConcurrent: 3 });
    }
  }

  private showNext(fromRemote = false): void {
    if (!this.hasContent()) return;
    const immediate = fromRemote && (this.renderer.isTransitioning() || this.renderInFlight);
    const fromHistory = this.history.forward();
    if (fromHistory) {
      this.swapPlanner.reset();
      if (this.usingServerSlides && this.plannedFrames.length > 0) {
        const idx = this.plannedFrames.indexOf(fromHistory as PlannedSlideFrame);
        if (idx >= 0) this.plannedIndex = idx;
      }
      void this.renderFrame(fromHistory, true, true, immediate);
      return;
    }

    // Attempt single-cell collage swap when current frame has >= 2 cells
    if (this.currentFrame && this.currentFrame.photos.length >= 2) {
      const swapPool = this.usingServerSlides
        ? this.plannedFrames.reduce<PhotoItem[]>((acc, f) => acc.concat(f.photos), [])
        : this.photos;
      const swapPlan = this.swapPlanner.planNextStep(
        this.currentFrame,
        swapPool,
        this.settings.frameUpdateMode,
        this.settings.layoutMode
      );
      if (swapPlan.kind === 'single-cell') {
        void this.performCellSwap(swapPlan.cellIndex, swapPlan.nextFrame, immediate);
        return;
      }
    }

    this.swapPlanner.reset();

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

  private async performCellSwap(
    cellIdx: number,
    nextFrame: SlideFrame | PlannedSlideFrame,
    immediate: boolean
  ): Promise<void> {
    const seq = (this.frameSeq += 1);
    const photo = nextFrame.photos[cellIdx];
    const cellRes =
      'cellMaxResolution' in nextFrame && nextFrame.cellMaxResolution
        ? nextFrame.cellMaxResolution
        : resolveCellMaxResolution(nextFrame.layout, this.settings.maxResolution);
    const isUltraSmooth = this.settings.performanceMode === 'ultra-smooth';
    const transition = isUltraSmooth
      ? this.settings.transitionType === 'cut'
        ? 'cut'
        : 'fade'
      : resolveTransitionType(this.settings.transitionType, this.lastResolvedTransition);
    this.lastResolvedTransition = transition;
    const durationMs =
      transition === 'cut' ? 0 : Math.round(resolveTransitionDurationSec(this.settings) * 1000);
    const kbEnabled = !isUltraSmooth && this.settings.kenBurns && this.settings.kenBurnsMode !== 'off';
    const kbVariant = kbEnabled
      ? resolveKenBurnsVariant(this.settings.kenBurnsMode, this.lastKbVariant)
      : -1;
    if (kbVariant >= 0) this.lastKbVariant = kbVariant;

    const frameDurationSec = resolveSlideDurationSec(this.settings);
    this.currentFrameDurationSec = frameDurationSec;
    this.currentFrame = nextFrame;
    this.history.push(nextFrame);
    this.stopTimer();
    this.remainingMsWhenPaused = null;
    this.renderInFlight = true;
    this.overlay.setTransitioning(!immediate && transition !== 'cut' && durationMs > 0);

    const ok = await this.renderer.swapCell(
      cellIdx,
      {
        id: photo.id,
        src: this.api.getImageUrl(photo.id, cellRes, 'high', 'photo'),
        blurSrc:
          this.settings.fitMode === 'fit-blur'
            ? this.api.getImageUrl(photo.id, cellRes, 'high', 'blur')
            : undefined,
        liveVideoSrc:
          this.settings.livePhotoEnabled && photo.livePhoto
            ? this.api.getLivePhotoUrl(photo.id, 960)
            : undefined,
        alt: photo.filename,
        kenBurnsVariant: kbVariant
      },
      {
        fitMode: this.settings.fitMode,
        kenBurns: kbEnabled,
        kenBurnsDurationSec: Math.max(4, frameDurationSec + 2),
        transition,
        transitionDurationMs: durationMs,
        immediate,
        onTransitionComplete: () => {
          if (seq !== this.frameSeq) return;
          this.renderInFlight = false;
          this.overlay.setTransitioning(false);
          this.overlay.update(nextFrame, this.settings.overlay);
          this.scheduleNextTick();
          this.prepareUpcoming();
        }
      }
    );
    if (!ok && seq === this.frameSeq) {
      this.renderInFlight = false;
      this.overlay.setTransitioning(false);
      this.swapPlanner.reset();
      void this.renderFrame(nextFrame, true, true, immediate);
    }
  }

  private showPrev(fromRemote = false): void {
    const prev = this.history.back();
    if (!prev) return;
    this.swapPlanner.reset();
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

  private applySettingsLive(prev: Settings, next: Settings, skipRefetch = false): boolean {
    this.settings = next;
    this.overlay.setUltraSmooth(next.performanceMode === 'ultra-smooth');
    this.overlay.setShowProgressBar(next.showProgressBar);
    this.cursor.updateConfig(next.sortOrder, next.layoutMode);
    this.overlay.update(this.currentFrame, next.overlay);
    this.controlsUi.refreshSettingsIfOpen();
    this.syncMusicSettings(prev.music, next.music);

    const needRefetch = requiresSlideRefetch(prev, next);
    const durationChanged = requiresDurationReset(prev, next);
    const visualChanged = requiresVisualRerender(prev, next);

    if (durationChanged) {
      this.currentFrameDurationSec = resolveSlideDurationSec(next);
      this.currentSlideTotalMs = Math.max(3, this.currentFrameDurationSec) * 1000;
      if (this.pauseState.isPaused()) {
        this.remainingMsWhenPaused = this.currentSlideTotalMs;
        this.overlay.setCountdown(this.currentFrameDurationSec, true);
        this.overlay.pauseProgressBar(0);
      } else if (this.hasContent() && this.currentFrame) {
        this.scheduleNextTick(this.currentSlideTotalMs);
      }
    } else if (prev.showProgressBar !== next.showProgressBar || prev.performanceMode !== next.performanceMode) {
      if (this.pauseState.isPaused()) {
        const total = this.currentSlideTotalMs || Math.max(3, this.currentFrameDurationSec) * 1000;
        const remain = this.remainingMsWhenPaused !== null ? this.remainingMsWhenPaused : total;
        const ratio = total > 0 ? Math.max(0, Math.min(1, 1 - remain / total)) : 0;
        this.overlay.pauseProgressBar(ratio);
      } else if (this.slideDeadlineMs !== null) {
        const total = this.currentSlideTotalMs || Math.max(3, this.currentFrameDurationSec) * 1000;
        const remain = Math.max(250, this.slideDeadlineMs - Date.now());
        const ratio = total > 0 ? Math.max(0, Math.min(1, 1 - remain / total)) : 0;
        this.overlay.startProgressBar(remain, ratio);
      }
    }

    if (needRefetch && !skipRefetch) {
      void this.refreshSlidesOrPhotos();
    } else if (!needRefetch && visualChanged && this.currentFrame) {
      void this.renderFrame(this.currentFrame, false, true, true);
    }

    return needRefetch;
  }

  private async applyAndPersistSettings(patch: Partial<Settings>): Promise<void> {
    const optimistic = normalizeSettings(patch, this.settings);
    const prev = this.settings;
    this.hasLocalSettings = true;
    this.localSettingsUpdatedAt = Date.now();
    this.api.saveLocalSettings(optimistic, this.localSettingsUpdatedAt);
    const needRefetch = this.applySettingsLive(prev, optimistic, true);

    try {
      const saved = await this.api.updateSettings({
        ...patch,
        updatedAt: this.localSettingsUpdatedAt
      });
      this.settings = normalizeSettings(saved, optimistic);
      if (typeof saved.updatedAt === 'number' && saved.updatedAt > 0) {
        this.localSettingsUpdatedAt = saved.updatedAt;
      }
      this.api.saveLocalSettings(this.settings, this.localSettingsUpdatedAt);
      if (needRefetch) {
        await this.refreshSlidesOrPhotos();
      }
      this.controlsUi.refreshSettingsIfOpen();
    } catch {
      this.overlay.showToast('Đã lưu cục bộ — sẽ đồng bộ khi server sẵn sàng', 'warning', false);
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
        if (this.uiMode === 'setup') {
          if (this.api.getServerUrl()) {
            this.setupUi.hide();
            this.uiMode = 'playing';
            this.lastKnownModal = null;
            this.exitMenuPause();
          }
          break;
        }
        if (this.controlsUi.handleBack()) break;
        this.controlsUi.hideAll();
        this.uiMode = 'playing';
        this.lastKnownModal = null;
        this.exitMenuPause();
        break;
    }
  }

  private ensureAudioEl(): HTMLAudioElement | null {
    if (this.audioEl) return this.audioEl;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const el = document.createElement('audio');
    el.preload = 'auto';
    el.addEventListener('ended', () => {
      this.musicErrorStreak = 0;
      this.skipMusic(1);
    });
    el.addEventListener('error', () => {
      this.musicErrorStreak += 1;
      if (this.musicQueue.length > 0 && this.musicErrorStreak < this.musicQueue.length) {
        this.skipMusic(1);
      }
    });
    this.audioEl = el;
    return el;
  }

  private rebuildMusicQueue(order: Settings['music']['order']): void {
    const list = this.musicTracks.slice();
    if (order === 'random') {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
    } else {
      list.sort((a, b) => a.filename.localeCompare(b.filename));
    }
    this.musicQueue = list;
    this.musicPos = list.length > 0 ? 0 : -1;
  }

  private async refreshMusicTracks(): Promise<void> {
    try {
      const res = await this.api.getMusicList();
      this.musicTracks = res.tracks;
      const prevTrackId =
        this.musicPos >= 0 && this.musicPos < this.musicQueue.length
          ? this.musicQueue[this.musicPos].id
          : null;
      this.rebuildMusicQueue(this.settings.music.order);
      if (prevTrackId) {
        const found = this.musicQueue.findIndex((t) => t.id === prevTrackId);
        if (found >= 0) this.musicPos = found;
      }
      this.musicErrorStreak = 0;
      this.applyMusicPlayback();
    } catch {
      // Transient network failure; keep current track
    }
  }

  private syncMusicSettings(prev: Settings['music'], next: Settings['music']): void {
    const el = this.ensureAudioEl();
    if (el) {
      el.volume = Math.max(0, Math.min(1, next.volume / 100));
    }
    if (prev.order !== next.order) {
      this.rebuildMusicQueue(next.order);
    }
    if (prev.enabled !== next.enabled || prev.order !== next.order) {
      this.applyMusicPlayback();
    }
  }

  private syncAudioWithSourceStatus(): void {
    const el = this.audioEl;
    if (!el) return;
    if (this.sourceStatus && this.sourceStatus.state === 'disconnected') {
      try {
        el.pause();
      } catch {
        // ignore
      }
    } else if (this.sourceStatus && this.sourceStatus.state === 'ready') {
      this.applyMusicPlayback();
    }
  }

  private applyMusicPlayback(): void {
    const el = this.ensureAudioEl();
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, this.settings.music.volume / 100));

    if (
      !this.settings.music.enabled ||
      this.musicQueue.length === 0 ||
      (this.sourceStatus && this.sourceStatus.state === 'disconnected')
    ) {
      try {
        el.pause();
      } catch {
        // ignore
      }
      return;
    }

    if (this.musicPos < 0 || this.musicPos >= this.musicQueue.length) {
      this.musicPos = 0;
    }
    const track = this.musicQueue[this.musicPos];
    const targetUrl = this.api.getMusicTrackUrl(track.id);
    if (el.getAttribute('data-track-id') !== track.id) {
      el.setAttribute('data-track-id', track.id);
      el.src = targetUrl;
    }
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.audioNeedsGesture = true;
        });
      }
    } catch {
      this.audioNeedsGesture = true;
    }
  }

  private retryAudioIfBlocked(): void {
    if (!this.audioNeedsGesture) return;
    this.audioNeedsGesture = false;
    this.applyMusicPlayback();
  }

  private skipMusic(delta: 1 | -1): void {
    if (this.musicQueue.length === 0) return;
    const len = this.musicQueue.length;
    this.musicPos = (((this.musicPos + delta) % len) + len) % len;
    this.musicErrorStreak = 0;
    const el = this.ensureAudioEl();
    if (el) el.removeAttribute('data-track-id');
    this.applyMusicPlayback();
  }

  private handleMusicCommand(action: MusicCommandAction): void {
    if (action === 'next') {
      this.skipMusic(1);
    } else if (action === 'prev') {
      this.skipMusic(-1);
    } else if (action === 'toggle') {
      void this.applyAndPersistSettings({
        music: { ...this.settings.music, enabled: !this.settings.music.enabled }
      });
    }
  }

  private enterBackgroundPause(): void {
    const wasPaused = this.pauseState.isPaused();
    this.pauseState.enterBackground();
    this.silenceAudio(false);
    if (!wasPaused) {
      this.freezePlaybackProgress();
    }
  }

  private exitBackgroundPause(): void {
    const stillPaused = this.pauseState.exitBackground();
    this.applyMusicPlayback();
    if (!stillPaused) {
      const resumeMs = this.remainingMsWhenPaused;
      this.remainingMsWhenPaused = null;
      this.scheduleNextTick(resumeMs ?? undefined);
    }
  }

  private silenceAudio(releasePipeline: boolean): void {
    if (!this.audioEl) return;
    try {
      this.audioEl.pause();
      if (releasePipeline) {
        this.audioEl.removeAttribute('src');
        if (typeof this.audioEl.load === 'function') {
          this.audioEl.load();
        }
      }
    } catch {
      // ignore
    }
  }

  private async resetSettingsToDefaults(): Promise<void> {
    const prev = this.settings;
    const defaults = normalizeSettings(DEFAULT_SETTINGS);
    this.hasLocalSettings = true;
    this.localSettingsUpdatedAt = Date.now();
    this.api.saveLocalSettings(defaults, this.localSettingsUpdatedAt);
    this.applySettingsLive(prev, defaults, true);
    try {
      const saved = await this.api.resetSettings(this.localSettingsUpdatedAt);
      this.settings = normalizeSettings(saved, defaults);
      if (typeof saved.updatedAt === 'number' && saved.updatedAt > 0) {
        this.localSettingsUpdatedAt = saved.updatedAt;
      }
      this.api.saveLocalSettings(this.settings, this.localSettingsUpdatedAt);
      await this.refreshSlidesOrPhotos();
      await this.refreshMusicTracks();
      this.controlsUi.refreshSettingsIfOpen();
      this.overlay.showToast('Đã khôi phục cấu hình mặc định', 'info', false);
    } catch {
      this.overlay.showToast('Đã đặt lại cục bộ — sẽ đồng bộ khi server sẵn sàng', 'warning', false);
    }
  }

  private closeApp(): void {
    this.silenceAudio(true);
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
