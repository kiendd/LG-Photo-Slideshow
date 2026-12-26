import {
  ANIMATED_TRANSITION_TYPES,
  DISPLAY_PRESET_ORDER,
  FRAME_UPDATE_MODES,
  KEN_BURNS_MODES,
  SMART_AUTO_BALANCES,
  TRANSITION_DURATION_MODES,
  detectDisplayPreset,
  getDisplayPresetPatch
} from '../../shared/settings-schema.js';
import type {
  DisplayPreset,
  FitMode,
  FolderInfo,
  FrameUpdateMode,
  GapSize,
  KenBurnsMode,
  LayoutMode,
  MaxResolution,
  MusicOrder,
  PerformanceMode,
  Settings,
  SlideDurationMode,
  SmartAutoBalance,
  SortOrder,
  TransitionDurationMode,
  TransitionType
} from '../../shared/types.js';
import { focusFirst } from './remote.js';

export const LAYOUT_ORDER: LayoutMode[] = ['smart-auto', 'single', 'pair', 'trio', 'grid4', 'mix'];
const FIT_ORDER: FitMode[] = ['fit-blur', 'fit-black', 'fill'];
const GAP_ORDER: GapSize[] = ['none', 'thin', 'medium'];
const TRANSITION_ORDER: TransitionType[] = [
  'random',
  'random-gentle',
  ...ANIMATED_TRANSITION_TYPES,
  'cut'
];
const KEN_BURNS_ORDER: KenBurnsMode[] = KEN_BURNS_MODES.slice() as KenBurnsMode[];
const TRANSITION_DURATION_MODE_ORDER: TransitionDurationMode[] =
  TRANSITION_DURATION_MODES.slice() as TransitionDurationMode[];
const FRAME_UPDATE_ORDER: FrameUpdateMode[] = FRAME_UPDATE_MODES.slice() as FrameUpdateMode[];
const SMART_AUTO_BALANCE_ORDER: SmartAutoBalance[] =
  SMART_AUTO_BALANCES.slice() as SmartAutoBalance[];
const PERFORMANCE_ORDER: PerformanceMode[] = ['balanced', 'ultra-smooth'];
const DURATION_MODES: SlideDurationMode[] = ['fixed', 'random'];
const MUSIC_ORDERS: MusicOrder[] = ['random', 'name-asc'];
const MUSIC_VOLUMES: number[] = [0, 20, 40, 60, 80, 100];
const SORT_ORDER: SortOrder[] = ['random', 'name-asc', 'name-desc', 'date-desc', 'date-asc'];
const SLIDE_DURATIONS: number[] = [5, 10, 15, 20, 30, 45, 60];
const RANDOM_PRESETS: Array<[number, number]> = [
  [5, 15],
  [10, 30],
  [15, 45],
  [20, 60]
];
const RANGE_STEPS: number[] = [5, 10, 15, 20, 25, 30, 45, 60, 90, 120];
const TRANSITION_DURATIONS: number[] = [0.5, 0.9, 1.2, 1.5, 2.0];
const MAX_RES_ORDER: MaxResolution[] = [1920, 3840];

const LABELS: Record<string, string> = {
  'smart-auto': 'Smart Auto',
  single: '1 ảnh',
  pair: '2 ảnh song song',
  trio: '3 ảnh (1+2)',
  grid4: 'Lưới 4 ảnh (2×2)',
  mix: 'Mix ngẫu nhiên',
  'fit-blur': 'Fit nền mờ',
  'fit-black': 'Fit nền đen',
  fill: 'Lấp đầy (cắt gọn)',
  slideshow: 'Slideshow gia đình',
  'digital-frame': 'Khung tranh kỹ thuật số',
  party: 'Tiệc / Trưng bày',
  custom: 'Tuỳ chỉnh',
  none: 'Không viền',
  thin: 'Mảnh',
  medium: 'Vừa',
  fade: 'Fade',
  'fade-black': 'Fade qua đen',
  slide: 'Slide',
  'slide-vertical': 'Trượt dọc',
  push: 'Push',
  'cross-zoom': 'Cross-Zoom',
  'wipe-horizontal': 'Quét ngang',
  'wipe-diagonal': 'Quét chéo',
  'curtain-split': 'Mở rèm hai bên',
  'iris-circle': 'Vòng tròn Iris',
  blinds: 'Rèm sáo',
  'flip-3d': 'Lật thẻ 3D',
  'cube-3d': 'Xoay khối 3D',
  'blur-dissolve': 'Mờ chuyển tiếp',
  cut: 'Cut',
  random: 'Ngẫu nhiên',
  'random-gentle': 'Ngẫu nhiên êm dịu',
  off: 'Tắt',
  'zoom-in': 'Zoom vào',
  'zoom-out': 'Zoom ra',
  'pan-horizontal': 'Lia ngang',
  'pan-vertical': 'Lia dọc',
  'whole-frame': 'Đổi cả khung',
  'single-cell': 'Đổi từng ô',
  'collage-first': 'Ưu tiên ghép nhiều ảnh',
  'single-first': 'Ưu tiên 1 ảnh lớn',
  'name-asc': 'Tên (A→Z)',
  'name-desc': 'Tên (Z→A)',
  'date-asc': 'Ngày chụp (cũ→mới)',
  'date-desc': 'Ngày chụp (mới→cũ)',
  balanced: 'Cân bằng',
  'ultra-smooth': 'Siêu mượt',
  fixed: 'Cố định'
};

function cyclePreset(
  presets: Array<[number, number]>,
  minSec: number,
  maxSec: number
): [number, number] {
  for (let i = 0; i < presets.length; i++) {
    if (presets[i][0] === minSec && presets[i][1] === maxSec) {
      return presets[(i + 1) % presets.length];
    }
  }
  return presets[1] ?? presets[0];
}

export function cycleOptionValue<T>(options: T[], current: T): T {
  const idx = options.indexOf(current);
  if (idx === -1) return options[0];
  return options[(idx + 1) % options.length];
}

export function cycleNextLayout(current: LayoutMode): LayoutMode {
  return cycleOptionValue(LAYOUT_ORDER, current);
}

export function cycleNextDisplayPreset(settings: Settings): DisplayPreset {
  const active = detectDisplayPreset(settings);
  const order = DISPLAY_PRESET_ORDER.slice() as DisplayPreset[];
  if (active === 'custom') return order[0];
  return cycleOptionValue(order, active);
}

export function toggleFolderSelection(selected: string[], folderPath: string): string[] {
  if (selected.indexOf(folderPath) >= 0) {
    return selected.filter((f) => f !== folderPath);
  }
  return [...selected, folderPath];
}

export function formatSettingDisplay(key: string, value: unknown): string {
  if (key === 'maxResolution') {
    return value === 3840 ? '4K (3840px)' : '1080p (1920px)';
  }
  if (key === 'slideDurationSec') {
    return `${String(value)} giây`;
  }
  if (key === 'transitionDurationSec') {
    return `${String(value)}s`;
  }
  if (key === 'slideDurationMode') {
    return value === 'random' ? 'Ngẫu nhiên' : 'Cố định';
  }
  if (key === 'transitionDurationMode') {
    return value === 'random' ? 'Ngẫu nhiên (0,7–1,5s)' : 'Cố định';
  }
  if (key === 'kenBurnsMode') {
    return LABELS[String(value)] ?? 'Ngẫu nhiên';
  }
  if (key === 'frameUpdateMode') {
    return LABELS[String(value)] ?? 'Đổi cả khung';
  }
  if (key === 'smartAutoBalance') {
    return value === 'collage-first'
      ? 'Ưu tiên ghép nhiều ảnh'
      : value === 'single-first'
        ? 'Ưu tiên 1 ảnh lớn'
        : 'Cân bằng';
  }
  if (key === 'musicOrder') {
    return value === 'name-asc' ? 'Theo tên bài' : 'Ngẫu nhiên';
  }
  if (key === 'musicVolume') {
    return `${String(value)}%`;
  }
  if (typeof value === 'boolean') {
    return value ? 'Bật' : 'Tắt';
  }
  return LABELS[String(value)] ?? String(value);
}

export interface TvControlsElements {
  quickBar: HTMLElement;
  settingsOverlay: HTMLElement;
  qrModal: HTMLElement;
  exitModal: HTMLElement;
}

export interface TvControlsCallbacks {
  getSettings: () => Settings;
  getFolders: () => FolderInfo[];
  isPaused: () => boolean;
  getQrImageUrl: () => string;
  getConfigUrl: () => string;
  onTogglePause: () => void;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onOpenSettings: () => void;
  onOpenQr: () => void;
  onOpenServerSetup: () => void;
  onCloseAll: () => void;
  onExitApp: () => void;
  onResetSettings?: () => void;
  onMusicNext?: () => void;
  onMusicPrev?: () => void;
}

export class TvControlsUi {
  private readonly els: TvControlsElements;
  private readonly cb: TvControlsCallbacks;
  private settingsOpen = false;
  private settingsView: 'hub' | 'details' = 'hub';

  constructor(els: TvControlsElements, cb: TvControlsCallbacks) {
    this.els = els;
    this.cb = cb;
  }

  hideAll(): void {
    this.settingsOpen = false;
    this.settingsView = 'hub';
    this.els.quickBar.classList.add('hidden');
    this.els.settingsOverlay.classList.add('hidden');
    this.els.qrModal.classList.add('hidden');
    this.els.exitModal.classList.add('hidden');
  }

  getSettingsView(): 'hub' | 'details' {
    return this.settingsView;
  }

  handleBack(): boolean {
    if (this.settingsOpen && this.settingsView === 'details') {
      this.settingsView = 'hub';
      this.renderSettingsContents(false);
      focusFirst(this.els.settingsOverlay);
      return true;
    }
    return false;
  }

  showQuickBar(): void {
    this.hideAll();
    const s = this.cb.getSettings();
    const bar = this.els.quickBar;
    bar.innerHTML = '';

    const activePreset = detectDisplayPreset(s);
    const items: Array<{ label: string; primary?: boolean; onClick: () => void }> = [
      {
        label: this.cb.isPaused() ? '▶ Tiếp tục' : '❚❚ Tạm dừng',
        primary: true,
        onClick: () => {
          this.cb.onTogglePause();
          this.showQuickBar();
        }
      },
      {
        label: `Chế độ: ${formatSettingDisplay('displayPreset', activePreset)}`,
        onClick: () => {
          const nextPreset = cycleNextDisplayPreset(s);
          this.cb.onUpdateSettings(getDisplayPresetPatch(nextPreset));
          this.showQuickBar();
        }
      },
      {
        label: `Bố cục: ${formatSettingDisplay('layoutMode', s.layoutMode)}`,
        onClick: () => {
          this.cb.onUpdateSettings({ layoutMode: cycleNextLayout(s.layoutMode) });
          this.showQuickBar();
        }
      },
      {
        label: `Nhạc: ${s.music.enabled ? 'Bật' : 'Tắt'}`,
        onClick: () => {
          this.cb.onUpdateSettings({
            music: { ...s.music, enabled: !s.music.enabled }
          });
          this.showQuickBar();
        }
      },
      {
        label: '⏭ Bài tiếp',
        onClick: () => {
          if (this.cb.onMusicNext) this.cb.onMusicNext();
        }
      },
      { label: 'Cài đặt', onClick: () => this.cb.onOpenSettings() },
      { label: 'Mã QR', onClick: () => this.cb.onOpenQr() },
      { label: 'Đổi Server', onClick: () => this.cb.onOpenServerSetup() },
      { label: 'Đóng', onClick: () => this.cb.onCloseAll() }
    ];

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = item.primary ? 'tv-btn primary' : 'tv-btn';
      btn.textContent = item.label;
      btn.setAttribute('data-focusable', 'true');
      btn.onclick = item.onClick;
      bar.appendChild(btn);
    }

    bar.classList.remove('hidden');
    focusFirst(bar);
  }

  isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  showSettingsOverlay(): void {
    this.hideAll();
    this.settingsOpen = true;
    this.settingsView = 'hub';
    this.renderSettingsContents(false);
    this.els.settingsOverlay.classList.remove('hidden');
    focusFirst(this.els.settingsOverlay);
  }

  refreshSettingsIfOpen(): void {
    if (this.settingsOpen) {
      const activeIdx = this.getFocusedIndex(this.els.settingsOverlay);
      this.renderSettingsContents(true);
      this.focusByIndex(this.els.settingsOverlay, activeIdx);
    }
  }

  private getFocusedIndex(container: HTMLElement): number {
    const items = Array.prototype.slice.call(
      container.querySelectorAll('[data-focusable="true"]')
    ) as HTMLElement[];
    return items.indexOf(document.activeElement as HTMLElement);
  }

  private focusByIndex(container: HTMLElement, idx: number): void {
    const items = Array.prototype.slice.call(
      container.querySelectorAll('[data-focusable="true"]')
    ) as HTMLElement[];
    if (items.length === 0) return;
    const safeIdx = idx >= 0 && idx < items.length ? idx : 0;
    items[safeIdx].focus();
  }

  private renderSettingsContents(preserveFocus: boolean): void {
    const container = this.els.settingsOverlay;
    const s = this.cb.getSettings();
    const folders = this.cb.getFolders();

    container.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'modal-card';

    if (this.settingsView === 'hub') {
      const title = document.createElement('h2');
      title.textContent = 'Chế độ trình chiếu';
      card.appendChild(title);

      const sub = document.createElement('p');
      sub.className = 'modal-subtitle';
      sub.textContent = 'Chọn nhanh một chế độ bên dưới. Bấm Tuỳ chỉnh chi tiết… khi muốn chỉnh lẻ.';
      card.appendChild(sub);

      const activePreset = detectDisplayPreset(s);
      const hubGrid = document.createElement('div');
      hubGrid.className = 'mode-hub-grid';

      const cards: Array<{
        key: string;
        title: string;
        desc: string;
        onClick: () => void;
      }> = [
        {
          key: 'slideshow',
          title: 'Slideshow gia đình',
          desc: '10–30s ngẫu nhiên • Smart Auto • đủ lớp phủ',
          onClick: () => {
            this.cb.onUpdateSettings(getDisplayPresetPatch('slideshow'));
            this.refreshSettingsIfOpen();
          }
        },
        {
          key: 'digital-frame',
          title: 'Khung tranh kỹ thuật số',
          desc: '60s cố định • 1 ảnh tràn màn hình • Fade êm',
          onClick: () => {
            this.cb.onUpdateSettings(getDisplayPresetPatch('digital-frame'));
            this.refreshSettingsIfOpen();
          }
        },
        {
          key: 'party',
          title: 'Tiệc / Trưng bày',
          desc: '8s cố định • Smart Auto • ẩn lớp phủ',
          onClick: () => {
            this.cb.onUpdateSettings(getDisplayPresetPatch('party'));
            this.refreshSettingsIfOpen();
          }
        },
        {
          key: 'custom',
          title: 'Tuỳ chỉnh chi tiết…',
          desc: 'Mở bảng chỉnh lẻ thời gian, bố cục, hiệu ứng, lớp phủ',
          onClick: () => {
            this.settingsView = 'details';
            this.renderSettingsContents(false);
            focusFirst(container);
          }
        }
      ];

      for (const c of cards) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = c.key === activePreset;
        btn.className = isActive
          ? c.key === 'custom'
            ? 'mode-hub-card active custom'
            : 'mode-hub-card active'
          : 'mode-hub-card';
        btn.setAttribute('data-focusable', 'true');
        btn.setAttribute('data-mode-card', c.key);

        const badge = document.createElement('span');
        badge.className = 'mode-hub-badge';
        badge.textContent =
          c.key === 'custom'
            ? isActive
              ? '✓ Đang tuỳ chỉnh'
              : 'Mở chi tiết ▸'
            : isActive
              ? '✓ Đang dùng'
              : 'Chọn chế độ';

        const h = document.createElement('div');
        h.className = 'mode-hub-title';
        h.textContent = c.title;

        const d = document.createElement('div');
        d.className = 'mode-hub-desc';
        d.textContent = c.desc;

        btn.appendChild(badge);
        btn.appendChild(h);
        btn.appendChild(d);
        btn.onclick = c.onClick;
        hubGrid.appendChild(btn);
      }
      card.appendChild(hubGrid);

      const scTitle = document.createElement('p');
      scTitle.className = 'modal-subtitle';
      scTitle.style.marginTop = '20px';
      scTitle.style.marginBottom = '10px';
      scTitle.textContent = 'Tiện ích nhanh (giữ nguyên khi đổi chế độ):';
      card.appendChild(scTitle);

      const scRow = document.createElement('div');
      scRow.className = 'mode-hub-shortcuts';

      const addShortcut = (label: string, onClick: () => void) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tv-btn';
        btn.textContent = label;
        btn.setAttribute('data-focusable', 'true');
        btn.onclick = onClick;
        scRow.appendChild(btn);
      };

      const folderLabel =
        s.folders.length === 0 ? 'Tất cả' : `${s.folders.length} thư mục`;
      addShortcut(`Thư mục ảnh: ${folderLabel}`, () => {
        this.settingsView = 'details';
        this.renderSettingsContents(false);
        const fChip = container.querySelector('.folder-chip') as HTMLElement | null;
        if (fChip) fChip.focus();
        else focusFirst(container);
      });
      addShortcut(`Nhạc nền: ${s.music.enabled ? 'Bật' : 'Tắt'}`, () => {
        this.cb.onUpdateSettings({ music: { ...s.music, enabled: !s.music.enabled } });
        this.refreshSettingsIfOpen();
      });
      addShortcut(`Âm lượng: ${s.music.volume}%`, () => {
        this.cb.onUpdateSettings({
          music: { ...s.music, volume: cycleOptionValue(MUSIC_VOLUMES, s.music.volume) }
        });
        this.refreshSettingsIfOpen();
      });
      addShortcut('⏭ Bài tiếp', () => {
        if (this.cb.onMusicNext) this.cb.onMusicNext();
      });
      card.appendChild(scRow);

      const btnRow = document.createElement('div');
      btnRow.className = 'btn-row';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'tv-btn primary';
      closeBtn.textContent = 'Đóng';
      closeBtn.setAttribute('data-focusable', 'true');
      closeBtn.onclick = () => this.cb.onCloseAll();
      btnRow.appendChild(closeBtn);
      card.appendChild(btnRow);

      container.appendChild(card);
      if (!preserveFocus) {
        focusFirst(container);
      }
      return;
    }

    const title = document.createElement('h2');
    title.textContent = 'Tuỳ chỉnh chi tiết';
    card.appendChild(title);

    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent = 'Nhấn OK để đổi giá trị, bấm Back để quay về màn hình chọn chế độ.';
    card.appendChild(sub);

    const topBackRow = document.createElement('div');
    topBackRow.className = 'btn-row';
    topBackRow.style.marginTop = '0px';
    topBackRow.style.marginBottom = '16px';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'tv-btn';
    backBtn.textContent = '← Quay lại chọn chế độ';
    backBtn.setAttribute('data-focusable', 'true');
    backBtn.onclick = () => {
      this.settingsView = 'hub';
      this.renderSettingsContents(false);
      focusFirst(container);
    };
    topBackRow.appendChild(backBtn);
    card.appendChild(topBackRow);

    if (s.performanceMode === 'ultra-smooth') {
      const note = document.createElement('div');
      note.className = 'ultra-smooth-note';
      note.textContent =
        'Lưu ý: Chế độ hiệu năng Siêu mượt đang tạm khoá chuyển cảnh về Fade nhẹ và tắt Ken Burns. Chuyển sang Cân bằng để dùng đầy đủ hiệu ứng ngẫu nhiên.';
      card.appendChild(note);
    }

    const grid = document.createElement('div');
    grid.className = 'settings-grid';

    const addRow = (label: string, valueText: string, onActivate: () => void) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'setting-item';
      btn.setAttribute('data-focusable', 'true');

      const lbl = document.createElement('span');
      lbl.className = 'setting-label';
      lbl.textContent = label;

      const val = document.createElement('span');
      val.className = 'setting-value';
      val.textContent = valueText;

      btn.appendChild(lbl);
      btn.appendChild(val);
      btn.onclick = () => {
        onActivate();
        this.refreshSettingsIfOpen();
      };
      grid.appendChild(btn);
    };

    addRow(
      'Chế độ trình chiếu',
      formatSettingDisplay('displayPreset', detectDisplayPreset(s)),
      () => {
        const nextPreset = cycleNextDisplayPreset(s);
        this.cb.onUpdateSettings(getDisplayPresetPatch(nextPreset));
      }
    );
    addRow('Quét thư mục con', formatSettingDisplay('includeSubfolders', s.includeSubfolders), () =>
      this.cb.onUpdateSettings({ includeSubfolders: !s.includeSubfolders })
    );
    addRow(
      'Chế độ thời gian',
      formatSettingDisplay('slideDurationMode', s.slideDurationMode),
      () =>
        this.cb.onUpdateSettings({
          slideDurationMode: cycleOptionValue(DURATION_MODES, s.slideDurationMode)
        })
    );
    if (s.slideDurationMode === 'random') {
      addRow(
        'Khoảng ngẫu nhiên',
        `${s.slideDurationMinSec}–${s.slideDurationMaxSec}s`,
        () => {
          const [nextMin, nextMax] = cyclePreset(
            RANDOM_PRESETS,
            s.slideDurationMinSec,
            s.slideDurationMaxSec
          );
          this.cb.onUpdateSettings({
            slideDurationMinSec: nextMin,
            slideDurationMaxSec: nextMax
          });
        }
      );
      addRow('Tối thiểu (ngẫu nhiên)', `${s.slideDurationMinSec}s`, () => {
        const nextMin = cycleOptionValue(RANGE_STEPS, s.slideDurationMinSec);
        this.cb.onUpdateSettings({
          slideDurationMinSec: nextMin,
          slideDurationMaxSec: Math.max(nextMin, s.slideDurationMaxSec)
        });
      });
      addRow('Tối đa (ngẫu nhiên)', `${s.slideDurationMaxSec}s`, () => {
        const nextMax = cycleOptionValue(RANGE_STEPS, s.slideDurationMaxSec);
        this.cb.onUpdateSettings({
          slideDurationMinSec: Math.min(s.slideDurationMinSec, nextMax),
          slideDurationMaxSec: nextMax
        });
      });
    } else {
      addRow('Thời gian mỗi khung', formatSettingDisplay('slideDurationSec', s.slideDurationSec), () =>
        this.cb.onUpdateSettings({
          slideDurationSec: cycleOptionValue(SLIDE_DURATIONS, s.slideDurationSec)
        })
      );
    }
    addRow('Thứ tự phát', formatSettingDisplay('sortOrder', s.sortOrder), () =>
      this.cb.onUpdateSettings({ sortOrder: cycleOptionValue(SORT_ORDER, s.sortOrder) })
    );
    addRow('Bố cục ghép ảnh', formatSettingDisplay('layoutMode', s.layoutMode), () =>
      this.cb.onUpdateSettings({ layoutMode: cycleNextLayout(s.layoutMode) })
    );
    addRow(
      'Cân bằng Smart Auto',
      formatSettingDisplay('smartAutoBalance', s.smartAutoBalance),
      () =>
        this.cb.onUpdateSettings({
          smartAutoBalance: cycleOptionValue(SMART_AUTO_BALANCE_ORDER, s.smartAutoBalance)
        })
    );
    addRow(
      'Kiểu đổi ảnh khung ghép',
      formatSettingDisplay('frameUpdateMode', s.frameUpdateMode),
      () =>
        this.cb.onUpdateSettings({
          frameUpdateMode: cycleOptionValue(FRAME_UPDATE_ORDER, s.frameUpdateMode)
        })
    );
    addRow('Tỷ lệ hiển thị ảnh', formatSettingDisplay('fitMode', s.fitMode), () =>
      this.cb.onUpdateSettings({ fitMode: cycleOptionValue(FIT_ORDER, s.fitMode) })
    );
    addRow('Khoảng cách viền', formatSettingDisplay('gapSize', s.gapSize), () =>
      this.cb.onUpdateSettings({ gapSize: cycleOptionValue(GAP_ORDER, s.gapSize) })
    );
    addRow('Hiệu ứng chuyển cảnh', formatSettingDisplay('transitionType', s.transitionType), () =>
      this.cb.onUpdateSettings({
        transitionType: cycleOptionValue(TRANSITION_ORDER, s.transitionType)
      })
    );
    addRow(
      'Chế độ tốc độ chuyển cảnh',
      formatSettingDisplay('transitionDurationMode', s.transitionDurationMode),
      () =>
        this.cb.onUpdateSettings({
          transitionDurationMode: cycleOptionValue(
            TRANSITION_DURATION_MODE_ORDER,
            s.transitionDurationMode
          )
        })
    );
    if (s.transitionDurationMode === 'fixed') {
      addRow(
        'Tốc độ chuyển cảnh',
        formatSettingDisplay('transitionDurationSec', s.transitionDurationSec),
        () =>
          this.cb.onUpdateSettings({
            transitionDurationSec: cycleOptionValue(TRANSITION_DURATIONS, s.transitionDurationSec)
          })
      );
    }
    addRow('Hiệu ứng Ken Burns', formatSettingDisplay('kenBurnsMode', s.kenBurnsMode), () => {
      const nextMode = cycleOptionValue(KEN_BURNS_ORDER, s.kenBurnsMode);
      this.cb.onUpdateSettings({ kenBurnsMode: nextMode, kenBurns: nextMode !== 'off' });
    });
    addRow('Live Photo (.MOV)', formatSettingDisplay('livePhotoEnabled', s.livePhotoEnabled), () =>
      this.cb.onUpdateSettings({ livePhotoEnabled: !s.livePhotoEnabled })
    );
    addRow('Nhạc nền (MP3)', formatSettingDisplay('musicEnabled', s.music.enabled), () =>
      this.cb.onUpdateSettings({ music: { ...s.music, enabled: !s.music.enabled } })
    );
    addRow('Âm lượng nhạc', formatSettingDisplay('musicVolume', s.music.volume), () =>
      this.cb.onUpdateSettings({
        music: { ...s.music, volume: cycleOptionValue(MUSIC_VOLUMES, s.music.volume) }
      })
    );
    addRow('Thứ tự nhạc', formatSettingDisplay('musicOrder', s.music.order), () =>
      this.cb.onUpdateSettings({
        music: { ...s.music, order: cycleOptionValue(MUSIC_ORDERS, s.music.order) }
      })
    );
    addRow('Chế độ hiệu năng', formatSettingDisplay('performanceMode', s.performanceMode), () =>
      this.cb.onUpdateSettings({
        performanceMode: cycleOptionValue(PERFORMANCE_ORDER, s.performanceMode)
      })
    );
    addRow('Độ phân giải tối đa', formatSettingDisplay('maxResolution', s.maxResolution), () =>
      this.cb.onUpdateSettings({ maxResolution: cycleOptionValue(MAX_RES_ORDER, s.maxResolution) })
    );
    addRow('Hiện thanh tiến trình', formatSettingDisplay('showProgressBar', s.showProgressBar), () =>
      this.cb.onUpdateSettings({ showProgressBar: !s.showProgressBar })
    );
    addRow('Hiện đồng hồ', formatSettingDisplay('showClock', s.overlay.showClock), () =>
      this.cb.onUpdateSettings({
        overlay: { ...s.overlay, showClock: !s.overlay.showClock }
      })
    );
    addRow('Hiện ngày chụp', formatSettingDisplay('showDate', s.overlay.showDate), () =>
      this.cb.onUpdateSettings({
        overlay: { ...s.overlay, showDate: !s.overlay.showDate }
      })
    );
    addRow('Hiện tên album', formatSettingDisplay('showAlbum', s.overlay.showAlbum), () =>
      this.cb.onUpdateSettings({
        overlay: { ...s.overlay, showAlbum: !s.overlay.showAlbum }
      })
    );
    addRow('Hiện địa điểm chụp', formatSettingDisplay('showLocation', s.overlay.showLocation), () =>
      this.cb.onUpdateSettings({
        overlay: { ...s.overlay, showLocation: !s.overlay.showLocation }
      })
    );

    card.appendChild(grid);

    // Folder selector
    if (folders.length > 0) {
      const fTitle = document.createElement('p');
      fTitle.className = 'modal-subtitle';
      fTitle.style.marginTop = '22px';
      fTitle.style.marginBottom = '8px';
      fTitle.textContent = 'Thư mục nguồn (không chọn = chiếu tất cả):';
      card.appendChild(fTitle);

      const fList = document.createElement('div');
      fList.className = 'folder-list';

      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = s.folders.length === 0 ? 'folder-chip selected' : 'folder-chip';
      allBtn.textContent = s.folders.length === 0 ? '✓ Tất cả thư mục' : 'Tất cả thư mục';
      allBtn.setAttribute('data-focusable', 'true');
      allBtn.onclick = () => {
        this.cb.onUpdateSettings({ folders: [] });
        this.refreshSettingsIfOpen();
      };
      fList.appendChild(allBtn);

      for (const f of folders) {
        const selected = s.folders.indexOf(f.path) >= 0;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = selected ? 'folder-chip selected' : 'folder-chip';
        chip.textContent = `${selected ? '✓ ' : ''}${f.path} (${f.totalPhotoCount})`;
        chip.setAttribute('data-focusable', 'true');
        chip.onclick = () => {
          this.cb.onUpdateSettings({ folders: toggleFolderSelection(s.folders, f.path) });
          this.refreshSettingsIfOpen();
        };
        fList.appendChild(chip);
      }
      card.appendChild(fList);
    }

    const btnRow = document.createElement('div');
    btnRow.className = 'btn-row';
    if (this.cb.onResetSettings) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'tv-btn';
      resetBtn.style.borderColor = '#ef4444';
      resetBtn.style.color = '#fca5a5';
      resetBtn.textContent = 'Khôi phục mặc định';
      resetBtn.setAttribute('data-focusable', 'true');
      resetBtn.onclick = () => this.showResetConfirmModal();
      btnRow.appendChild(resetBtn);
    }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tv-btn primary';
    closeBtn.textContent = 'Đóng';
    closeBtn.setAttribute('data-focusable', 'true');
    closeBtn.onclick = () => this.cb.onCloseAll();
    btnRow.appendChild(closeBtn);
    card.appendChild(btnRow);

    container.appendChild(card);
    if (!preserveFocus) {
      focusFirst(container);
    }
  }

  showQrModal(): void {
    this.hideAll();
    const container = this.els.qrModal;
    container.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'modal-card qr-box';

    const title = document.createElement('h2');
    title.textContent = 'Cấu hình bằng điện thoại';
    card.appendChild(title);

    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent = 'Quét mã QR bằng điện thoại cùng mạng Wi-Fi / LAN để chọn thư mục và chỉnh nhanh.';
    card.appendChild(sub);

    const img = document.createElement('img');
    img.src = `${this.cb.getQrImageUrl()}?t=${Date.now()}`;
    img.alt = 'QR code cấu hình';
    card.appendChild(img);

    const urlText = document.createElement('div');
    urlText.className = 'qr-url';
    urlText.textContent = this.cb.getConfigUrl();
    card.appendChild(urlText);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tv-btn primary';
    closeBtn.textContent = 'Đóng';
    closeBtn.setAttribute('data-focusable', 'true');
    closeBtn.onclick = () => this.cb.onCloseAll();
    card.appendChild(closeBtn);

    container.appendChild(card);
    container.classList.remove('hidden');
    focusFirst(container);
  }

  showResetConfirmModal(): void {
    this.hideAll();
    const container = this.els.exitModal;
    container.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '640px';
    card.style.textAlign = 'center';

    const title = document.createElement('h2');
    title.textContent = 'Khôi phục cấu hình mặc định?';
    card.appendChild(title);

    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent =
      'Mọi tuỳ chọn trình chiếu, bố cục, hiệu ứng, nhạc nền và thư mục sẽ về mặc định gốc. Giữ nguyên địa chỉ Pi Server và mã thiết bị.';
    card.appendChild(sub);

    const row = document.createElement('div');
    row.className = 'btn-row';
    row.style.justifyContent = 'center';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'tv-btn primary';
    cancelBtn.textContent = 'Huỷ';
    cancelBtn.setAttribute('data-focusable', 'true');
    cancelBtn.onclick = () => this.showSettingsOverlay();

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'tv-btn';
    confirmBtn.style.backgroundColor = '#b91c1c';
    confirmBtn.style.borderColor = '#ef4444';
    confirmBtn.style.color = '#ffffff';
    confirmBtn.textContent = 'Khôi phục mặc định';
    confirmBtn.setAttribute('data-focusable', 'true');
    confirmBtn.onclick = () => {
      if (this.cb.onResetSettings) this.cb.onResetSettings();
      this.showSettingsOverlay();
    };

    row.appendChild(cancelBtn);
    row.appendChild(confirmBtn);
    card.appendChild(row);

    container.appendChild(card);
    container.classList.remove('hidden');
    focusFirst(container);
  }

  showExitModal(): void {
    this.hideAll();
    const container = this.els.exitModal;
    container.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '580px';
    card.style.textAlign = 'center';

    const title = document.createElement('h2');
    title.textContent = 'Thoát LG Slideshow?';
    card.appendChild(title);

    const row = document.createElement('div');
    row.className = 'btn-row';
    row.style.justifyContent = 'center';

    const stayBtn = document.createElement('button');
    stayBtn.type = 'button';
    stayBtn.className = 'tv-btn primary';
    stayBtn.textContent = 'Ở lại';
    stayBtn.setAttribute('data-focusable', 'true');
    stayBtn.onclick = () => this.cb.onCloseAll();

    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.className = 'tv-btn';
    exitBtn.textContent = 'Thoát';
    exitBtn.setAttribute('data-focusable', 'true');
    exitBtn.onclick = () => this.cb.onExitApp();

    row.appendChild(stayBtn);
    row.appendChild(exitBtn);
    card.appendChild(row);

    container.appendChild(card);
    container.classList.remove('hidden');
    focusFirst(container);
  }
}
