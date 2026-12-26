#include "settings_panel.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace lgs {
namespace {

const int kFixedDurations[] = {5, 10, 15, 20, 30, 45, 60, 90, 120};
constexpr size_t kFixedDurationsCount = 9;

const int kRangeSteps[] = {5, 10, 15, 20, 25, 30, 45, 60, 90, 120};
constexpr size_t kRangeStepsCount = 10;

const std::pair<int, int> kPresets[] = {{5, 15}, {10, 30}, {15, 45}, {20, 60}};
constexpr size_t kPresetsCount = 4;

const char* const kSortOrders[] = {"random", "name-asc", "name-desc", "date-desc", "date-asc"};
constexpr size_t kSortOrdersCount = 5;

const char* const kLayouts[] = {"smart-auto", "single", "pair", "trio", "grid4", "mix"};
constexpr size_t kLayoutsCount = 6;

const FitMode kFits[] = {FitMode::FitBlur, FitMode::FitBlack, FitMode::Fill};
constexpr size_t kFitsCount = 3;

const GapSize kGaps[] = {GapSize::None, GapSize::Thin, GapSize::Medium};
constexpr size_t kGapsCount = 3;

const float kTransDurations[] = {0.5f, 0.7f, 0.9f, 1.2f, 1.5f, 2.0f};
constexpr size_t kTransDurationsCount = 6;

template <typename T>
T stepList(const T* arr, size_t count, const T& current, int dir) {
  int idx = 0;
  for (size_t i = 0; i < count; ++i) {
    if (arr[i] == current) {
      idx = static_cast<int>(i);
      break;
    }
  }
  int n = static_cast<int>(count);
  int next = ((idx + dir) % n + n) % n;
  return arr[next];
}

int stepStringList(const char* const* arr, size_t count, const std::string& current, int dir) {
  int idx = 0;
  for (size_t i = 0; i < count; ++i) {
    if (current == arr[i]) {
      idx = static_cast<int>(i);
      break;
    }
  }
  int n = static_cast<int>(count);
  return ((idx + dir) % n + n) % n;
}

int stepFloatNearest(const float* arr, size_t count, float current, int dir) {
  int best = 0;
  float bestDiff = 999.0f;
  for (size_t i = 0; i < count; ++i) {
    float d = std::fabs(current - arr[i]);
    if (d < bestDiff) {
      bestDiff = d;
      best = static_cast<int>(i);
    }
  }
  int n = static_cast<int>(count);
  return ((best + dir) % n + n) % n;
}

std::string formatFloat1(float v) {
  char buf[32];
  std::snprintf(buf, sizeof(buf), "%.1fs", v);
  return buf;
}

bool containsFolder(const std::vector<std::string>& selected, const std::string& path) {
  for (const auto& s : selected) {
    if (s == path) return true;
  }
  return false;
}

}  // namespace

const std::vector<std::string>& SettingsPanelState::tabTitles() {
  static const std::vector<std::string> kTabs = {
      "Trình chiếu", "Bố cục & Hiệu ứng", "Nhạc & Lớp phủ", "Thư mục & Hệ thống"};
  return kTabs;
}

const std::vector<ModeHubCard>& SettingsPanelState::hubCards() {
  static const std::vector<ModeHubCard> kCards = {
      {"slideshow", "Slideshow gia đình", "10–30s ngẫu nhiên • Smart Auto • đủ lớp phủ",
       DisplayPreset::Slideshow},
      {"digital-frame", "Khung tranh kỹ thuật số", "60s cố định • 1 ảnh tràn màn hình • Fade êm",
       DisplayPreset::DigitalFrame},
      {"party", "Tiệc / Trưng bày", "8s cố định • Smart Auto • ẩn lớp phủ",
       DisplayPreset::Party},
      {"custom", "Tuỳ chỉnh chi tiết…", "Mở bảng 4 thẻ chỉnh từng thông số riêng lẻ",
       DisplayPreset::Custom}};
  return kCards;
}

const std::vector<TransitionType>& SettingsPanelState::gridTransitions() {
  static const std::vector<TransitionType> kGrid = {
      TransitionType::Random,
      TransitionType::RandomGentle,
      TransitionType::Fade,
      TransitionType::FadeBlack,
      TransitionType::Slide,
      TransitionType::SlideVertical,
      TransitionType::Push,
      TransitionType::CrossZoom,
      TransitionType::WipeHorizontal,
      TransitionType::WipeDiagonal,
      TransitionType::CurtainSplit,
      TransitionType::IrisCircle,
      TransitionType::Blinds,
      TransitionType::Flip3D,
      TransitionType::Cube3D,
      TransitionType::BlurDissolve,
      TransitionType::Cut};
  return kGrid;
}

void SettingsPanelState::open() {
  view_ = SettingsView::ModeHub;
  headerFocus_ = SettingsHeaderFocus::None;
  hubFocusIndex_ = 0;
  activeTab_ = 0;
  rowIndex_ = 0;
  scrollOffset_ = 0;
  focusOnTabBar_ = false;
  transitionGridOpen_ = false;
  gridFocusIndex_ = 0;
}

void SettingsPanelState::openDetailedTabs(int tabIdx,
                                          const Settings& settings,
                                          const std::vector<FolderInfo>& folders) {
  view_ = SettingsView::DetailedTabs;
  headerFocus_ = SettingsHeaderFocus::None;
  transitionGridOpen_ = false;
  focusOnTabBar_ = false;
  selectTab(tabIdx, settings, folders);
}

void SettingsPanelState::backToModeHub() {
  view_ = SettingsView::ModeHub;
  headerFocus_ = SettingsHeaderFocus::None;
  transitionGridOpen_ = false;
  focusOnTabBar_ = false;
}

SettingsAction SettingsPanelState::activateHubItem(int idx,
                                                   Settings& s,
                                                   const std::vector<FolderInfo>& folders) {
  SettingsAction act;
  if (idx < 0 || idx >= kHubItemCount) return act;
  headerFocus_ = SettingsHeaderFocus::None;
  hubFocusIndex_ = idx;

  if (idx >= 0 && idx <= 2) {
    std::string prevLayout = s.layoutMode;
    DisplayPreset target = (idx == 0) ? DisplayPreset::Slideshow
                                      : (idx == 1) ? DisplayPreset::DigitalFrame
                                                   : DisplayPreset::Party;
    applyDisplayPreset(s, target);
    act.settingsChanged = true;
    if (s.layoutMode != prevLayout) {
      act.requiresSlidesReload = true;
    }
    return act;
  }
  if (idx == 3) {
    openDetailedTabs(0, s, folders);
    return act;
  }
  if (idx == 4) {
    // Open folders tab directly focused on folder_all
    openDetailedTabs(3, s, folders);
    auto rows = buildRows(s, folders);
    for (size_t i = 0; i < rows.size(); ++i) {
      if (rows[i].id == "folder_all") {
        rowIndex_ = static_cast<int>(i);
        ensureRowVisible(static_cast<int>(rows.size()));
        break;
      }
    }
    return act;
  }
  if (idx == 5) {
    s.music.enabled = !s.music.enabled;
    act.settingsChanged = true;
    return act;
  }
  if (idx == 6) {
    int v = s.music.volume;
    s.music.volume = (v < 20) ? 20 : (v < 40) ? 40 : (v < 60) ? 60 : (v < 80) ? 80 : (v < 100) ? 100 : 0;
    act.settingsChanged = true;
    return act;
  }
  return act;
}

void SettingsPanelState::ensureRowVisible(int totalRows) {
  if (totalRows <= kVisibleRows) {
    scrollOffset_ = 0;
    return;
  }
  if (rowIndex_ < scrollOffset_) {
    scrollOffset_ = rowIndex_;
  } else if (rowIndex_ >= scrollOffset_ + kVisibleRows) {
    scrollOffset_ = rowIndex_ - kVisibleRows + 1;
  }
  int maxScroll = totalRows - kVisibleRows;
  scrollOffset_ = std::max(0, std::min(maxScroll, scrollOffset_));
}

void SettingsPanelState::clamp(const Settings& settings,
                               const std::vector<FolderInfo>& folders) {
  activeTab_ = std::max(0, std::min(kTabCount - 1, activeTab_));
  int total = static_cast<int>(buildRows(settings, folders).size());
  if (total <= 0) {
    rowIndex_ = 0;
    scrollOffset_ = 0;
    return;
  }
  rowIndex_ = std::max(0, std::min(total - 1, rowIndex_));
  ensureRowVisible(total);
}

std::vector<SettingsRow> SettingsPanelState::buildRows(
    const Settings& s, const std::vector<FolderInfo>& folders) const {
  std::vector<SettingsRow> rows;
  if (activeTab_ == 0) {
    rows.push_back({"display_preset", "Chế độ trình chiếu",
                    displayPresetToLabel(detectDisplayPreset(s)),
                    SettingsRowKind::Stepper, false});
    rows.push_back({"duration_mode", "Chế độ thời gian mỗi khung",
                    slideDurationModeToLabel(s.slideDurationMode), SettingsRowKind::Stepper, false});
    if (s.slideDurationMode == SlideDurationMode::Random) {
      rows.push_back({"duration_preset", "Gợi ý nhanh (ngẫu nhiên)",
                      std::to_string(s.slideDurationMinSec) + "–" +
                          std::to_string(s.slideDurationMaxSec) + "s",
                      SettingsRowKind::Stepper, false});
      rows.push_back({"duration_min", "Thời gian tối thiểu",
                      std::to_string(s.slideDurationMinSec) + " giây",
                      SettingsRowKind::Stepper, false});
      rows.push_back({"duration_max", "Thời gian tối đa",
                      std::to_string(s.slideDurationMaxSec) + " giây",
                      SettingsRowKind::Stepper, false});
    } else {
      rows.push_back({"duration_fixed", "Thời gian mỗi khung",
                      std::to_string(s.slideDurationSec) + " giây",
                      SettingsRowKind::Stepper, false});
    }
    rows.push_back({"sort_order", "Thứ tự phát ảnh", sortOrderToLabel(s.sortOrder),
                    SettingsRowKind::Stepper, false});
    rows.push_back({"live_photo", "Ảnh động Apple Live Photo (.MOV)",
                    s.livePhotoEnabled ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.livePhotoEnabled});
  } else if (activeTab_ == 1) {
    rows.push_back({"layout_mode", "Bố cục ghép ảnh", layoutModeToLabel(s.layoutMode),
                    SettingsRowKind::Stepper, false});
    rows.push_back({"smart_auto_balance", "Cân bằng Smart Auto",
                    smartAutoBalanceToLabel(s.smartAutoBalance), SettingsRowKind::Stepper, false});
    rows.push_back({"frame_update_mode", "Kiểu đổi ảnh khung ghép",
                    frameUpdateModeToLabel(s.frameUpdateMode), SettingsRowKind::Stepper, false});
    rows.push_back({"fit_mode", "Tỷ lệ hiển thị ảnh", fitModeToLabel(s.fitMode),
                    SettingsRowKind::Stepper, false});
    rows.push_back({"gap_size", "Khoảng cách viền ngăn cách", gapSizeToLabel(s.gapSize),
                    SettingsRowKind::Stepper, false});
    rows.push_back({"transition_type", "Kiểu chuyển cảnh (17 chế độ)",
                    transitionTypeToLabel(s.transitionType), SettingsRowKind::TransitionPicker,
                    false});
    rows.push_back({"transition_duration_mode", "Chế độ tốc độ chuyển cảnh",
                    transitionDurationModeToLabel(s.transitionDurationMode),
                    SettingsRowKind::Stepper, false});
    if (s.transitionDurationMode == TransitionDurationMode::Fixed) {
      rows.push_back({"transition_duration", "Thời lượng chuyển cảnh",
                      formatFloat1(s.transitionDurationSec), SettingsRowKind::Stepper, false});
    }
    rows.push_back({"ken_burns", "Chuyển động Ken Burns",
                    kenBurnsModeToLabel(s.kenBurnsMode), SettingsRowKind::Stepper, false});
    rows.push_back({"perf_mode", "Chế độ hiệu năng TV", performanceModeToLabel(s.performanceMode),
                    SettingsRowKind::Stepper, false});
    if (s.performanceMode == PerformanceMode::UltraSmooth) {
      rows.push_back({"perf_notice",
                      "Lưu ý: Siêu mượt khoá chuyển cảnh về Fade nhẹ & tắt Ken Burns. Đổi sang Cân bằng để mở đủ hiệu ứng.",
                      "", SettingsRowKind::Info, false});
    }
  } else if (activeTab_ == 2) {
    rows.push_back({"music_enabled", "Nhạc nền tự động (.MP3)",
                    s.music.enabled ? "Bật" : "Tắt", SettingsRowKind::Toggle, s.music.enabled});
    rows.push_back({"music_volume", "Âm lượng nhạc nền",
                    std::to_string(s.music.volume) + "%", SettingsRowKind::Stepper, false});
    rows.push_back({"music_order", "Thứ tự phát nhạc", musicOrderToLabel(s.music.order),
                    SettingsRowKind::Stepper, false});
    rows.push_back({"music_prev", "Điều khiển nhạc", "Bài trước", SettingsRowKind::Action, false});
    rows.push_back({"music_next", "Điều khiển nhạc", "Bài tiếp", SettingsRowKind::Action, false});
    rows.push_back({"show_progress", "Hiện thanh tiến trình thời gian",
                    s.showProgressBar ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.showProgressBar});
    rows.push_back({"ov_clock", "Hiện đồng hồ hiện tại",
                    s.overlay.showClock ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.overlay.showClock});
    rows.push_back({"ov_date", "Hiện ngày giờ chụp ảnh",
                    s.overlay.showDate ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.overlay.showDate});
    rows.push_back({"ov_location", "Hiện địa điểm chụp (GPS)",
                    s.overlay.showLocation ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.overlay.showLocation});
    rows.push_back({"ov_album", "Hiện tên album / thư mục",
                    s.overlay.showAlbum ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.overlay.showAlbum});
  } else {
    rows.push_back({"include_sub", "Quét cả thư mục con",
                    s.includeSubfolders ? "Bật" : "Tắt", SettingsRowKind::Toggle,
                    s.includeSubfolders});
    rows.push_back({"max_res", "Độ phân giải ảnh tối đa",
                    s.maxResolution == 3840 ? "4K (3840px)" : "1080p (1920px)",
                    SettingsRowKind::Stepper, false});
    rows.push_back({"open_qr", "Cấu hình nhanh trên điện thoại", "Mở mã QR",
                    SettingsRowKind::Action, false});
    rows.push_back({"open_server", "Máy chủ Raspberry Pi", "Đổi Server",
                    SettingsRowKind::Action, false});
    rows.push_back({"reset_defaults", "Khôi phục cài đặt gốc", "Khôi phục mặc định",
                    SettingsRowKind::Action, false});
    rows.push_back({"folder_all", "Tất cả thư mục ảnh",
                    s.folders.empty() ? "Đang chọn" : "Chọn lại", SettingsRowKind::Folder,
                    s.folders.empty()});
    if (folders.empty()) {
      rows.push_back({"folder_empty", "Chưa có thư mục con (đang chiếu gốc USB)", "",
                      SettingsRowKind::Info, false});
    } else {
      for (const auto& f : folders) {
        bool sel = containsFolder(s.folders, f.path);
        rows.push_back({"folder:" + f.path, f.path,
                        std::to_string(f.totalPhotoCount) + " ảnh",
                        SettingsRowKind::Folder, sel});
      }
    }
  }
  return rows;
}

void SettingsPanelState::selectTab(int tabIdx,
                                   const Settings& settings,
                                   const std::vector<FolderInfo>& folders) {
  activeTab_ = ((tabIdx % kTabCount) + kTabCount) % kTabCount;
  headerFocus_ = SettingsHeaderFocus::None;
  rowIndex_ = 0;
  scrollOffset_ = 0;
  transitionGridOpen_ = false;
  clamp(settings, folders);
}

void SettingsPanelState::scrollBy(int delta,
                                  const Settings& settings,
                                  const std::vector<FolderInfo>& folders) {
  int total = static_cast<int>(buildRows(settings, folders).size());
  if (total <= kVisibleRows) {
    scrollOffset_ = 0;
    return;
  }
  scrollOffset_ = std::max(0, std::min(total - kVisibleRows, scrollOffset_ + delta));
  if (rowIndex_ < scrollOffset_) rowIndex_ = scrollOffset_;
  if (rowIndex_ >= scrollOffset_ + kVisibleRows) rowIndex_ = scrollOffset_ + kVisibleRows - 1;
}

void SettingsPanelState::openTransitionGrid(TransitionType current) {
  transitionGridOpen_ = true;
  gridFocusIndex_ = 0;
  const auto& grid = gridTransitions();
  for (size_t i = 0; i < grid.size(); ++i) {
    if (grid[i] == current) {
      gridFocusIndex_ = static_cast<int>(i);
      break;
    }
  }
}

SettingsAction SettingsPanelState::selectTransitionGrid(int cellIdx, Settings& settings) {
  SettingsAction act;
  const auto& grid = gridTransitions();
  if (cellIdx < 0 || static_cast<size_t>(cellIdx) >= grid.size()) return act;
  settings.transitionType = grid[static_cast<size_t>(cellIdx)];
  transitionGridOpen_ = false;
  act.settingsChanged = true;
  return act;
}

SettingsAction SettingsPanelState::adjustRow(int rowIdx,
                                             int dir,
                                             Settings& s,
                                             const std::vector<FolderInfo>& folders) {
  SettingsAction act;
  headerFocus_ = SettingsHeaderFocus::None;
  auto rows = buildRows(s, folders);
  if (rowIdx < 0 || static_cast<size_t>(rowIdx) >= rows.size()) return act;
  const std::string& id = rows[static_cast<size_t>(rowIdx)].id;
  int step = dir >= 0 ? 1 : -1;

  if (id == "display_preset") {
    std::string prevLayout = s.layoutMode;
    DisplayPreset nextPreset = cycleNextDisplayPreset(detectDisplayPreset(s), step);
    applyDisplayPreset(s, nextPreset);
    act.settingsChanged = true;
    if (s.layoutMode != prevLayout) {
      act.requiresSlidesReload = true;
    }
  } else if (id == "duration_mode") {
    s.slideDurationMode = (s.slideDurationMode == SlideDurationMode::Fixed)
                              ? SlideDurationMode::Random
                              : SlideDurationMode::Fixed;
    act.settingsChanged = true;
  } else if (id == "duration_preset") {
    int found = 1;
    for (size_t i = 0; i < kPresetsCount; ++i) {
      if (kPresets[i].first == s.slideDurationMinSec &&
          kPresets[i].second == s.slideDurationMaxSec) {
        found = static_cast<int>(i);
        break;
      }
    }
    int n = static_cast<int>(kPresetsCount);
    int next = ((found + step) % n + n) % n;
    s.slideDurationMinSec = kPresets[next].first;
    s.slideDurationMaxSec = kPresets[next].second;
    act.settingsChanged = true;
  } else if (id == "duration_min") {
    s.slideDurationMinSec = stepList(kRangeSteps, kRangeStepsCount, s.slideDurationMinSec, step);
    if (s.slideDurationMinSec > s.slideDurationMaxSec) {
      s.slideDurationMaxSec = s.slideDurationMinSec;
    }
    act.settingsChanged = true;
  } else if (id == "duration_max") {
    s.slideDurationMaxSec = stepList(kRangeSteps, kRangeStepsCount, s.slideDurationMaxSec, step);
    if (s.slideDurationMaxSec < s.slideDurationMinSec) {
      s.slideDurationMinSec = s.slideDurationMaxSec;
    }
    act.settingsChanged = true;
  } else if (id == "duration_fixed") {
    s.slideDurationSec = stepList(kFixedDurations, kFixedDurationsCount, s.slideDurationSec, step);
    act.settingsChanged = true;
  } else if (id == "sort_order") {
    s.sortOrder = kSortOrders[stepStringList(kSortOrders, kSortOrdersCount, s.sortOrder, step)];
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
  } else if (id == "live_photo") {
    s.livePhotoEnabled = !s.livePhotoEnabled;
    act.settingsChanged = true;
  } else if (id == "layout_mode") {
    s.layoutMode = kLayouts[stepStringList(kLayouts, kLayoutsCount, s.layoutMode, step)];
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
  } else if (id == "smart_auto_balance") {
    static const SmartAutoBalance kBalances[] = {
        SmartAutoBalance::Balanced, SmartAutoBalance::CollageFirst, SmartAutoBalance::SingleFirst};
    s.smartAutoBalance = stepList(kBalances, 3, s.smartAutoBalance, step);
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
  } else if (id == "frame_update_mode") {
    static const FrameUpdateMode kModes[] = {
        FrameUpdateMode::WholeFrame, FrameUpdateMode::SingleCell, FrameUpdateMode::Random};
    s.frameUpdateMode = stepList(kModes, 3, s.frameUpdateMode, step);
    act.settingsChanged = true;
  } else if (id == "fit_mode") {
    s.fitMode = stepList(kFits, kFitsCount, s.fitMode, step);
    act.settingsChanged = true;
  } else if (id == "gap_size") {
    s.gapSize = stepList(kGaps, kGapsCount, s.gapSize, step);
    act.settingsChanged = true;
  } else if (id == "transition_type") {
    const auto& grid = gridTransitions();
    int curIdx = 0;
    for (size_t i = 0; i < grid.size(); ++i) {
      if (grid[i] == s.transitionType) curIdx = static_cast<int>(i);
    }
    int n = static_cast<int>(grid.size());
    s.transitionType = grid[static_cast<size_t>(((curIdx + step) % n + n) % n)];
    act.settingsChanged = true;
  } else if (id == "transition_duration_mode") {
    s.transitionDurationMode = (s.transitionDurationMode == TransitionDurationMode::Fixed)
                                   ? TransitionDurationMode::Random
                                   : TransitionDurationMode::Fixed;
    act.settingsChanged = true;
  } else if (id == "transition_duration") {
    s.transitionDurationSec =
        kTransDurations[stepFloatNearest(kTransDurations, kTransDurationsCount,
                                         s.transitionDurationSec, step)];
    act.settingsChanged = true;
  } else if (id == "ken_burns") {
    static const KenBurnsMode kKbModes[] = {
        KenBurnsMode::Off, KenBurnsMode::Random, KenBurnsMode::ZoomIn,
        KenBurnsMode::ZoomOut, KenBurnsMode::PanHorizontal, KenBurnsMode::PanVertical};
    s.kenBurnsMode = stepList(kKbModes, 6, s.kenBurnsMode, step);
    s.kenBurns = (s.kenBurnsMode != KenBurnsMode::Off);
    act.settingsChanged = true;
  } else if (id == "perf_mode") {
    s.performanceMode = (s.performanceMode == PerformanceMode::Balanced)
                            ? PerformanceMode::UltraSmooth
                            : PerformanceMode::Balanced;
    act.settingsChanged = true;
  } else if (id == "music_enabled") {
    s.music.enabled = !s.music.enabled;
    act.settingsChanged = true;
  } else if (id == "music_volume") {
    int rounded = ((s.music.volume + 2) / 5) * 5;
    s.music.volume = std::max(0, std::min(100, rounded + step * 5));
    act.settingsChanged = true;
  } else if (id == "music_order") {
    s.music.order = (s.music.order == MusicOrder::Random) ? MusicOrder::NameAsc
                                                          : MusicOrder::Random;
    act.settingsChanged = true;
  } else if (id == "show_progress") {
    s.showProgressBar = !s.showProgressBar;
    act.settingsChanged = true;
  } else if (id == "ov_clock") {
    s.overlay.showClock = !s.overlay.showClock;
    act.settingsChanged = true;
  } else if (id == "ov_date") {
    s.overlay.showDate = !s.overlay.showDate;
    act.settingsChanged = true;
  } else if (id == "ov_location") {
    s.overlay.showLocation = !s.overlay.showLocation;
    act.settingsChanged = true;
  } else if (id == "ov_album") {
    s.overlay.showAlbum = !s.overlay.showAlbum;
    act.settingsChanged = true;
  } else if (id == "include_sub") {
    s.includeSubfolders = !s.includeSubfolders;
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
  } else if (id == "max_res") {
    s.maxResolution = (s.maxResolution == 3840) ? 1920 : 3840;
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
  }
  clamp(s, folders);
  return act;
}

SettingsAction SettingsPanelState::activateRow(int rowIdx,
                                               Settings& s,
                                               const std::vector<FolderInfo>& folders) {
  SettingsAction act;
  headerFocus_ = SettingsHeaderFocus::None;
  auto rows = buildRows(s, folders);
  if (rowIdx < 0 || static_cast<size_t>(rowIdx) >= rows.size()) return act;
  rowIndex_ = rowIdx;
  const std::string& id = rows[static_cast<size_t>(rowIdx)].id;

  if (id == "transition_type") {
    openTransitionGrid(s.transitionType);
    return act;
  }
  if (id == "music_prev") {
    act.musicCommand = "prev";
    return act;
  }
  if (id == "music_next") {
    act.musicCommand = "next";
    return act;
  }
  if (id == "open_qr") {
    act.openQr = true;
    return act;
  }
  if (id == "open_server") {
    act.openServerSetup = true;
    return act;
  }
  if (id == "reset_defaults") {
    act.requestResetDefaults = true;
    return act;
  }
  if (id == "folder_all") {
    s.folders.clear();
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
    clamp(s, folders);
    return act;
  }
  if (id.rfind("folder:", 0) == 0) {
    s.folders = toggleFolderSelection(s.folders, id.substr(7));
    act.settingsChanged = true;
    act.requiresSlidesReload = true;
    clamp(s, folders);
    return act;
  }
  return adjustRow(rowIdx, 1, s, folders);
}

SettingsAction SettingsPanelState::handleKey(NavKey key,
                                             Settings& s,
                                             const std::vector<FolderInfo>& folders) {
  SettingsAction act;
  if (view_ == SettingsView::ModeHub) {
    if (headerFocus_ == SettingsHeaderFocus::Close) {
      switch (key) {
        case NavKey::Down:
          headerFocus_ = SettingsHeaderFocus::None;
          break;
        case NavKey::Ok:
        case NavKey::Back:
          act.closePanel = true;
          break;
        default:
          break;
      }
      return act;
    }
    switch (key) {
      case NavKey::Left:
        if (hubFocusIndex_ == 0) hubFocusIndex_ = 1;
        else if (hubFocusIndex_ == 1) hubFocusIndex_ = 0;
        else if (hubFocusIndex_ == 2) hubFocusIndex_ = 3;
        else if (hubFocusIndex_ == 3) hubFocusIndex_ = 2;
        else if (hubFocusIndex_ >= 4) hubFocusIndex_ = 4 + ((hubFocusIndex_ - 4 + 2) % 3);
        break;
      case NavKey::Right:
        if (hubFocusIndex_ == 0) hubFocusIndex_ = 1;
        else if (hubFocusIndex_ == 1) hubFocusIndex_ = 0;
        else if (hubFocusIndex_ == 2) hubFocusIndex_ = 3;
        else if (hubFocusIndex_ == 3) hubFocusIndex_ = 2;
        else if (hubFocusIndex_ >= 4) hubFocusIndex_ = 4 + ((hubFocusIndex_ - 4 + 1) % 3);
        break;
      case NavKey::Up:
        if (hubFocusIndex_ == 0 || hubFocusIndex_ == 1) headerFocus_ = SettingsHeaderFocus::Close;
        else if (hubFocusIndex_ == 2) hubFocusIndex_ = 0;
        else if (hubFocusIndex_ == 3) hubFocusIndex_ = 1;
        else if (hubFocusIndex_ == 4 || hubFocusIndex_ == 5) hubFocusIndex_ = 2;
        else if (hubFocusIndex_ == 6) hubFocusIndex_ = 3;
        break;
      case NavKey::Down:
        if (hubFocusIndex_ == 0) hubFocusIndex_ = 2;
        else if (hubFocusIndex_ == 1) hubFocusIndex_ = 3;
        else if (hubFocusIndex_ == 2) hubFocusIndex_ = 4;
        else if (hubFocusIndex_ == 3) hubFocusIndex_ = 6;
        break;
      case NavKey::Ok:
        return activateHubItem(hubFocusIndex_, s, folders);
      case NavKey::Back:
        act.closePanel = true;
        break;
    }
    return act;
  }

  if (transitionGridOpen_) {
    const int n = static_cast<int>(gridTransitions().size());
    switch (key) {
      case NavKey::Left: gridFocusIndex_ = (gridFocusIndex_ + n - 1) % n; break;
      case NavKey::Right: gridFocusIndex_ = (gridFocusIndex_ + 1) % n; break;
      case NavKey::Up:
        gridFocusIndex_ = (gridFocusIndex_ >= 4) ? (gridFocusIndex_ - 4) : (n - 1);
        break;
      case NavKey::Down:
        gridFocusIndex_ = (gridFocusIndex_ + 4 < n) ? (gridFocusIndex_ + 4) : (gridFocusIndex_ % 4);
        break;
      case NavKey::Ok: return selectTransitionGrid(gridFocusIndex_, s);
      case NavKey::Back: transitionGridOpen_ = false; break;
    }
    return act;
  }

  if (key == NavKey::Back) {
    backToModeHub();
    return act;
  }

  if (headerFocus_ != SettingsHeaderFocus::None) {
    switch (key) {
      case NavKey::Left:
        headerFocus_ = SettingsHeaderFocus::BackToHub;
        break;
      case NavKey::Right:
        headerFocus_ = SettingsHeaderFocus::Close;
        break;
      case NavKey::Down:
        headerFocus_ = SettingsHeaderFocus::None;
        focusOnTabBar_ = true;
        break;
      case NavKey::Ok:
        if (headerFocus_ == SettingsHeaderFocus::Close) {
          act.closePanel = true;
        } else {
          backToModeHub();
        }
        break;
      default:
        break;
    }
    return act;
  }

  int total = static_cast<int>(buildRows(s, folders).size());
  if (focusOnTabBar_) {
    switch (key) {
      case NavKey::Left: selectTab(activeTab_ - 1, s, folders); break;
      case NavKey::Right: selectTab(activeTab_ + 1, s, folders); break;
      case NavKey::Up:
        focusOnTabBar_ = false;
        headerFocus_ = SettingsHeaderFocus::Close;
        break;
      case NavKey::Down:
      case NavKey::Ok:
        focusOnTabBar_ = false;
        rowIndex_ = std::min(rowIndex_, std::max(0, total - 1));
        ensureRowVisible(total);
        break;
      default: break;
    }
    return act;
  }

  switch (key) {
    case NavKey::Up:
      if (rowIndex_ <= 0) {
        focusOnTabBar_ = true;
      } else {
        rowIndex_ -= 1;
        ensureRowVisible(total);
      }
      break;
    case NavKey::Down:
      if (rowIndex_ + 1 < total) {
        rowIndex_ += 1;
        ensureRowVisible(total);
      }
      break;
    case NavKey::Left:
      return adjustRow(rowIndex_, -1, s, folders);
    case NavKey::Right:
      return adjustRow(rowIndex_, 1, s, folders);
    case NavKey::Ok:
      return activateRow(rowIndex_, s, folders);
    case NavKey::Back:
      act.closePanel = true;
      break;
  }
  return act;
}

}  // namespace lgs
