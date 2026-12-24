export type LayoutMode = 'smart-auto' | 'single' | 'pair' | 'trio' | 'grid4' | 'mix';

export type FitMode = 'fit-blur' | 'fit-black' | 'fill';

export type GapSize = 'none' | 'thin' | 'medium';

export type TransitionType = 'fade' | 'slide' | 'push' | 'cross-zoom' | 'cut' | 'random';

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
  fitMode: FitMode;
  gapSize: GapSize;
  transitionType: TransitionType;
  transitionDurationSec: number;
  kenBurns: boolean;
  performanceMode: PerformanceMode;
  overlay: OverlaySettings;
  maxResolution: MaxResolution;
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

export type SseEventName = 'settings:updated' | 'library:updated' | 'source:status' | 'ping';
