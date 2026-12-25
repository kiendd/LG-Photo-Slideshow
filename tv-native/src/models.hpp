#pragma once

#include <deque>
#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace lgs {

enum class SlideDurationMode { Fixed, Random };
enum class FitMode { FitBlur, FitBlack, Fill };
enum class GapSize { None, Thin, Medium };
enum class TransitionType { Fade, Slide, Push, CrossZoom, Cut, Random };
enum class PerformanceMode { Balanced, UltraSmooth };

struct OverlaySettings {
  bool showClock = true;
  bool showDate = true;
  bool showAlbum = true;
  bool showLocation = true;
};

struct Settings {
  int slideDurationSec = 10;
  SlideDurationMode slideDurationMode = SlideDurationMode::Random;
  int slideDurationMinSec = 10;
  int slideDurationMaxSec = 30;
  std::string sortOrder = "random";
  std::string layoutMode = "smart-auto";
  FitMode fitMode = FitMode::FitBlur;
  GapSize gapSize = GapSize::Thin;
  TransitionType transitionType = TransitionType::Random;
  float transitionDurationSec = 0.9f;
  bool kenBurns = true;
  PerformanceMode performanceMode = PerformanceMode::Balanced;
  int maxResolution = 1920;
  OverlaySettings overlay;
};

struct PhotoItem {
  std::string id;
  std::string filename;
  std::string album;
  int width = 0;
  int height = 0;
  std::string takenAt;
  std::string location;
};

struct SourceStatus {
  std::string state = "initializing";
  int photoCount = 0;
  std::string message;
};

struct PlannedFrame {
  std::string layout = "single";
  std::vector<PhotoItem> photos;
  int cellMaxResolution = 1920;
};

struct SlidesResponse {
  std::vector<PlannedFrame> frames;
  int totalPhotos = 0;
  std::string revision;
  SourceStatus status;
};

struct Rect {
  float x = 0.0f;
  float y = 0.0f;
  float w = 0.0f;
  float h = 0.0f;
};

Settings parseSettingsJson(const std::string& jsonText);
SlidesResponse parseSlidesJson(const std::string& jsonText);
SourceStatus parseStatusJson(const std::string& jsonText);
std::string serializeSettingsPatch(const Settings& s);

int resolveSlideDurationSec(const Settings& s, const std::function<double()>& rng = nullptr);
int gapSizeToPx(GapSize gap);
std::string layoutModeToLabel(const std::string& mode);
std::string transitionTypeToLabel(TransitionType type);
std::string cycleNextLayout(const std::string& current);
TransitionType cycleNextTransition(TransitionType current);
std::string layoutModeToWire(const std::string& mode);
std::string transitionTypeToWire(TransitionType type);

std::vector<Rect> computeCellRects(const std::string& layout, float screenW, float screenH, float gapPx);

class FrameHistory {
 public:
  explicit FrameHistory(size_t maxItems = 200);
  void push(const PlannedFrame& frame);
  std::optional<PlannedFrame> back();
  std::optional<PlannedFrame> forward();
  void clear();

 private:
  size_t maxItems_;
  std::deque<PlannedFrame> items_;
  int index_ = -1;
};

struct OverlayData {
  bool visible = false;
  std::string clockText;
  std::string metaText;
};

struct PixelShiftPosition {
  bool cornerRight = false;
  int offsetX = 0;
  int offsetY = 0;
};

std::vector<uint32_t> decodeUtf8(const std::string& utf8);
OverlayData formatOverlayData(const PlannedFrame* frame,
                              const OverlaySettings& settings,
                              int hour,
                              int minute,
                              int remainingSec,
                              bool paused,
                              bool ultraSmooth);
PixelShiftPosition getPixelShiftPosition(int step);

class KeypadState {
 public:
  void setValue(const std::string& v);
  void append(char ch);
  void backspace();
  void clear();
  const std::string& value() const { return value_; }

 private:
  std::string value_;
};

}  // namespace lgs
