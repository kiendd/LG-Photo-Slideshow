#include "models.hpp"

#include <algorithm>
#include <cmath>
#include <random>

#include "json.hpp"

namespace lgs {
namespace {

using json = nlohmann::json;

int clampInt(int v, int lo, int hi) {
  return std::max(lo, std::min(hi, v));
}

float clampFloat(float v, float lo, float hi) {
  return std::max(lo, std::min(hi, v));
}

FitMode parseFitMode(const std::string& s) {
  if (s == "fit-black") return FitMode::FitBlack;
  if (s == "fill") return FitMode::Fill;
  return FitMode::FitBlur;
}

GapSize parseGapSize(const std::string& s) {
  if (s == "none") return GapSize::None;
  if (s == "medium") return GapSize::Medium;
  return GapSize::Thin;
}

TransitionType parseTransitionType(const std::string& s) {
  if (s == "fade") return TransitionType::Fade;
  if (s == "slide") return TransitionType::Slide;
  if (s == "push") return TransitionType::Push;
  if (s == "cross-zoom") return TransitionType::CrossZoom;
  if (s == "cut") return TransitionType::Cut;
  return TransitionType::Random;
}

const char* const kLayoutCycle[] = {"smart-auto", "single", "pair", "trio", "grid4", "mix"};
constexpr size_t kLayoutCycleCount = 6;

const TransitionType kTransitionCycle[] = {
    TransitionType::Random,
    TransitionType::Fade,
    TransitionType::Slide,
    TransitionType::Push,
    TransitionType::CrossZoom,
    TransitionType::Cut};
constexpr size_t kTransitionCycleCount = 6;

}  // namespace

Settings parseSettingsJson(const std::string& jsonText) {
  Settings s;
  try {
    auto j = json::parse(jsonText);
    if (!j.is_object()) return s;

    if (j.contains("slideDurationSec") && j["slideDurationSec"].is_number()) {
      s.slideDurationSec = clampInt(j["slideDurationSec"].get<int>(), 3, 3600);
    }
    if (j.contains("slideDurationMode") && j["slideDurationMode"].is_string()) {
      s.slideDurationMode = (j["slideDurationMode"].get<std::string>() == "fixed")
                                ? SlideDurationMode::Fixed
                                : SlideDurationMode::Random;
    }
    int minSec = s.slideDurationMinSec;
    int maxSec = s.slideDurationMaxSec;
    if (j.contains("slideDurationMinSec") && j["slideDurationMinSec"].is_number()) {
      minSec = clampInt(j["slideDurationMinSec"].get<int>(), 3, 3600);
    }
    if (j.contains("slideDurationMaxSec") && j["slideDurationMaxSec"].is_number()) {
      maxSec = clampInt(j["slideDurationMaxSec"].get<int>(), 3, 3600);
    }
    s.slideDurationMinSec = std::min(minSec, maxSec);
    s.slideDurationMaxSec = std::max(minSec, maxSec);

    if (j.contains("sortOrder") && j["sortOrder"].is_string()) {
      s.sortOrder = j["sortOrder"].get<std::string>();
    }
    if (j.contains("layoutMode") && j["layoutMode"].is_string()) {
      s.layoutMode = j["layoutMode"].get<std::string>();
    }
    if (j.contains("fitMode") && j["fitMode"].is_string()) {
      s.fitMode = parseFitMode(j["fitMode"].get<std::string>());
    }
    if (j.contains("gapSize") && j["gapSize"].is_string()) {
      s.gapSize = parseGapSize(j["gapSize"].get<std::string>());
    }
    if (j.contains("transitionType") && j["transitionType"].is_string()) {
      s.transitionType = parseTransitionType(j["transitionType"].get<std::string>());
    }
    if (j.contains("transitionDurationSec") && j["transitionDurationSec"].is_number()) {
      s.transitionDurationSec = clampFloat(j["transitionDurationSec"].get<float>(), 0.5f, 2.0f);
    }
    if (j.contains("kenBurns") && j["kenBurns"].is_boolean()) {
      s.kenBurns = j["kenBurns"].get<bool>();
    }
    if (j.contains("performanceMode") && j["performanceMode"].is_string()) {
      s.performanceMode = (j["performanceMode"].get<std::string>() == "ultra-smooth")
                              ? PerformanceMode::UltraSmooth
                              : PerformanceMode::Balanced;
    }
    if (j.contains("maxResolution") && j["maxResolution"].is_number()) {
      int mr = j["maxResolution"].get<int>();
      s.maxResolution = (mr == 3840) ? 3840 : 1920;
    }
    if (j.contains("overlay") && j["overlay"].is_object()) {
      const auto& o = j["overlay"];
      if (o.contains("showClock") && o["showClock"].is_boolean()) {
        s.overlay.showClock = o["showClock"].get<bool>();
      }
      if (o.contains("showDate") && o["showDate"].is_boolean()) {
        s.overlay.showDate = o["showDate"].get<bool>();
      }
      if (o.contains("showAlbum") && o["showAlbum"].is_boolean()) {
        s.overlay.showAlbum = o["showAlbum"].get<bool>();
      }
      if (o.contains("showLocation") && o["showLocation"].is_boolean()) {
        s.overlay.showLocation = o["showLocation"].get<bool>();
      }
    }
  } catch (...) {
    return Settings{};
  }
  return s;
}

SourceStatus parseStatusJson(const std::string& jsonText) {
  SourceStatus st;
  try {
    auto j = json::parse(jsonText);
    if (!j.is_object()) return st;
    if (j.contains("state") && j["state"].is_string()) {
      st.state = j["state"].get<std::string>();
    }
    if (j.contains("photoCount") && j["photoCount"].is_number()) {
      st.photoCount = j["photoCount"].get<int>();
    }
    if (j.contains("message") && j["message"].is_string()) {
      st.message = j["message"].get<std::string>();
    }
  } catch (...) {
  }
  return st;
}

SlidesResponse parseSlidesJson(const std::string& jsonText) {
  SlidesResponse out;
  try {
    auto j = json::parse(jsonText);
    if (!j.is_object()) return out;
    if (j.contains("totalPhotos") && j["totalPhotos"].is_number()) {
      out.totalPhotos = j["totalPhotos"].get<int>();
    }
    if (j.contains("revision") && j["revision"].is_string()) {
      out.revision = j["revision"].get<std::string>();
    }
    if (j.contains("status") && j["status"].is_object()) {
      const auto& sj = j["status"];
      if (sj.contains("state") && sj["state"].is_string()) {
        out.status.state = sj["state"].get<std::string>();
      }
      if (sj.contains("photoCount") && sj["photoCount"].is_number()) {
        out.status.photoCount = sj["photoCount"].get<int>();
      }
      if (sj.contains("message") && sj["message"].is_string()) {
        out.status.message = sj["message"].get<std::string>();
      }
    }
    if (j.contains("frames") && j["frames"].is_array()) {
      for (const auto& fj : j["frames"]) {
        if (!fj.is_object()) continue;
        PlannedFrame f;
        if (fj.contains("layout") && fj["layout"].is_string()) {
          f.layout = fj["layout"].get<std::string>();
        }
        if (fj.contains("cellMaxResolution") && fj["cellMaxResolution"].is_number()) {
          f.cellMaxResolution = fj["cellMaxResolution"].get<int>();
        }
        if (fj.contains("photos") && fj["photos"].is_array()) {
          for (const auto& pj : fj["photos"]) {
            if (!pj.is_object()) continue;
            PhotoItem p;
            if (pj.contains("id") && pj["id"].is_string()) p.id = pj["id"].get<std::string>();
            if (pj.contains("filename") && pj["filename"].is_string()) {
              p.filename = pj["filename"].get<std::string>();
            }
            if (pj.contains("album") && pj["album"].is_string()) {
              p.album = pj["album"].get<std::string>();
            }
            if (pj.contains("width") && pj["width"].is_number()) p.width = pj["width"].get<int>();
            if (pj.contains("height") && pj["height"].is_number()) {
              p.height = pj["height"].get<int>();
            }
            if (pj.contains("takenAt") && pj["takenAt"].is_string()) {
              p.takenAt = pj["takenAt"].get<std::string>();
            }
            if (pj.contains("location") && pj["location"].is_string()) {
              p.location = pj["location"].get<std::string>();
            }
            f.photos.push_back(std::move(p));
          }
        }
        if (!f.photos.empty()) {
          out.frames.push_back(std::move(f));
        }
      }
    }
  } catch (...) {
  }
  return out;
}

std::string serializeSettingsPatch(const Settings& s) {
  json j;
  j["layoutMode"] = s.layoutMode;
  j["transitionType"] = transitionTypeToWire(s.transitionType);
  j["kenBurns"] = s.kenBurns;
  return j.dump();
}

int resolveSlideDurationSec(const Settings& s, const std::function<double()>& rng) {
  if (s.slideDurationMode != SlideDurationMode::Random) {
    return clampInt(s.slideDurationSec, 3, 3600);
  }
  int lo = clampInt(std::min(s.slideDurationMinSec, s.slideDurationMaxSec), 3, 3600);
  int hi = clampInt(std::max(s.slideDurationMinSec, s.slideDurationMaxSec), 3, 3600);
  if (hi <= lo) return lo;

  double r = 0.0;
  if (rng) {
    r = rng();
  } else {
    static thread_local std::mt19937 gen(std::random_device{}());
    std::uniform_real_distribution<double> dist(0.0, 0.9999999);
    r = dist(gen);
  }
  r = std::max(0.0, std::min(0.9999999, r));
  return lo + static_cast<int>(std::floor(r * static_cast<double>(hi - lo + 1)));
}

int gapSizeToPx(GapSize gap) {
  switch (gap) {
    case GapSize::None:
      return 0;
    case GapSize::Thin:
      return 6;
    case GapSize::Medium:
      return 14;
  }
  return 6;
}

std::string layoutModeToLabel(const std::string& mode) {
  if (mode == "smart-auto") return "Smart Auto";
  if (mode == "single") return "1 ảnh";
  if (mode == "pair") return "2 ảnh";
  if (mode == "trio" || mode == "trio-cols") return "3 ảnh";
  if (mode == "grid4") return "4 ảnh";
  if (mode == "mix") return "Mix";
  return mode;
}

std::string transitionTypeToLabel(TransitionType type) {
  switch (type) {
    case TransitionType::Fade:
      return "Fade";
    case TransitionType::Slide:
      return "Slide";
    case TransitionType::Push:
      return "Push";
    case TransitionType::CrossZoom:
      return "Cross-Zoom";
    case TransitionType::Cut:
      return "Cut";
    case TransitionType::Random:
      return "Ngẫu nhiên";
  }
  return "Ngẫu nhiên";
}

std::string layoutModeToWire(const std::string& mode) {
  return mode;
}

std::string transitionTypeToWire(TransitionType type) {
  switch (type) {
    case TransitionType::Fade:
      return "fade";
    case TransitionType::Slide:
      return "slide";
    case TransitionType::Push:
      return "push";
    case TransitionType::CrossZoom:
      return "cross-zoom";
    case TransitionType::Cut:
      return "cut";
    case TransitionType::Random:
      return "random";
  }
  return "random";
}

std::string cycleNextLayout(const std::string& current) {
  for (size_t i = 0; i < kLayoutCycleCount; ++i) {
    if (current == kLayoutCycle[i]) {
      return kLayoutCycle[(i + 1) % kLayoutCycleCount];
    }
  }
  return kLayoutCycle[0];
}

TransitionType cycleNextTransition(TransitionType current) {
  for (size_t i = 0; i < kTransitionCycleCount; ++i) {
    if (current == kTransitionCycle[i]) {
      return kTransitionCycle[(i + 1) % kTransitionCycleCount];
    }
  }
  return kTransitionCycle[0];
}

std::vector<Rect> computeCellRects(const std::string& layout, float screenW, float screenH, float gapPx) {
  float g = std::max(0.0f, gapPx);
  float innerX = g;
  float innerY = g;
  float innerW = std::max(1.0f, screenW - 2.0f * g);
  float innerH = std::max(1.0f, screenH - 2.0f * g);

  if (layout == "pair") {
    float cellW = (innerW - g) * 0.5f;
    return {
        {innerX, innerY, cellW, innerH},
        {innerX + cellW + g, innerY, cellW, innerH},
    };
  }
  if (layout == "trio-cols") {
    float cellW = (innerW - 2.0f * g) / 3.0f;
    return {
        {innerX, innerY, cellW, innerH},
        {innerX + cellW + g, innerY, cellW, innerH},
        {innerX + 2.0f * (cellW + g), innerY, cellW, innerH},
    };
  }
  if (layout == "trio") {
    // 1.4fr left spanning 2 rows + 2 stacked right cells
    float usableW = innerW - g;
    float leftW = usableW * (1.4f / 2.4f);
    float rightW = usableW - leftW;
    float rightH = (innerH - g) * 0.5f;
    return {
        {innerX, innerY, leftW, innerH},
        {innerX + leftW + g, innerY, rightW, rightH},
        {innerX + leftW + g, innerY + rightH + g, rightW, rightH},
    };
  }
  if (layout == "grid4") {
    float cellW = (innerW - g) * 0.5f;
    float cellH = (innerH - g) * 0.5f;
    return {
        {innerX, innerY, cellW, cellH},
        {innerX + cellW + g, innerY, cellW, cellH},
        {innerX, innerY + cellH + g, cellW, cellH},
        {innerX + cellW + g, innerY + cellH + g, cellW, cellH},
    };
  }
  return {{0.0f, 0.0f, screenW, screenH}};
}

FrameHistory::FrameHistory(size_t maxItems) : maxItems_(std::max<size_t>(1, maxItems)) {}

void FrameHistory::push(const PlannedFrame& frame) {
  if (index_ + 1 < static_cast<int>(items_.size())) {
    items_.erase(items_.begin() + (index_ + 1), items_.end());
  }
  items_.push_back(frame);
  if (items_.size() > maxItems_) {
    items_.pop_front();
  }
  index_ = static_cast<int>(items_.size()) - 1;
}

std::optional<PlannedFrame> FrameHistory::back() {
  if (index_ <= 0) return std::nullopt;
  index_ -= 1;
  return items_[static_cast<size_t>(index_)];
}

std::optional<PlannedFrame> FrameHistory::forward() {
  if (index_ + 1 >= static_cast<int>(items_.size())) return std::nullopt;
  index_ += 1;
  return items_[static_cast<size_t>(index_)];
}

void FrameHistory::clear() {
  items_.clear();
  index_ = -1;
}

std::vector<uint32_t> decodeUtf8(const std::string& utf8) {
  std::vector<uint32_t> out;
  size_t i = 0;
  const size_t n = utf8.size();
  while (i < n) {
    unsigned char c = static_cast<unsigned char>(utf8[i]);
    if (c < 0x80) {
      out.push_back(c);
      i += 1;
    } else if ((c & 0xE0) == 0xC0 && i + 1 < n) {
      uint32_t cp = ((c & 0x1F) << 6) | (static_cast<unsigned char>(utf8[i + 1]) & 0x3F);
      out.push_back(cp);
      i += 2;
    } else if ((c & 0xF0) == 0xE0 && i + 2 < n) {
      uint32_t cp = ((c & 0x0F) << 12) |
                    ((static_cast<unsigned char>(utf8[i + 1]) & 0x3F) << 6) |
                    (static_cast<unsigned char>(utf8[i + 2]) & 0x3F);
      out.push_back(cp);
      i += 3;
    } else if ((c & 0xF8) == 0xF0 && i + 3 < n) {
      uint32_t cp = ((c & 0x07) << 18) |
                    ((static_cast<unsigned char>(utf8[i + 1]) & 0x3F) << 12) |
                    ((static_cast<unsigned char>(utf8[i + 2]) & 0x3F) << 6) |
                    (static_cast<unsigned char>(utf8[i + 3]) & 0x3F);
      out.push_back(cp);
      i += 4;
    } else {
      i += 1;
    }
  }
  return out;
}

namespace {

std::string pad2(int v) {
  if (v < 0) v = 0;
  return (v < 10 ? "0" : "") + std::to_string(v);
}

std::string formatIsoDateTime(const std::string& iso) {
  // Expect YYYY-MM-DD or YYYY-MM-DDTHH:MM...
  if (iso.size() < 10 || iso[4] != '-' || iso[7] != '-') return "";
  std::string out = iso.substr(8, 2) + "/" + iso.substr(5, 2) + "/" + iso.substr(0, 4);
  if (iso.size() >= 16 && (iso[10] == 'T' || iso[10] == ' ') && iso[13] == ':') {
    out += " " + iso.substr(11, 5);
  }
  return out;
}

void pushUnique(std::vector<std::string>& list, const std::string& val) {
  if (val.empty()) return;
  if (std::find(list.begin(), list.end(), val) == list.end()) {
    list.push_back(val);
  }
}

std::string joinWith(const std::vector<std::string>& items, const std::string& sep) {
  std::string out;
  for (size_t i = 0; i < items.size(); ++i) {
    if (i > 0) out += sep;
    out += items[i];
  }
  return out;
}

const PixelShiftPosition kShiftPositions[] = {
    {false, 0, 0},
    {false, 5, -4},
    {true, 0, 0},
    {true, -5, -4},
    {false, 3, -6},
    {true, -3, -6},
};

}  // namespace

OverlayData formatOverlayData(const PlannedFrame* frame,
                              const OverlaySettings& settings,
                              int hour,
                              int minute,
                              int remainingSec,
                              bool paused,
                              bool ultraSmooth) {
  OverlayData out;
  if (settings.showClock) {
    out.clockText = pad2(hour) + ":" + pad2(minute);
  }

  std::vector<std::string> parts;
  if (frame && !frame->photos.empty()) {
    if (settings.showDate) {
      std::vector<std::string> dates;
      for (const auto& p : frame->photos) {
        pushUnique(dates, formatIsoDateTime(p.takenAt));
      }
      if (!dates.empty()) parts.push_back(joinWith(dates, " • "));
    }
    if (settings.showLocation) {
      std::vector<std::string> locs;
      for (const auto& p : frame->photos) {
        pushUnique(locs, p.location);
      }
      if (!locs.empty()) parts.push_back(joinWith(locs, " • "));
    }
    if (settings.showAlbum) {
      std::vector<std::string> albums;
      for (const auto& p : frame->photos) {
        pushUnique(albums, p.album);
      }
      if (!albums.empty()) parts.push_back(joinWith(albums, " • "));
    }
  }

  if (paused) {
    parts.push_back("Tạm dừng");
  } else if (!ultraSmooth && remainingSec > 0) {
    parts.push_back("Còn " + std::to_string(remainingSec) + "s");
  }

  out.metaText = joinWith(parts, "  |  ");
  out.visible = !out.clockText.empty() || !out.metaText.empty();
  return out;
}

PixelShiftPosition getPixelShiftPosition(int step) {
  constexpr int kCount = 6;
  int idx = ((step % kCount) + kCount) % kCount;
  return kShiftPositions[idx];
}

void KeypadState::setValue(const std::string& v) {
  value_ = v;
}

void KeypadState::append(char ch) {
  if (value_.size() >= 64) return;
  value_.push_back(ch);
}

void KeypadState::backspace() {
  if (!value_.empty()) value_.pop_back();
}

void KeypadState::clear() {
  value_.clear();
}

}  // namespace lgs
