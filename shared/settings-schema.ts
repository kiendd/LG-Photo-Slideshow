import type {
  ActiveDisplayPreset,
  DisplayPreset,
  FitMode,
  GapSize,
  LayoutMode,
  MaxResolution,
  MusicOrder,
  MusicSettings,
  OverlaySettings,
  PerformanceMode,
  Settings,
  SlideDurationMode,
  SortOrder,
  TransitionType
} from './types.js';

const LAYOUT_MODES: ReadonlySet<LayoutMode> = new Set([
  'smart-auto',
  'single',
  'pair',
  'trio',
  'grid4',
  'mix'
]);

const FIT_MODES: ReadonlySet<FitMode> = new Set(['fit-blur', 'fit-black', 'fill']);

const GAP_SIZES: ReadonlySet<GapSize> = new Set(['none', 'thin', 'medium']);

export const ANIMATED_TRANSITION_TYPES: readonly TransitionType[] = [
  'fade',
  'slide',
  'push',
  'cross-zoom',
  'fade-black',
  'slide-vertical',
  'wipe-horizontal',
  'wipe-diagonal',
  'curtain-split',
  'iris-circle',
  'blinds',
  'flip-3d',
  'cube-3d',
  'blur-dissolve'
];

const TRANSITION_TYPES: ReadonlySet<TransitionType> = new Set([
  ...ANIMATED_TRANSITION_TYPES,
  'cut',
  'random'
]);

const MUSIC_ORDERS: ReadonlySet<MusicOrder> = new Set(['random', 'name-asc']);

const SORT_ORDERS: ReadonlySet<SortOrder> = new Set([
  'name-asc',
  'name-desc',
  'date-asc',
  'date-desc',
  'random'
]);

const MAX_RESOLUTIONS: ReadonlySet<MaxResolution> = new Set([1920, 3840]);

const PERFORMANCE_MODES: ReadonlySet<PerformanceMode> = new Set(['balanced', 'ultra-smooth']);

const SLIDE_DURATION_MODES: ReadonlySet<SlideDurationMode> = new Set(['fixed', 'random']);

export const DEFAULT_SETTINGS: Settings = {
  folders: [],
  includeSubfolders: true,
  slideDurationSec: 10,
  slideDurationMode: 'random',
  slideDurationMinSec: 10,
  slideDurationMaxSec: 30,
  sortOrder: 'random',
  layoutMode: 'smart-auto',
  fitMode: 'fill',
  gapSize: 'thin',
  transitionType: 'random',
  transitionDurationSec: 0.9,
  kenBurns: true,
  performanceMode: 'balanced',
  livePhotoEnabled: true,
  showProgressBar: true,
  music: {
    enabled: true,
    volume: 40,
    order: 'random'
  },
  overlay: {
    showClock: true,
    showDate: true,
    showAlbum: true,
    showLocation: true
  },
  maxResolution: 1920
};

export type DisplayPresetSpec = Pick<
  Settings,
  | 'slideDurationMode'
  | 'slideDurationSec'
  | 'slideDurationMinSec'
  | 'slideDurationMaxSec'
  | 'layoutMode'
  | 'fitMode'
  | 'transitionType'
  | 'transitionDurationSec'
  | 'kenBurns'
  | 'livePhotoEnabled'
  | 'showProgressBar'
  | 'overlay'
>;

export const DISPLAY_PRESET_ORDER: readonly DisplayPreset[] = [
  'slideshow',
  'digital-frame',
  'party'
];

export const DISPLAY_PRESETS: Record<DisplayPreset, DisplayPresetSpec> = {
  slideshow: {
    slideDurationMode: 'random',
    slideDurationSec: 10,
    slideDurationMinSec: 10,
    slideDurationMaxSec: 30,
    layoutMode: 'smart-auto',
    fitMode: 'fill',
    transitionType: 'random',
    transitionDurationSec: 0.9,
    kenBurns: true,
    livePhotoEnabled: true,
    showProgressBar: true,
    overlay: {
      showClock: true,
      showDate: true,
      showAlbum: true,
      showLocation: true
    }
  },
  'digital-frame': {
    slideDurationMode: 'fixed',
    slideDurationSec: 60,
    slideDurationMinSec: 10,
    slideDurationMaxSec: 30,
    layoutMode: 'single',
    fitMode: 'fill',
    transitionType: 'fade',
    transitionDurationSec: 1.5,
    kenBurns: false,
    livePhotoEnabled: false,
    showProgressBar: false,
    overlay: {
      showClock: true,
      showDate: false,
      showAlbum: false,
      showLocation: false
    }
  },
  party: {
    slideDurationMode: 'fixed',
    slideDurationSec: 8,
    slideDurationMinSec: 10,
    slideDurationMaxSec: 30,
    layoutMode: 'smart-auto',
    fitMode: 'fill',
    transitionType: 'random',
    transitionDurationSec: 0.7,
    kenBurns: true,
    livePhotoEnabled: true,
    showProgressBar: true,
    overlay: {
      showClock: false,
      showDate: false,
      showAlbum: false,
      showLocation: false
    }
  }
};

export function getDisplayPresetPatch(preset: DisplayPreset): Partial<Settings> {
  const spec = DISPLAY_PRESETS[preset];
  const patch: Partial<Settings> = {
    slideDurationMode: spec.slideDurationMode,
    layoutMode: spec.layoutMode,
    fitMode: spec.fitMode,
    transitionType: spec.transitionType,
    transitionDurationSec: spec.transitionDurationSec,
    kenBurns: spec.kenBurns,
    livePhotoEnabled: spec.livePhotoEnabled,
    showProgressBar: spec.showProgressBar,
    overlay: { ...spec.overlay }
  };
  if (spec.slideDurationMode === 'random') {
    patch.slideDurationMinSec = spec.slideDurationMinSec;
    patch.slideDurationMaxSec = spec.slideDurationMaxSec;
  } else {
    patch.slideDurationSec = spec.slideDurationSec;
  }
  return patch;
}

export function applyDisplayPreset(base: Settings, preset: DisplayPreset): Settings {
  return normalizeSettings(getDisplayPresetPatch(preset), base);
}

export function detectDisplayPreset(settings: Settings): ActiveDisplayPreset {
  for (let i = 0; i < DISPLAY_PRESET_ORDER.length; i++) {
    const key = DISPLAY_PRESET_ORDER[i];
    const spec = DISPLAY_PRESETS[key];
    const durationMatch =
      spec.slideDurationMode === 'random'
        ? settings.slideDurationMode === 'random' &&
          settings.slideDurationMinSec === spec.slideDurationMinSec &&
          settings.slideDurationMaxSec === spec.slideDurationMaxSec
        : settings.slideDurationMode === 'fixed' &&
          settings.slideDurationSec === spec.slideDurationSec;
    if (
      durationMatch &&
      settings.layoutMode === spec.layoutMode &&
      settings.fitMode === spec.fitMode &&
      settings.transitionType === spec.transitionType &&
      Math.abs(settings.transitionDurationSec - spec.transitionDurationSec) < 0.05 &&
      settings.kenBurns === spec.kenBurns &&
      settings.livePhotoEnabled === spec.livePhotoEnabled &&
      settings.showProgressBar === spec.showProgressBar &&
      settings.overlay.showClock === spec.overlay.showClock &&
      settings.overlay.showDate === spec.overlay.showDate &&
      settings.overlay.showAlbum === spec.overlay.showAlbum &&
      settings.overlay.showLocation === spec.overlay.showLocation
    ) {
      return key;
    }
  }
  return 'custom';
}

function cloneSettings(source: Settings): Settings {
  return {
    ...source,
    folders: [...source.folders],
    music: { ...source.music },
    overlay: { ...source.overlay }
  };
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function sanitizeFolderPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
  if (!normalized) return null;
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return null;
  }
  return segments.join('/');
}

function normalizeFolders(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = sanitizeFolderPath(item);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

function normalizeOverlay(raw: unknown, fallback: OverlaySettings): OverlaySettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  return {
    showClock: typeof obj.showClock === 'boolean' ? obj.showClock : fallback.showClock,
    showDate: typeof obj.showDate === 'boolean' ? obj.showDate : fallback.showDate,
    showAlbum: typeof obj.showAlbum === 'boolean' ? obj.showAlbum : fallback.showAlbum,
    showLocation: typeof obj.showLocation === 'boolean' ? obj.showLocation : fallback.showLocation
  };
}

function normalizeMusic(raw: unknown, fallback: MusicSettings): MusicSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const volume =
    typeof obj.volume === 'number' && Number.isFinite(obj.volume)
      ? clamp(Math.round(obj.volume), 0, 100)
      : fallback.volume;
  const order =
    typeof obj.order === 'string' && MUSIC_ORDERS.has(obj.order as MusicOrder)
      ? (obj.order as MusicOrder)
      : fallback.order;
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled,
    volume,
    order
  };
}

export function resolveSlideDurationSec(
  settings: Pick<
    Settings,
    'slideDurationMode' | 'slideDurationSec' | 'slideDurationMinSec' | 'slideDurationMaxSec'
  >,
  rng: () => number = Math.random
): number {
  if (settings.slideDurationMode !== 'random') {
    return clamp(Math.round(settings.slideDurationSec), 3, 3600);
  }
  const lo = clamp(Math.round(Math.min(settings.slideDurationMinSec, settings.slideDurationMaxSec)), 3, 3600);
  const hi = clamp(Math.round(Math.max(settings.slideDurationMinSec, settings.slideDurationMaxSec)), 3, 3600);
  if (hi <= lo) return lo;
  const r = Math.max(0, Math.min(0.9999999, rng()));
  return lo + Math.floor(r * (hi - lo + 1));
}

export function normalizeSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const fallback = cloneSettings(base);
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return fallback;
  }
  const raw = input as Record<string, unknown>;

  const slideDurationSec =
    typeof raw.slideDurationSec === 'number' && Number.isFinite(raw.slideDurationSec)
      ? clamp(Math.round(raw.slideDurationSec), 3, 3600)
      : fallback.slideDurationSec;

  const slideDurationMode =
    typeof raw.slideDurationMode === 'string' &&
    SLIDE_DURATION_MODES.has(raw.slideDurationMode as SlideDurationMode)
      ? (raw.slideDurationMode as SlideDurationMode)
      : fallback.slideDurationMode;

  const rawMin =
    typeof raw.slideDurationMinSec === 'number' && Number.isFinite(raw.slideDurationMinSec)
      ? clamp(Math.round(raw.slideDurationMinSec), 3, 3600)
      : fallback.slideDurationMinSec;
  const rawMax =
    typeof raw.slideDurationMaxSec === 'number' && Number.isFinite(raw.slideDurationMaxSec)
      ? clamp(Math.round(raw.slideDurationMaxSec), 3, 3600)
      : fallback.slideDurationMaxSec;
  const slideDurationMinSec = Math.min(rawMin, rawMax);
  const slideDurationMaxSec = Math.max(rawMin, rawMax);

  const transitionDurationSec =
    typeof raw.transitionDurationSec === 'number' && Number.isFinite(raw.transitionDurationSec)
      ? Math.round(clamp(raw.transitionDurationSec, 0.5, 2.0) * 100) / 100
      : fallback.transitionDurationSec;

  const layoutMode =
    typeof raw.layoutMode === 'string' && LAYOUT_MODES.has(raw.layoutMode as LayoutMode)
      ? (raw.layoutMode as LayoutMode)
      : fallback.layoutMode;

  const fitMode =
    typeof raw.fitMode === 'string' && FIT_MODES.has(raw.fitMode as FitMode)
      ? (raw.fitMode as FitMode)
      : fallback.fitMode;

  const gapSize =
    typeof raw.gapSize === 'string' && GAP_SIZES.has(raw.gapSize as GapSize)
      ? (raw.gapSize as GapSize)
      : fallback.gapSize;

  const transitionType =
    typeof raw.transitionType === 'string' && TRANSITION_TYPES.has(raw.transitionType as TransitionType)
      ? (raw.transitionType as TransitionType)
      : fallback.transitionType;

  const sortOrder =
    typeof raw.sortOrder === 'string' && SORT_ORDERS.has(raw.sortOrder as SortOrder)
      ? (raw.sortOrder as SortOrder)
      : fallback.sortOrder;

  const maxResolution =
    typeof raw.maxResolution === 'number' && MAX_RESOLUTIONS.has(raw.maxResolution as MaxResolution)
      ? (raw.maxResolution as MaxResolution)
      : fallback.maxResolution;

  const performanceMode =
    typeof raw.performanceMode === 'string' &&
    PERFORMANCE_MODES.has(raw.performanceMode as PerformanceMode)
      ? (raw.performanceMode as PerformanceMode)
      : fallback.performanceMode;

  return {
    folders: normalizeFolders(raw.folders, fallback.folders),
    includeSubfolders:
      typeof raw.includeSubfolders === 'boolean' ? raw.includeSubfolders : fallback.includeSubfolders,
    slideDurationSec,
    slideDurationMode,
    slideDurationMinSec,
    slideDurationMaxSec,
    sortOrder,
    layoutMode,
    fitMode,
    gapSize,
    transitionType,
    transitionDurationSec,
    kenBurns: typeof raw.kenBurns === 'boolean' ? raw.kenBurns : fallback.kenBurns,
    performanceMode,
    livePhotoEnabled:
      typeof raw.livePhotoEnabled === 'boolean' ? raw.livePhotoEnabled : fallback.livePhotoEnabled,
    showProgressBar:
      typeof raw.showProgressBar === 'boolean' ? raw.showProgressBar : fallback.showProgressBar,
    music: normalizeMusic(raw.music, fallback.music),
    overlay: normalizeOverlay(raw.overlay, fallback.overlay),
    maxResolution
  };
}
