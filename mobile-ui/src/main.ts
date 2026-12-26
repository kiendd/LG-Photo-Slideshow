import {
  DEFAULT_SETTINGS,
  detectDisplayPreset,
  getDisplayPresetPatch,
  normalizeSettings
} from '../../shared/settings-schema.js';
import type {
  ActiveDisplayPreset,
  DeviceSummary,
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
  SourceStatus,
  TransitionDurationMode,
  TransitionType
} from '../../shared/types.js';

interface MusicListPayload {
  totalTracks: number;
  musicRootMode: 'music-dir' | 'usb-wide' | 'none';
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

let settings: Settings = normalizeSettings(DEFAULT_SETTINGS);
let folders: FolderInfo[] = [];
let devices: DeviceSummary[] = [];
let selectedDeviceId = 'default';
let detailedExpanded = false;
let lastDetectedPreset: ActiveDisplayPreset = 'slideshow';

const statusBadge = byId<HTMLSpanElement>('status-badge');
const deviceSelectEl = byId<HTMLSelectElement>('deviceSelect');
const presetBadge = byId<HTMLSpanElement>('preset-badge');
const detailedGroup = byId<HTMLDivElement>('detailed-settings-group');
const syncNote = byId<HTMLParagraphElement>('sync-note');
const foldersList = byId<HTMLDivElement>('folders-list');
const includeSubfoldersEl = byId<HTMLInputElement>('includeSubfolders');
const slideDurationModeEl = byId<HTMLSelectElement>('slideDurationMode');
const fixedDurationField = byId<HTMLDivElement>('fixed-duration-field');
const randomDurationFields = byId<HTMLDivElement>('random-duration-fields');
const slideDurationEl = byId<HTMLInputElement>('slideDurationSec');
const slideDurationMinEl = byId<HTMLInputElement>('slideDurationMinSec');
const slideDurationMaxEl = byId<HTMLInputElement>('slideDurationMaxSec');
const sortOrderEl = byId<HTMLSelectElement>('sortOrder');
const maxResolutionEl = byId<HTMLSelectElement>('maxResolution');
const layoutModeEl = byId<HTMLSelectElement>('layoutMode');
const smartAutoBalanceEl = byId<HTMLSelectElement>('smartAutoBalance');
const frameUpdateModeEl = byId<HTMLSelectElement>('frameUpdateMode');
const fitModeEl = byId<HTMLSelectElement>('fitMode');
const gapSizeEl = byId<HTMLSelectElement>('gapSize');
const transitionTypeEl = byId<HTMLSelectElement>('transitionType');
const transitionDurationModeEl = byId<HTMLSelectElement>('transitionDurationMode');
const transitionDurationFixedField = byId<HTMLDivElement>('transition-duration-fixed-field');
const transitionDurationEl = byId<HTMLInputElement>('transitionDurationSec');
const transitionDurationLabel = byId<HTMLElement>('transitionDurationLabel');
const kenBurnsModeEl = byId<HTMLSelectElement>('kenBurnsMode');
const ultraSmoothNoteEl = byId<HTMLDivElement>('ultra-smooth-note');
const performanceModeEl = byId<HTMLSelectElement>('performanceMode');
const livePhotoEnabledEl = byId<HTMLInputElement>('livePhotoEnabled');
const musicSummaryEl = byId<HTMLParagraphElement>('music-summary');
const musicEnabledEl = byId<HTMLInputElement>('musicEnabled');
const musicVolumeEl = byId<HTMLInputElement>('musicVolume');
const musicVolumeLabel = byId<HTMLElement>('musicVolumeLabel');
const musicOrderEl = byId<HTMLSelectElement>('musicOrder');
const musicPrevBtn = byId<HTMLButtonElement>('musicPrevBtn');
const musicNextBtn = byId<HTMLButtonElement>('musicNextBtn');
const showProgressBarEl = byId<HTMLInputElement>('showProgressBar');
const showClockEl = byId<HTMLInputElement>('showClock');

const PRESET_LABELS: Record<ActiveDisplayPreset, string> = {
  slideshow: 'Slideshow gia đình',
  'digital-frame': 'Khung tranh kỹ thuật số',
  party: 'Tiệc / Trưng bày',
  custom: 'Tuỳ chỉnh'
};
const showDateEl = byId<HTMLInputElement>('showDate');
const showAlbumEl = byId<HTMLInputElement>('showAlbum');
const showLocationEl = byId<HTMLInputElement>('showLocation');
const resetDefaultsBtn = byId<HTMLButtonElement>('btn-reset-defaults');
const resetConfirmBox = byId<HTMLDivElement>('reset-confirm-box');
const resetCancelBtn = byId<HTMLButtonElement>('btn-reset-cancel');
const resetConfirmBtn = byId<HTMLButtonElement>('btn-reset-confirm');

function renderStatus(status: SourceStatus): void {
  if (status.state === 'ready') {
    let text = `USB sẵn sàng (${status.photoCount} ảnh)`;
    if (status.cacheProgress && status.cacheProgress.total > 0) {
      if (status.cacheProgress.warming) {
        text += ` • tối ưu nền ${status.cacheProgress.cached}/${status.cacheProgress.total}`;
      } else if (status.cacheProgress.cached >= status.cacheProgress.total) {
        text += ' • đã sẵn sàng';
      }
    }
    statusBadge.textContent = text;
    statusBadge.className = 'badge ready';
  } else if (status.state === 'disconnected') {
    statusBadge.textContent = 'USB tạm ngắt';
    statusBadge.className = 'badge warn';
  } else if (status.state === 'error') {
    statusBadge.textContent = 'Lỗi USB';
    statusBadge.className = 'badge warn';
  } else {
    statusBadge.textContent = 'Đang quét...';
    statusBadge.className = 'badge';
  }
}

function renderFolders(): void {
  foldersList.innerHTML = '';

  const allLabel = document.createElement('label');
  allLabel.className = settings.folders.length === 0 ? 'folder-option selected' : 'folder-option';
  const allText = document.createElement('span');
  allText.textContent = 'Tất cả thư mục';
  const allCheck = document.createElement('input');
  allCheck.type = 'checkbox';
  allCheck.checked = settings.folders.length === 0;
  allCheck.onchange = () => {
    void savePatch({ folders: [] });
  };
  allLabel.appendChild(allText);
  allLabel.appendChild(allCheck);
  foldersList.appendChild(allLabel);

  if (folders.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'subtitle';
    empty.textContent = 'Không tìm thấy thư mục con nào trong USB (đang chiếu ảnh ở thư mục gốc).';
    foldersList.appendChild(empty);
    return;
  }

  for (const folder of folders) {
    const isSelected = settings.folders.indexOf(folder.path) >= 0;
    const row = document.createElement('label');
    row.className = isSelected ? 'folder-option selected' : 'folder-option';

    const name = document.createElement('span');
    name.textContent = `${folder.path} (${folder.totalPhotoCount} ảnh)`;

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = isSelected;
    check.onchange = () => {
      const next = check.checked
        ? [...settings.folders, folder.path]
        : settings.folders.filter((p) => p !== folder.path);
      void savePatch({ folders: next });
    };

    row.appendChild(name);
    row.appendChild(check);
    foldersList.appendChild(row);
  }
}

function renderMusicSummary(info: MusicListPayload): void {
  if (info.totalTracks === 0) {
    musicSummaryEl.textContent = 'Chưa có tệp .mp3 trên USB (chép vào thư mục music/ để phát nhạc nền).';
    return;
  }
  const sourceLabel = info.musicRootMode === 'music-dir' ? 'thư mục music/' : 'toàn USB';
  musicSummaryEl.textContent = `Có ${info.totalTracks} bài MP3 (${sourceLabel}).`;
}

function renderForm(): void {
  includeSubfoldersEl.checked = settings.includeSubfolders;
  slideDurationModeEl.value = settings.slideDurationMode;
  const isRandom = settings.slideDurationMode === 'random';
  fixedDurationField.classList.toggle('hidden', isRandom);
  randomDurationFields.classList.toggle('hidden', !isRandom);
  slideDurationEl.value = String(settings.slideDurationSec);
  slideDurationMinEl.value = String(settings.slideDurationMinSec);
  slideDurationMaxEl.value = String(settings.slideDurationMaxSec);
  sortOrderEl.value = settings.sortOrder;
  maxResolutionEl.value = String(settings.maxResolution);
  livePhotoEnabledEl.checked = settings.livePhotoEnabled;
  layoutModeEl.value = settings.layoutMode;
  smartAutoBalanceEl.value = settings.smartAutoBalance;
  frameUpdateModeEl.value = settings.frameUpdateMode;
  fitModeEl.value = settings.fitMode;
  gapSizeEl.value = settings.gapSize;
  transitionTypeEl.value = settings.transitionType;
  transitionDurationModeEl.value = settings.transitionDurationMode;
  transitionDurationFixedField.classList.toggle('hidden', settings.transitionDurationMode === 'random');
  transitionDurationEl.value = String(settings.transitionDurationSec);
  transitionDurationLabel.textContent = `${settings.transitionDurationSec.toFixed(1)}s`;
  kenBurnsModeEl.value = settings.kenBurnsMode;
  performanceModeEl.value = settings.performanceMode;
  ultraSmoothNoteEl.classList.toggle('hidden', settings.performanceMode !== 'ultra-smooth');
  musicEnabledEl.checked = settings.music.enabled;
  musicVolumeEl.value = String(settings.music.volume);
  musicVolumeLabel.textContent = `${settings.music.volume}%`;
  musicOrderEl.value = settings.music.order;
  showProgressBarEl.checked = settings.showProgressBar;
  showClockEl.checked = settings.overlay.showClock;
  showDateEl.checked = settings.overlay.showDate;
  showAlbumEl.checked = settings.overlay.showAlbum;
  showLocationEl.checked = settings.overlay.showLocation;

  const activePreset = detectDisplayPreset(settings);
  lastDetectedPreset = activePreset;
  presetBadge.textContent = PRESET_LABELS[activePreset];
  presetBadge.className = activePreset === 'custom' ? 'badge warn' : 'badge ready';
  detailedGroup.classList.toggle('hidden', !detailedExpanded);
  const modeBtns = document.querySelectorAll('[data-display-preset]');
  for (let i = 0; i < modeBtns.length; i++) {
    const btn = modeBtns[i] as HTMLButtonElement;
    const key = btn.dataset.displayPreset;
    if (key === 'custom') {
      btn.classList.toggle('expanded', activePreset === 'custom' || detailedExpanded);
      btn.classList.remove('active');
    } else {
      btn.classList.toggle('active', key === activePreset);
    }
  }
  renderFolders();
}

function readInitialDeviceParam(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const d = params.get('device') || params.get('deviceId');
    return d && d.trim() ? d.trim() : null;
  } catch {
    return null;
  }
}

function settingsUrlFor(deviceId: string): string {
  return deviceId && deviceId !== 'default'
    ? `/api/settings?deviceId=${encodeURIComponent(deviceId)}`
    : '/api/settings';
}

function renderDevices(): void {
  deviceSelectEl.innerHTML = '';
  const seen = new Set<string>();
  const addOpt = (id: string, label: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = label;
    deviceSelectEl.appendChild(opt);
  };
  for (const d of devices) {
    addOpt(d.deviceId, `${d.deviceName} (${d.deviceId})`);
  }
  if (selectedDeviceId !== 'default' && !seen.has(selectedDeviceId)) {
    addOpt(selectedDeviceId, selectedDeviceId);
  }
  if (devices.length === 0 || selectedDeviceId === 'default') {
    addOpt('default', 'Hồ sơ mặc định (TV cũ)');
  }
  deviceSelectEl.value = selectedDeviceId;
}

async function savePatch(patch: Partial<Settings>): Promise<void> {
  syncNote.textContent = 'Đang đồng bộ lên TV...';
  const optimistic = normalizeSettings(patch, settings);
  try {
    const res = await fetch(settingsUrlFor(selectedDeviceId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...patch, deviceId: selectedDeviceId })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    settings = normalizeSettings(await res.json(), optimistic);
    renderForm();
    syncNote.textContent = 'Đã đồng bộ lên TV lúc ' + new Date().toLocaleTimeString('vi-VN');
  } catch {
    syncNote.textContent = 'Lỗi lưu cấu hình. Kiểm tra kết nối mạng LAN.';
  }
}

async function switchDevice(nextId: string): Promise<void> {
  selectedDeviceId = nextId || 'default';
  try {
    const u = new URL(window.location.href);
    if (selectedDeviceId === 'default') {
      u.searchParams.delete('device');
      u.searchParams.delete('deviceId');
    } else {
      u.searchParams.set('device', selectedDeviceId);
      u.searchParams.delete('deviceId');
    }
    window.history.replaceState(null, '', u.toString());
  } catch {
    // ignore history errors
  }
  const res = await fetch(settingsUrlFor(selectedDeviceId), { cache: 'no-store' });
  if (res.ok) {
    settings = normalizeSettings(await res.json());
    detailedExpanded = detectDisplayPreset(settings) === 'custom';
    renderForm();
  }
}

async function loadInitial(): Promise<void> {
  const [statusRes, devicesRes, foldersRes, musicRes] = await Promise.all([
    fetch('/api/status', { cache: 'no-store' }),
    fetch('/api/devices', { cache: 'no-store' }).catch(() => null),
    fetch('/api/folders', { cache: 'no-store' }),
    fetch('/api/music', { cache: 'no-store' }).catch(() => null)
  ]);
  renderStatus((await statusRes.json()) as SourceStatus);
  if (devicesRes && devicesRes.ok) {
    const devData = (await devicesRes.json()) as { devices?: DeviceSummary[] };
    devices = Array.isArray(devData.devices) ? devData.devices : [];
  }
  const fromUrl = readInitialDeviceParam();
  if (fromUrl) {
    selectedDeviceId = fromUrl;
  } else if (devices.length > 0) {
    selectedDeviceId = devices[0].deviceId;
  } else {
    selectedDeviceId = 'default';
  }
  renderDevices();

  const settingsRes = await fetch(settingsUrlFor(selectedDeviceId), { cache: 'no-store' });
  settings = normalizeSettings(await settingsRes.json());
  detailedExpanded = detectDisplayPreset(settings) === 'custom';
  const folderData = (await foldersRes.json()) as { folders: FolderInfo[] };
  folders = folderData.folders;
  if (musicRes && musicRes.ok) {
    renderMusicSummary((await musicRes.json()) as MusicListPayload);
  }
  renderForm();
}

async function sendMusicCommand(action: 'next' | 'prev'): Promise<void> {
  syncNote.textContent = action === 'next' ? 'Đang chuyển sang bài tiếp theo...' : 'Đang quay lại bài trước...';
  try {
    const res = await fetch('/api/music/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        ...(selectedDeviceId !== 'default' ? { deviceId: selectedDeviceId } : {})
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    syncNote.textContent = 'Đã gửi lệnh điều khiển nhạc lên TV.';
  } catch {
    syncNote.textContent = 'Không gửi được lệnh điều khiển nhạc.';
  }
}

function bindEvents(): void {
  deviceSelectEl.onchange = () => {
    void switchDevice(deviceSelectEl.value);
  };
  includeSubfoldersEl.onchange = () => {
    void savePatch({ includeSubfolders: includeSubfoldersEl.checked });
  };
  slideDurationModeEl.onchange = () => {
    void savePatch({ slideDurationMode: slideDurationModeEl.value as SlideDurationMode });
  };
  slideDurationEl.onchange = () => {
    void savePatch({ slideDurationSec: Number(slideDurationEl.value) });
  };
  const saveRange = () => {
    void savePatch({
      slideDurationMinSec: Number(slideDurationMinEl.value),
      slideDurationMaxSec: Number(slideDurationMaxEl.value)
    });
  };
  slideDurationMinEl.onchange = saveRange;
  slideDurationMaxEl.onchange = saveRange;
  const modeBtns = document.querySelectorAll('[data-display-preset]');
  for (let i = 0; i < modeBtns.length; i++) {
    const btn = modeBtns[i] as HTMLButtonElement;
    btn.onclick = () => {
      const preset = btn.dataset.displayPreset as ActiveDisplayPreset | undefined;
      if (!preset) return;
      if (preset === 'custom') {
        detailedExpanded = true;
        renderForm();
        if (typeof detailedGroup.scrollIntoView === 'function') {
          detailedGroup.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      detailedExpanded = false;
      void savePatch(getDisplayPresetPatch(preset as DisplayPreset));
    };
  }
  const presetBtns = document.querySelectorAll('.preset-btn[data-min]');
  for (let i = 0; i < presetBtns.length; i++) {
    const btn = presetBtns[i] as HTMLButtonElement;
    btn.onclick = () => {
      void savePatch({
        slideDurationMode: 'random',
        slideDurationMinSec: Number(btn.dataset.min ?? 10),
        slideDurationMaxSec: Number(btn.dataset.max ?? 30)
      });
    };
  }
  sortOrderEl.onchange = () => {
    void savePatch({ sortOrder: sortOrderEl.value as SortOrder });
  };
  maxResolutionEl.onchange = () => {
    void savePatch({ maxResolution: Number(maxResolutionEl.value) as MaxResolution });
  };
  layoutModeEl.onchange = () => {
    void savePatch({ layoutMode: layoutModeEl.value as LayoutMode });
  };
  smartAutoBalanceEl.onchange = () => {
    void savePatch({ smartAutoBalance: smartAutoBalanceEl.value as SmartAutoBalance });
  };
  frameUpdateModeEl.onchange = () => {
    void savePatch({ frameUpdateMode: frameUpdateModeEl.value as FrameUpdateMode });
  };
  fitModeEl.onchange = () => {
    void savePatch({ fitMode: fitModeEl.value as FitMode });
  };
  gapSizeEl.onchange = () => {
    void savePatch({ gapSize: gapSizeEl.value as GapSize });
  };
  transitionTypeEl.onchange = () => {
    void savePatch({ transitionType: transitionTypeEl.value as TransitionType });
  };
  transitionDurationModeEl.onchange = () => {
    void savePatch({
      transitionDurationMode: transitionDurationModeEl.value as TransitionDurationMode
    });
  };
  transitionDurationEl.oninput = () => {
    transitionDurationLabel.textContent = `${Number(transitionDurationEl.value).toFixed(1)}s`;
  };
  transitionDurationEl.onchange = () => {
    void savePatch({ transitionDurationSec: Number(transitionDurationEl.value) });
  };
  kenBurnsModeEl.onchange = () => {
    const mode = kenBurnsModeEl.value as KenBurnsMode;
    void savePatch({ kenBurnsMode: mode, kenBurns: mode !== 'off' });
  };
  performanceModeEl.onchange = () => {
    void savePatch({ performanceMode: performanceModeEl.value as PerformanceMode });
  };
  livePhotoEnabledEl.onchange = () => {
    void savePatch({ livePhotoEnabled: livePhotoEnabledEl.checked });
  };
  const saveMusic = () => {
    void savePatch({
      music: {
        enabled: musicEnabledEl.checked,
        volume: Number(musicVolumeEl.value),
        order: musicOrderEl.value as MusicOrder
      }
    });
  };
  musicEnabledEl.onchange = saveMusic;
  musicVolumeEl.oninput = () => {
    musicVolumeLabel.textContent = `${musicVolumeEl.value}%`;
  };
  musicVolumeEl.onchange = saveMusic;
  musicOrderEl.onchange = saveMusic;
  musicPrevBtn.onclick = () => {
    void sendMusicCommand('prev');
  };
  musicNextBtn.onclick = () => {
    void sendMusicCommand('next');
  };
  const saveOverlay = () => {
    void savePatch({
      overlay: {
        showClock: showClockEl.checked,
        showDate: showDateEl.checked,
        showAlbum: showAlbumEl.checked,
        showLocation: showLocationEl.checked
      }
    });
  };
  showProgressBarEl.onchange = () => {
    void savePatch({ showProgressBar: showProgressBarEl.checked });
  };
  showClockEl.onchange = saveOverlay;
  showDateEl.onchange = saveOverlay;
  showAlbumEl.onchange = saveOverlay;
  showLocationEl.onchange = saveOverlay;

  resetDefaultsBtn.onclick = () => {
    resetConfirmBox.classList.remove('hidden');
  };
  resetCancelBtn.onclick = () => {
    resetConfirmBox.classList.add('hidden');
  };
  resetConfirmBtn.onclick = () => {
    void resetSelectedDevice();
  };
}

async function resetSelectedDevice(): Promise<void> {
  syncNote.textContent = 'Đang khôi phục cấu hình mặc định...';
  try {
    const endpoint =
      selectedDeviceId && selectedDeviceId !== 'default'
        ? `/api/settings/reset?deviceId=${encodeURIComponent(selectedDeviceId)}`
        : '/api/settings/reset';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: selectedDeviceId })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    settings = normalizeSettings(await res.json());
    detailedExpanded = false;
    resetConfirmBox.classList.add('hidden');
    renderForm();
    syncNote.textContent =
      'Đã khôi phục mặc định lúc ' + new Date().toLocaleTimeString('vi-VN');
  } catch {
    syncNote.textContent = 'Lỗi khôi phục mặc định. Kiểm tra kết nối mạng LAN.';
  }
}

function subscribeSse(): void {
  const es = new EventSource('/api/events');
  es.addEventListener('devices:updated', (e) => {
    try {
      const data = JSON.parse((e as MessageEvent<string>).data) as { devices?: DeviceSummary[] };
      if (Array.isArray(data.devices)) {
        devices = data.devices;
        renderDevices();
      }
    } catch {
      // ignore
    }
  });
  es.addEventListener('settings:updated', (e) => {
    try {
      const parsed = JSON.parse((e as MessageEvent<string>).data) as Record<string, unknown>;
      const eventDev = typeof parsed.deviceId === 'string' ? parsed.deviceId : 'default';
      if (eventDev !== selectedDeviceId) return;
      const prevPreset = lastDetectedPreset;
      settings = normalizeSettings(parsed, settings);
      const nextPreset = detectDisplayPreset(settings);
      if (nextPreset === 'custom') {
        detailedExpanded = true;
      } else if (prevPreset === 'custom') {
        detailedExpanded = false;
      }
      renderForm();
    } catch {
      // ignore malformed event
    }
  });
  es.addEventListener('source:status', (e) => {
    try {
      renderStatus(JSON.parse((e as MessageEvent<string>).data) as SourceStatus);
    } catch {
      // ignore
    }
  });
  es.addEventListener('library:updated', () => {
    fetch('/api/folders', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: { folders: FolderInfo[] }) => {
        folders = data.folders;
        renderFolders();
      })
      .catch(() => {});
  });
  es.addEventListener('music:updated', () => {
    fetch('/api/music', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: MusicListPayload) => renderMusicSummary(data))
      .catch(() => {});
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  void loadInitial().then(() => subscribeSse());
});
