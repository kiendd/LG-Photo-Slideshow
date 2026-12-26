#pragma once

#include <cstdint>
#include <deque>
#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace lgs {

enum class SlideDurationMode { Fixed, Random };
enum class FitMode { FitBlur, FitBlack, Fill };
enum class DisplayPreset { Slideshow, DigitalFrame, Party, Custom };
enum class GapSize { None, Thin, Medium };
enum class TransitionType {
  Fade,
  FadeBlack,
  Slide,
  SlideVertical,
  Push,
  CrossZoom,
  WipeHorizontal,
  WipeDiagonal,
  CurtainSplit,
  IrisCircle,
  Blinds,
  Flip3D,
  Cube3D,
  BlurDissolve,
  Cut,
  Random,
  RandomGentle
};
enum class KenBurnsMode { Off, Random, ZoomIn, ZoomOut, PanHorizontal, PanVertical };
enum class TransitionDurationMode { Fixed, Random };
enum class FrameUpdateMode { WholeFrame, SingleCell, Random };
enum class SmartAutoBalance { Balanced, CollageFirst, SingleFirst };
enum class PerformanceMode { Balanced, UltraSmooth };
enum class MusicOrder { Random, NameAsc };

struct MusicSettings {
  bool enabled = true;
  int volume = 40;
  MusicOrder order = MusicOrder::Random;
};

struct MusicTrack {
  std::string id;
  std::string filename;
  std::string title;
};

struct LslpPacket {
  float fps = 10.0f;
  std::vector<std::vector<uint8_t>> frames;
};

struct OverlaySettings {
  bool showClock = true;
  bool showDate = true;
  bool showAlbum = true;
  bool showLocation = true;
};

struct Settings {
  std::vector<std::string> folders;
  bool includeSubfolders = true;
  int slideDurationSec = 10;
  SlideDurationMode slideDurationMode = SlideDurationMode::Random;
  int slideDurationMinSec = 10;
  int slideDurationMaxSec = 30;
  std::string sortOrder = "random";
  std::string layoutMode = "smart-auto";
  SmartAutoBalance smartAutoBalance = SmartAutoBalance::Balanced;
  FitMode fitMode = FitMode::Fill;
  GapSize gapSize = GapSize::Thin;
  TransitionType transitionType = TransitionType::Random;
  TransitionDurationMode transitionDurationMode = TransitionDurationMode::Fixed;
  float transitionDurationSec = 0.9f;
  bool kenBurns = true;
  KenBurnsMode kenBurnsMode = KenBurnsMode::Random;
  FrameUpdateMode frameUpdateMode = FrameUpdateMode::WholeFrame;
  PerformanceMode performanceMode = PerformanceMode::Balanced;
  bool livePhotoEnabled = true;
  bool showProgressBar = true;
  MusicSettings music;
  int maxResolution = 1920;
  OverlaySettings overlay;
};

struct FocalPoint {
  float x = 0.5f;
  float y = 0.5f;
  float topY = 0.5f;
  float bottomY = 0.5f;
  bool hasFaces = false;
  bool valid = false;
};

struct PhotoItem {
  std::string id;
  std::string filename;
  std::string album;
  int width = 0;
  int height = 0;
  std::string takenAt;
  std::string location;
  bool hasLivePhoto = false;
  float liveDurationSec = 0.0f;
  FocalPoint focal;
};

struct SourceStatus {
  std::string state = "initializing";
  int photoCount = 0;
  std::string message;
};

struct FolderInfo {
  std::string path;
  std::string name;
  int photoCount = 0;
  int totalPhotoCount = 0;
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

enum class SyncDecision { UseRemote, PushLocal, KeepLocal };

struct SettingsSyncEnvelope {
  Settings settings;
  std::string deviceId;
  std::string deviceName;
  int64_t updatedAt = 0;
};

Settings parseSettingsJson(const std::string& jsonText, const Settings& fallback = Settings{});
SettingsSyncEnvelope parseSettingsEnvelope(const std::string& jsonText,
                                           const Settings& fallback = Settings{});
SyncDecision reconcileDeviceSettings(bool hasLocal,
                                     int64_t localUpdatedAt,
                                     int64_t remoteUpdatedAt);
bool isEventForDevice(const std::string& eventDeviceId, const std::string& myDeviceId);
std::string urlEncode(const std::string& value);
bool shouldAcceptRemoteSettings(int inFlightWrites);
SlidesResponse parseSlidesJson(const std::string& jsonText);
SourceStatus parseStatusJson(const std::string& jsonText);
std::vector<FolderInfo> parseFoldersJson(const std::string& jsonText);
std::vector<MusicTrack> parseMusicListJson(const std::string& jsonText);
bool parseLslpPacket(const uint8_t* data, size_t len, LslpPacket& out);
std::string serializeSettingsPatch(const Settings& s,
                                   int64_t updatedAt = 0,
                                   const std::string& deviceId = "",
                                   const std::string& deviceName = "");

const std::vector<TransitionType>& animatedTransitions();
const std::vector<TransitionType>& gentleTransitions();
TransitionType resolveTransitionType(TransitionType type,
                                     TransitionType prev,
                                     bool hasPrev,
                                     const std::function<double()>& rng = nullptr);
float resolveTransitionDurationSec(const Settings& s,
                                   const std::function<double()>& rng = nullptr);
int resolveKenBurnsVariant(KenBurnsMode mode,
                           int prevVariant,
                           const std::function<double()>& rng = nullptr);
int resolveSlideDurationSec(const Settings& s, const std::function<double()>& rng = nullptr);
int gapSizeToPx(GapSize gap);
std::string layoutModeToLabel(const std::string& mode);
std::string transitionTypeToLabel(TransitionType type);
std::string kenBurnsModeToLabel(KenBurnsMode mode);
std::string kenBurnsModeToWire(KenBurnsMode mode);
std::string transitionDurationModeToLabel(TransitionDurationMode mode);
std::string frameUpdateModeToLabel(FrameUpdateMode mode);
std::string frameUpdateModeToWire(FrameUpdateMode mode);
std::string smartAutoBalanceToLabel(SmartAutoBalance balance);
std::string smartAutoBalanceToWire(SmartAutoBalance balance);
std::string sortOrderToLabel(const std::string& order);
std::string fitModeToLabel(FitMode mode);
std::string displayPresetToLabel(DisplayPreset preset);
DisplayPreset detectDisplayPreset(const Settings& s);
void applyDisplayPreset(Settings& s, DisplayPreset preset);
DisplayPreset cycleNextDisplayPreset(DisplayPreset current, int dir = 1);
std::string gapSizeToLabel(GapSize gap);
std::string performanceModeToLabel(PerformanceMode mode);
std::string musicOrderToLabel(MusicOrder order);
std::string slideDurationModeToLabel(SlideDurationMode mode);
std::string fitModeToWire(FitMode mode);
std::string gapSizeToWire(GapSize gap);
std::string performanceModeToWire(PerformanceMode mode);
std::vector<std::string> toggleFolderSelection(const std::vector<std::string>& selected,
                                                 const std::string& folderPath);
std::string cycleNextLayout(const std::string& current);
TransitionType cycleNextTransition(TransitionType current);
std::string layoutModeToWire(const std::string& mode);
std::string transitionTypeToWire(TransitionType type);

class MusicQueue {
 public:
  void setOrder(MusicOrder order);
  void setTracks(const std::vector<MusicTrack>& tracks);
  std::optional<MusicTrack> current() const;
  std::optional<MusicTrack> next();
  std::optional<MusicTrack> prev();
  void markCurrentFailed();
  void resetErrorStreak();
  bool allFailed() const;
  bool empty() const { return queue_.empty(); }
  size_t size() const { return queue_.size(); }

 private:
  void rebuildLocked(const std::string& keepTrackId);
  MusicOrder order_ = MusicOrder::Random;
  std::vector<MusicTrack> source_;
  std::vector<MusicTrack> queue_;
  int index_ = -1;
  size_t errorStreak_ = 0;
};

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

struct SwapStepResult {
  bool isSwap = false;
  int cellIndex = -1;
  PlannedFrame nextFrame;
};

class CollageSwapPlanner {
 public:
  void reset();
  SwapStepResult peekNextStep(const PlannedFrame& currentFrame,
                              const std::vector<PhotoItem>& pool,
                              FrameUpdateMode frameUpdateMode,
                              const std::string& layoutMode,
                              const std::function<double()>& rng = nullptr);
  SwapStepResult planNextStep(const PlannedFrame& currentFrame,
                              const std::vector<PhotoItem>& pool,
                              FrameUpdateMode frameUpdateMode,
                              const std::string& layoutMode,
                              const std::function<double()>& rng = nullptr);

 private:
  struct ComputedStep {
    SwapStepResult result;
    int nextLastSwappedCell = -1;
    size_t nextConsecutiveSwaps = 0;
    size_t nextPoolCursor = 0;
  };
  ComputedStep computeStep(const PlannedFrame& currentFrame,
                           const std::vector<PhotoItem>& pool,
                           FrameUpdateMode frameUpdateMode,
                           const std::string& layoutMode,
                           const std::function<double()>& rng) const;
  static std::string buildSig(const PlannedFrame& currentFrame,
                              FrameUpdateMode frameUpdateMode,
                              const std::string& layoutMode);

  int lastSwappedCell_ = -1;
  size_t consecutiveSwaps_ = 0;
  size_t poolCursor_ = 0;
  bool hasPeeked_ = false;
  std::string peekedSig_;
  ComputedStep peekedStep_;
};

struct PlaybackTimerStep {
  float elapsedSec = 0.0f;
  bool shouldAutoAdvance = false;
};

PlaybackTimerStep stepAutoSlideTimer(float elapsedSec,
                                     float durationSec,
                                     float dt,
                                     bool paused,
                                     bool hasCurrentFrame,
                                     bool sourceDisconnected,
                                     bool hasPendingLoad);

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

bool isBackKeyCode(int sym, int scancode);
bool isExitKeyCode(int sym, int scancode);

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
