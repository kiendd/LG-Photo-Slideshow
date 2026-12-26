export type LayoutMode = 'smart-auto' | 'single' | 'pair' | 'trio' | 'grid4' | 'mix';

export type FitMode = 'fit-blur' | 'fit-black' | 'fill';

export type DisplayPreset = 'slideshow' | 'digital-frame' | 'party';

export type ActiveDisplayPreset = DisplayPreset | 'custom';

export type GapSize = 'none' | 'thin' | 'medium';

export type TransitionType =
  | 'fade'
  | 'slide'
  | 'push'
  | 'cross-zoom'
  | 'fade-black'
  | 'slide-vertical'
  | 'wipe-horizontal'
  | 'wipe-diagonal'
  | 'curtain-split'
  | 'iris-circle'
  | 'blinds'
  | 'flip-3d'
  | 'cube-3d'
  | 'blur-dissolve'
  | 'cut'
  | 'random'
  | 'random-gentle';

export type KenBurnsMode =
  | 'off'
  | 'random'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-horizontal'
  | 'pan-vertical';

export type TransitionDurationMode = 'fixed' | 'random';

export type FrameUpdateMode = 'whole-frame' | 'single-cell' | 'random';

export type SmartAutoBalance = 'balanced' | 'collage-first' | 'single-first';

export type MusicOrder = 'random' | 'name-asc';

export type MusicCommandAction = 'next' | 'prev' | 'toggle';

export interface MusicSettings {
  enabled: boolean;
  volume: number;
  order: MusicOrder;
}

export interface MusicTrack {
  id: string;
  relPath: string;
  filename: string;
  title: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface LivePhotoMeta {
  relPath: string;
  durationSec: number;
  mtimeMs: number;
  sizeBytes: number;
}

export type PerformanceMode = 'balanced' | 'ultra-smooth';

export type SlideDurationMode = 'fixed' | 'random';

export interface GpsCoords {
  lat: number;
  lon: number;
}

export type SortOrder = 'name-asc' | 'name-desc' | 'date-asc' | 'date-desc' | 'random';

export type MaxResolution = 1920 | 3840;

export type ImageResolution = 960 | 1280 | 1920 | 3840;

export type ImageVariant = 'photo' | 'blur';

export type PhotoOrientation = 'portrait' | 'landscape';

export interface OverlaySettings {
  showClock: boolean;
  showDate: boolean;
  showAlbum: boolean;
  showLocation: boolean;
}

export interface Settings {
  folders: string[];
  includeSubfolders: boolean;
  slideDurationSec: number;
  slideDurationMode: SlideDurationMode;
  slideDurationMinSec: number;
  slideDurationMaxSec: number;
  sortOrder: SortOrder;
  layoutMode: LayoutMode;
  smartAutoBalance: SmartAutoBalance;
  fitMode: FitMode;
  gapSize: GapSize;
  transitionType: TransitionType;
  transitionDurationMode: TransitionDurationMode;
  transitionDurationSec: number;
  kenBurns: boolean;
  kenBurnsMode: KenBurnsMode;
  frameUpdateMode: FrameUpdateMode;
  performanceMode: PerformanceMode;
  livePhotoEnabled: boolean;
  showProgressBar: boolean;
  music: MusicSettings;
  overlay: OverlaySettings;
  maxResolution: MaxResolution;
}

export interface FocalPoint {
  x: number;
  y: number;
  source?: 'face' | 'attention';
}

export interface PhotoItem {
  id: string;
  relPath: string;
  filename: string;
  folder: string;
  album: string;
  width: number;
  height: number;
  orientation: PhotoOrientation;
  exifOrientation: number;
  takenAt?: string;
  gps?: GpsCoords;
  location?: string;
  focal?: FocalPoint;
  livePhoto?: LivePhotoMeta;
  mtimeMs: number;
  sizeBytes: number;
}

export interface FolderInfo {
  path: string;
  name: string;
  photoCount: number;
  totalPhotoCount: number;
}

export type SourceStatusState = 'initializing' | 'ready' | 'disconnected' | 'error';

export interface CacheProgress {
  cached: number;
  total: number;
  warming: boolean;
}

export interface SourceStatus {
  state: SourceStatusState;
  usbRoot: string;
  photoCount: number;
  folderCount: number;
  skippedCount: number;
  message?: string;
  cacheProgress?: CacheProgress;
  updatedAt: string;
}

export type ConcreteLayout = 'single' | 'pair' | 'trio' | 'trio-cols' | 'grid4';

export interface SlideFrame {
  layout: ConcreteLayout;
  photos: PhotoItem[];
}

export interface PlannedSlideFrame extends SlideFrame {
  cellMaxResolution: ImageResolution;
}

export interface DeviceSummary {
  deviceId: string;
  deviceName: string;
  updatedAt: number;
  lastSeenAt: number;
}

export type SseEventName =
  | 'settings:updated'
  | 'devices:updated'
  | 'library:updated'
  | 'source:status'
  | 'music:updated'
  | 'music:command'
  | 'ping';
