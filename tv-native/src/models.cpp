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
  if (s == "fit-blur") return FitMode::FitBlur;
  return FitMode::Fill;
}

GapSize parseGapSize(const std::string& s) {
  if (s == "none") return GapSize::None;
  if (s == "medium") return GapSize::Medium;
  return GapSize::Thin;
}

TransitionType parseTransitionType(const std::string& s) {
  if (s == "fade") return TransitionType::Fade;
  if (s == "fade-black") return TransitionType::FadeBlack;
  if (s == "slide") return TransitionType::Slide;
  if (s == "slide-vertical") return TransitionType::SlideVertical;
  if (s == "push") return TransitionType::Push;
  if (s == "cross-zoom") return TransitionType::CrossZoom;
  if (s == "wipe-horizontal") return TransitionType::WipeHorizontal;
  if (s == "wipe-diagonal") return TransitionType::WipeDiagonal;
  if (s == "curtain-split") return TransitionType::CurtainSplit;
  if (s == "iris-circle") return TransitionType::IrisCircle;
  if (s == "blinds") return TransitionType::Blinds;
  if (s == "flip-3d") return TransitionType::Flip3D;
  if (s == "cube-3d") return TransitionType::Cube3D;
  if (s == "blur-dissolve") return TransitionType::BlurDissolve;
  if (s == "cut") return TransitionType::Cut;
  if (s == "random-gentle") return TransitionType::RandomGentle;
  return TransitionType::Random;
}

KenBurnsMode parseKenBurnsMode(const std::string& s) {
  if (s == "off") return KenBurnsMode::Off;
  if (s == "zoom-in") return KenBurnsMode::ZoomIn;
  if (s == "zoom-out") return KenBurnsMode::ZoomOut;
  if (s == "pan-horizontal") return KenBurnsMode::PanHorizontal;
  if (s == "pan-vertical") return KenBurnsMode::PanVertical;
  return KenBurnsMode::Random;
}

FrameUpdateMode parseFrameUpdateMode(const std::string& s) {
  if (s == "single-cell") return FrameUpdateMode::SingleCell;
  if (s == "random") return FrameUpdateMode::Random;
  return FrameUpdateMode::WholeFrame;
}

SmartAutoBalance parseSmartAutoBalance(const std::string& s) {
  if (s == "collage-first") return SmartAutoBalance::CollageFirst;
  if (s == "single-first") return SmartAutoBalance::SingleFirst;
  return SmartAutoBalance::Balanced;
}

const char* const kLayoutCycle[] = {"smart-auto", "single", "pair", "trio", "grid4", "mix"};
constexpr size_t kLayoutCycleCount = 6;

const TransitionType kTransitionCycle[] = {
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
constexpr size_t kTransitionCycleCount = 17;

}  // namespace

Settings parseSettingsJson(const std::string& jsonText, const Settings& fallback) {
  Settings s = fallback;
  try {
    auto j = json::parse(jsonText);
    if (!j.is_object()) return s;

    if (j.contains("folders") && j["folders"].is_array()) {
      s.folders.clear();
      for (const auto& item : j["folders"]) {
        if (item.is_string()) {
          std::string p = item.get<std::string>();
          if (!p.empty()) s.folders.push_back(std::move(p));
        }
      }
    }
    if (j.contains("includeSubfolders") && j["includeSubfolders"].is_boolean()) {
      s.includeSubfolders = j["includeSubfolders"].get<bool>();
    }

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
    if (j.contains("smartAutoBalance") && j["smartAutoBalance"].is_string()) {
      s.smartAutoBalance = parseSmartAutoBalance(j["smartAutoBalance"].get<std::string>());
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
    if (j.contains("transitionDurationMode") && j["transitionDurationMode"].is_string()) {
      s.transitionDurationMode = (j["transitionDurationMode"].get<std::string>() == "random")
                                     ? TransitionDurationMode::Random
                                     : TransitionDurationMode::Fixed;
    }
    if (j.contains("transitionDurationSec") && j["transitionDurationSec"].is_number()) {
      s.transitionDurationSec = clampFloat(j["transitionDurationSec"].get<float>(), 0.5f, 2.0f);
    }
    if (j.contains("kenBurnsMode") && j["kenBurnsMode"].is_string()) {
      s.kenBurnsMode = parseKenBurnsMode(j["kenBurnsMode"].get<std::string>());
      s.kenBurns = (s.kenBurnsMode != KenBurnsMode::Off);
    } else if (j.contains("kenBurns") && j["kenBurns"].is_boolean()) {
      bool kb = j["kenBurns"].get<bool>();
      s.kenBurns = kb;
      s.kenBurnsMode = kb ? (fallback.kenBurnsMode != KenBurnsMode::Off ? fallback.kenBurnsMode
                                                                         : KenBurnsMode::Random)
                          : KenBurnsMode::Off;
    }
    if (j.contains("frameUpdateMode") && j["frameUpdateMode"].is_string()) {
      s.frameUpdateMode = parseFrameUpdateMode(j["frameUpdateMode"].get<std::string>());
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
    if (j.contains("livePhotoEnabled") && j["livePhotoEnabled"].is_boolean()) {
      s.livePhotoEnabled = j["livePhotoEnabled"].get<bool>();
    }
    if (j.contains("showProgressBar") && j["showProgressBar"].is_boolean()) {
      s.showProgressBar = j["showProgressBar"].get<bool>();
    }
    if (j.contains("music") && j["music"].is_object()) {
      const auto& m = j["music"];
      if (m.contains("enabled") && m["enabled"].is_boolean()) {
        s.music.enabled = m["enabled"].get<bool>();
      }
      if (m.contains("volume") && m["volume"].is_number()) {
        s.music.volume = clampInt(m["volume"].get<int>(), 0, 100);
      }
      if (m.contains("order") && m["order"].is_string()) {
        s.music.order = (m["order"].get<std::string>() == "name-asc") ? MusicOrder::NameAsc
                                                                       : MusicOrder::Random;
      }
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
    return fallback;
  }
  return s;
}

bool shouldAcceptRemoteSettings(int inFlightWrites) {
  return inFlightWrites <= 0;
}

SyncDecision reconcileDeviceSettings(bool hasLocal,
                                     int64_t localUpdatedAt,
                                     int64_t remoteUpdatedAt) {
  if (!hasLocal) return SyncDecision::UseRemote;
  if (remoteUpdatedAt > localUpdatedAt) return SyncDecision::UseRemote;
  if (localUpdatedAt > remoteUpdatedAt) return SyncDecision::PushLocal;
  return SyncDecision::KeepLocal;
}

SettingsSyncEnvelope parseSettingsEnvelope(const std::string& jsonText, const Settings& fallback) {
  SettingsSyncEnvelope env;
  env.settings = parseSettingsJson(jsonText, fallback);
  try {
    auto j = json::parse(jsonText);
    if (j.is_object()) {
      if (j.contains("deviceId") && j["deviceId"].is_string()) {
        env.deviceId = j["deviceId"].get<std::string>();
      }
      if (j.contains("deviceName") && j["deviceName"].is_string()) {
        env.deviceName = j["deviceName"].get<std::string>();
      }
      if (j.contains("updatedAt") && j["updatedAt"].is_number()) {
        env.updatedAt = j["updatedAt"].get<int64_t>();
      }
    }
  } catch (...) {
  }
  return env;
}

bool isEventForDevice(const std::string& eventDeviceId, const std::string& myDeviceId) {
  return eventDeviceId.empty() || eventDeviceId == myDeviceId;
}

std::string urlEncode(const std::string& value) {
  static const char kHex[] = "0123456789ABCDEF";
  std::string out;
  out.reserve(value.size() * 3);
  for (unsigned char c : value) {
    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
        c == '-' || c == '_' || c == '.' || c == '~') {
      out.push_back(static_cast<char>(c));
    } else {
      out.push_back('%');
      out.push_back(kHex[(c >> 4) & 0x0F]);
      out.push_back(kHex[c & 0x0F]);
    }
  }
  return out;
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
            if (pj.contains("livePhoto") && pj["livePhoto"].is_object()) {
              p.hasLivePhoto = true;
              const auto& lp = pj["livePhoto"];
              if (lp.contains("durationSec") && lp["durationSec"].is_number()) {
                p.liveDurationSec = lp["durationSec"].get<float>();
              }
            }
            if (pj.contains("focal") && pj["focal"].is_object()) {
              const auto& fc = pj["focal"];
              if (fc.contains("x") && fc["x"].is_number() &&
                  fc.contains("y") && fc["y"].is_number()) {
                p.focal.x = clampFloat(fc["x"].get<float>(), 0.0f, 1.0f);
                p.focal.y = clampFloat(fc["y"].get<float>(), 0.0f, 1.0f);
                p.focal.topY = p.focal.y;
                p.focal.bottomY = p.focal.y;
                p.focal.hasFaces = fc.contains("source") && fc["source"].is_string() &&
                                   fc["source"].get<std::string>() == "face";
                p.focal.valid = true;
              }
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

std::vector<FolderInfo> parseFoldersJson(const std::string& jsonText) {
  std::vector<FolderInfo> out;
  try {
    auto j = json::parse(jsonText);
    if (!j.is_object() || !j.contains("folders") || !j["folders"].is_array()) return out;
    for (const auto& fj : j["folders"]) {
      if (!fj.is_object()) continue;
      FolderInfo info;
      if (fj.contains("path") && fj["path"].is_string()) info.path = fj["path"].get<std::string>();
      if (fj.contains("name") && fj["name"].is_string()) info.name = fj["name"].get<std::string>();
      if (fj.contains("photoCount") && fj["photoCount"].is_number()) {
        info.photoCount = fj["photoCount"].get<int>();
      }
      if (fj.contains("totalPhotoCount") && fj["totalPhotoCount"].is_number()) {
        info.totalPhotoCount = fj["totalPhotoCount"].get<int>();
      }
      if (!info.path.empty()) {
        if (info.name.empty()) info.name = info.path;
        out.push_back(std::move(info));
      }
    }
  } catch (...) {
  }
  return out;
}

std::vector<MusicTrack> parseMusicListJson(const std::string& jsonText) {
  std::vector<MusicTrack> tracks;
  try {
    auto j = json::parse(jsonText);
    if (!j.is_object() || !j.contains("tracks") || !j["tracks"].is_array()) return tracks;
    for (const auto& tj : j["tracks"]) {
      if (!tj.is_object()) continue;
      MusicTrack t;
      if (tj.contains("id") && tj["id"].is_string()) t.id = tj["id"].get<std::string>();
      if (tj.contains("filename") && tj["filename"].is_string()) {
        t.filename = tj["filename"].get<std::string>();
      }
      if (tj.contains("title") && tj["title"].is_string()) t.title = tj["title"].get<std::string>();
      if (!t.id.empty()) {
        tracks.push_back(std::move(t));
      }
    }
  } catch (...) {
  }
  return tracks;
}

bool parseLslpPacket(const uint8_t* data, size_t len, LslpPacket& out) {
  out.frames.clear();
  if (!data || len < 8) return false;
  if (data[0] != 'L' || data[1] != 'S' || data[2] != 'L' || data[3] != 'P') return false;
  uint16_t fps10 = static_cast<uint16_t>(data[4]) | (static_cast<uint16_t>(data[5]) << 8);
  uint16_t count = static_cast<uint16_t>(data[6]) | (static_cast<uint16_t>(data[7]) << 8);
  if (fps10 == 0 || count == 0) return false;

  std::vector<std::vector<uint8_t>> frames;
  frames.reserve(count);
  size_t offset = 8;
  for (uint16_t i = 0; i < count; ++i) {
    if (offset + 4 > len) return false;
    uint32_t fLen = static_cast<uint32_t>(data[offset]) |
                    (static_cast<uint32_t>(data[offset + 1]) << 8) |
                    (static_cast<uint32_t>(data[offset + 2]) << 16) |
                    (static_cast<uint32_t>(data[offset + 3]) << 24);
    offset += 4;
    if (fLen == 0 || offset + fLen > len) return false;
    frames.emplace_back(data + offset, data + offset + fLen);
    offset += fLen;
  }
  if (offset != len) return false;
  out.fps = static_cast<float>(fps10) / 10.0f;
  out.frames = std::move(frames);
  return true;
}

const std::vector<TransitionType>& animatedTransitions() {
  static const std::vector<TransitionType> kAnimated = {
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
      TransitionType::BlurDissolve};
  return kAnimated;
}

const std::vector<TransitionType>& gentleTransitions() {
  static const std::vector<TransitionType> kGentle = {
      TransitionType::Fade,
      TransitionType::FadeBlack,
      TransitionType::CrossZoom,
      TransitionType::CurtainSplit,
      TransitionType::BlurDissolve};
  return kGentle;
}

namespace {

double sampleUnitRng(const std::function<double()>& rng) {
  double r = 0.0;
  if (rng) {
    r = rng();
  } else {
    static thread_local std::mt19937 gen(std::random_device{}());
    std::uniform_real_distribution<double> dist(0.0, 0.9999999);
    r = dist(gen);
  }
  return std::max(0.0, std::min(0.9999999, r));
}

template <typename T>
T pickNonRepeatingItem(const std::vector<T>& pool,
                       bool hasPrev,
                       const T& prev,
                       const std::function<double()>& rng) {
  std::vector<T> candidates;
  if (hasPrev && pool.size() > 1) {
    for (const auto& item : pool) {
      if (item != prev) candidates.push_back(item);
    }
  }
  if (candidates.empty()) candidates = pool;
  double r = sampleUnitRng(rng);
  size_t idx = std::min(candidates.size() - 1,
                        static_cast<size_t>(std::floor(r * static_cast<double>(candidates.size()))));
  return candidates[idx];
}

}  // namespace

TransitionType resolveTransitionType(TransitionType type,
                                     TransitionType prev,
                                     bool hasPrev,
                                     const std::function<double()>& rng) {
  if (type == TransitionType::Random) {
    return pickNonRepeatingItem(animatedTransitions(), hasPrev, prev, rng);
  }
  if (type == TransitionType::RandomGentle) {
    return pickNonRepeatingItem(gentleTransitions(), hasPrev, prev, rng);
  }
  return type;
}

float resolveTransitionDurationSec(const Settings& s, const std::function<double()>& rng) {
  if (s.transitionDurationMode == TransitionDurationMode::Random) {
    static const float kSteps[] = {0.7f, 0.8f, 0.9f, 1.0f, 1.1f, 1.2f, 1.3f, 1.4f, 1.5f};
    constexpr size_t kCount = 9;
    double r = sampleUnitRng(rng);
    size_t idx = std::min(kCount - 1, static_cast<size_t>(std::floor(r * static_cast<double>(kCount))));
    return kSteps[idx];
  }
  return clampFloat(s.transitionDurationSec, 0.5f, 2.0f);
}

int resolveKenBurnsVariant(KenBurnsMode mode,
                           int prevVariant,
                           const std::function<double()>& rng) {
  bool hasPrev = (prevVariant >= 0);
  switch (mode) {
    case KenBurnsMode::Off:
      return -1;
    case KenBurnsMode::ZoomIn:
      return 0;
    case KenBurnsMode::ZoomOut:
      return 1;
    case KenBurnsMode::PanHorizontal:
      return pickNonRepeatingItem<int>({2, 3}, hasPrev, prevVariant, rng);
    case KenBurnsMode::PanVertical:
      return pickNonRepeatingItem<int>({4, 5}, hasPrev, prevVariant, rng);
    case KenBurnsMode::Random:
      return pickNonRepeatingItem<int>({0, 1, 2, 3, 4, 5}, hasPrev, prevVariant, rng);
  }
  return 0;
}

std::string serializeSettingsPatch(const Settings& s,
                                   int64_t updatedAt,
                                   const std::string& deviceId,
                                   const std::string& deviceName) {
  json j;
  if (!deviceId.empty()) j["deviceId"] = deviceId;
  if (!deviceName.empty()) j["deviceName"] = deviceName;
  if (updatedAt > 0) j["updatedAt"] = updatedAt;
  j["folders"] = s.folders;
  j["includeSubfolders"] = s.includeSubfolders;
  j["slideDurationSec"] = clampInt(s.slideDurationSec, 3, 3600);
  j["slideDurationMode"] =
      s.slideDurationMode == SlideDurationMode::Fixed ? "fixed" : "random";
  j["slideDurationMinSec"] = clampInt(std::min(s.slideDurationMinSec, s.slideDurationMaxSec), 3, 3600);
  j["slideDurationMaxSec"] = clampInt(std::max(s.slideDurationMinSec, s.slideDurationMaxSec), 3, 3600);
  j["sortOrder"] = s.sortOrder;
  j["layoutMode"] = s.layoutMode;
  j["smartAutoBalance"] = smartAutoBalanceToWire(s.smartAutoBalance);
  j["fitMode"] = fitModeToWire(s.fitMode);
  j["gapSize"] = gapSizeToWire(s.gapSize);
  j["transitionType"] = transitionTypeToWire(s.transitionType);
  j["transitionDurationMode"] =
      s.transitionDurationMode == TransitionDurationMode::Random ? "random" : "fixed";
  j["transitionDurationSec"] =
      std::round(clampFloat(s.transitionDurationSec, 0.5f, 2.0f) * 100.0f) / 100.0f;
  j["kenBurns"] = (s.kenBurnsMode != KenBurnsMode::Off);
  j["kenBurnsMode"] = kenBurnsModeToWire(s.kenBurnsMode);
  j["frameUpdateMode"] = frameUpdateModeToWire(s.frameUpdateMode);
  j["performanceMode"] = performanceModeToWire(s.performanceMode);
  j["livePhotoEnabled"] = s.livePhotoEnabled;
  j["showProgressBar"] = s.showProgressBar;
  j["music"] = {
      {"enabled", s.music.enabled},
      {"volume", clampInt(s.music.volume, 0, 100)},
      {"order", s.music.order == MusicOrder::NameAsc ? "name-asc" : "random"}};
  j["overlay"] = {
      {"showClock", s.overlay.showClock},
      {"showDate", s.overlay.showDate},
      {"showAlbum", s.overlay.showAlbum},
      {"showLocation", s.overlay.showLocation}};
  j["maxResolution"] = (s.maxResolution == 3840) ? 3840 : 1920;
  return j.dump();
}

std::string sortOrderToLabel(const std::string& order) {
  if (order == "name-asc") return "Tên (A→Z)";
  if (order == "name-desc") return "Tên (Z→A)";
  if (order == "date-asc") return "Ngày chụp (cũ→mới)";
  if (order == "date-desc") return "Ngày chụp (mới→cũ)";
  return "Ngẫu nhiên";
}

std::string fitModeToLabel(FitMode mode) {
  switch (mode) {
    case FitMode::FitBlack: return "Khớp khung + viền đen";
    case FitMode::Fill: return "Lấp đầy (cắt gọn)";
    case FitMode::FitBlur: return "Khớp khung + nền mờ";
  }
  return "Lấp đầy (cắt gọn)";
}

std::string displayPresetToLabel(DisplayPreset preset) {
  switch (preset) {
    case DisplayPreset::Slideshow: return "Slideshow gia đình";
    case DisplayPreset::DigitalFrame: return "Khung tranh kỹ thuật số";
    case DisplayPreset::Party: return "Tiệc / Trưng bày";
    case DisplayPreset::Custom: return "Tuỳ chỉnh";
  }
  return "Tuỳ chỉnh";
}

DisplayPreset detectDisplayPreset(const Settings& s) {
  if (s.slideDurationMode == SlideDurationMode::Random &&
      s.slideDurationMinSec == 10 && s.slideDurationMaxSec == 30 &&
      s.layoutMode == "smart-auto" &&
      s.fitMode == FitMode::Fill &&
      s.transitionType == TransitionType::Random &&
      s.transitionDurationMode == TransitionDurationMode::Fixed &&
      std::fabs(s.transitionDurationSec - 0.9f) < 0.05f &&
      s.kenBurnsMode == KenBurnsMode::Random && s.livePhotoEnabled && s.showProgressBar &&
      s.overlay.showClock && s.overlay.showDate && s.overlay.showAlbum && s.overlay.showLocation) {
    return DisplayPreset::Slideshow;
  }
  if (s.slideDurationMode == SlideDurationMode::Fixed &&
      s.slideDurationSec == 60 &&
      s.layoutMode == "single" &&
      s.fitMode == FitMode::Fill &&
      s.transitionType == TransitionType::Fade &&
      s.transitionDurationMode == TransitionDurationMode::Fixed &&
      std::fabs(s.transitionDurationSec - 1.5f) < 0.05f &&
      s.kenBurnsMode == KenBurnsMode::Off && !s.livePhotoEnabled && !s.showProgressBar &&
      s.overlay.showClock && !s.overlay.showDate && !s.overlay.showAlbum && !s.overlay.showLocation) {
    return DisplayPreset::DigitalFrame;
  }
  if (s.slideDurationMode == SlideDurationMode::Fixed &&
      s.slideDurationSec == 8 &&
      s.layoutMode == "smart-auto" &&
      s.fitMode == FitMode::Fill &&
      s.transitionType == TransitionType::Random &&
      s.transitionDurationMode == TransitionDurationMode::Fixed &&
      std::fabs(s.transitionDurationSec - 0.7f) < 0.05f &&
      s.kenBurnsMode == KenBurnsMode::Random && s.livePhotoEnabled && s.showProgressBar &&
      !s.overlay.showClock && !s.overlay.showDate && !s.overlay.showAlbum && !s.overlay.showLocation) {
    return DisplayPreset::Party;
  }
  return DisplayPreset::Custom;
}

void applyDisplayPreset(Settings& s, DisplayPreset preset) {
  switch (preset) {
    case DisplayPreset::Slideshow:
      s.slideDurationMode = SlideDurationMode::Random;
      s.slideDurationMinSec = 10;
      s.slideDurationMaxSec = 30;
      s.layoutMode = "smart-auto";
      s.fitMode = FitMode::Fill;
      s.transitionType = TransitionType::Random;
      s.transitionDurationMode = TransitionDurationMode::Fixed;
      s.transitionDurationSec = 0.9f;
      s.kenBurns = true;
      s.kenBurnsMode = KenBurnsMode::Random;
      s.livePhotoEnabled = true;
      s.showProgressBar = true;
      s.overlay = {true, true, true, true};
      break;
    case DisplayPreset::DigitalFrame:
      s.slideDurationMode = SlideDurationMode::Fixed;
      s.slideDurationSec = 60;
      s.layoutMode = "single";
      s.fitMode = FitMode::Fill;
      s.transitionType = TransitionType::Fade;
      s.transitionDurationMode = TransitionDurationMode::Fixed;
      s.transitionDurationSec = 1.5f;
      s.kenBurns = false;
      s.kenBurnsMode = KenBurnsMode::Off;
      s.livePhotoEnabled = false;
      s.showProgressBar = false;
      s.overlay = {true, false, false, false};
      break;
    case DisplayPreset::Party:
      s.slideDurationMode = SlideDurationMode::Fixed;
      s.slideDurationSec = 8;
      s.layoutMode = "smart-auto";
      s.fitMode = FitMode::Fill;
      s.transitionType = TransitionType::Random;
      s.transitionDurationMode = TransitionDurationMode::Fixed;
      s.transitionDurationSec = 0.7f;
      s.kenBurns = true;
      s.kenBurnsMode = KenBurnsMode::Random;
      s.livePhotoEnabled = true;
      s.showProgressBar = true;
      s.overlay = {false, false, false, false};
      break;
    case DisplayPreset::Custom:
      break;
  }
}

DisplayPreset cycleNextDisplayPreset(DisplayPreset current, int dir) {
  static const DisplayPreset kOrder[] = {
      DisplayPreset::Slideshow,
      DisplayPreset::DigitalFrame,
      DisplayPreset::Party};
  constexpr int kCount = 3;
  if (current == DisplayPreset::Custom) {
    return dir >= 0 ? kOrder[0] : kOrder[kCount - 1];
  }
  int idx = 0;
  for (int i = 0; i < kCount; ++i) {
    if (kOrder[i] == current) {
      idx = i;
      break;
    }
  }
  int step = dir >= 0 ? 1 : -1;
  return kOrder[((idx + step) % kCount + kCount) % kCount];
}

std::string gapSizeToLabel(GapSize gap) {
  switch (gap) {
    case GapSize::None: return "Không viền";
    case GapSize::Medium: return "Vừa";
    case GapSize::Thin: return "Mảnh";
  }
  return "Mảnh";
}

std::string performanceModeToLabel(PerformanceMode mode) {
  return mode == PerformanceMode::UltraSmooth ? "Siêu mượt" : "Cân bằng";
}

std::string musicOrderToLabel(MusicOrder order) {
  return order == MusicOrder::NameAsc ? "Theo tên bài" : "Ngẫu nhiên";
}

std::string slideDurationModeToLabel(SlideDurationMode mode) {
  return mode == SlideDurationMode::Fixed ? "Cố định" : "Ngẫu nhiên";
}

std::string fitModeToWire(FitMode mode) {
  switch (mode) {
    case FitMode::FitBlack: return "fit-black";
    case FitMode::Fill: return "fill";
    case FitMode::FitBlur: return "fit-blur";
  }
  return "fit-blur";
}

std::string gapSizeToWire(GapSize gap) {
  switch (gap) {
    case GapSize::None: return "none";
    case GapSize::Medium: return "medium";
    case GapSize::Thin: return "thin";
  }
  return "thin";
}

std::string performanceModeToWire(PerformanceMode mode) {
  return mode == PerformanceMode::UltraSmooth ? "ultra-smooth" : "balanced";
}

std::vector<std::string> toggleFolderSelection(const std::vector<std::string>& selected,
                                                 const std::string& folderPath) {
  std::vector<std::string> out;
  bool found = false;
  for (const auto& item : selected) {
    if (item == folderPath) {
      found = true;
    } else {
      out.push_back(item);
    }
  }
  if (!found && !folderPath.empty()) {
    out.push_back(folderPath);
  }
  return out;
}

void MusicQueue::setOrder(MusicOrder order) {
  if (order_ == order) return;
  std::string keepId;
  if (auto cur = current(); cur.has_value()) keepId = cur->id;
  order_ = order;
  rebuildLocked(keepId);
}

void MusicQueue::setTracks(const std::vector<MusicTrack>& tracks) {
  std::string keepId;
  if (auto cur = current(); cur.has_value()) keepId = cur->id;
  source_ = tracks;
  errorStreak_ = 0;
  rebuildLocked(keepId);
}

void MusicQueue::rebuildLocked(const std::string& keepTrackId) {
  queue_ = source_;
  if (queue_.empty()) {
    index_ = -1;
    return;
  }
  if (order_ == MusicOrder::NameAsc) {
    std::sort(queue_.begin(), queue_.end(), [](const MusicTrack& a, const MusicTrack& b) {
      return a.filename < b.filename;
    });
  } else {
    static thread_local std::mt19937 rng(std::random_device{}());
    std::shuffle(queue_.begin(), queue_.end(), rng);
  }
  index_ = 0;
  if (!keepTrackId.empty()) {
    for (size_t i = 0; i < queue_.size(); ++i) {
      if (queue_[i].id == keepTrackId) {
        index_ = static_cast<int>(i);
        break;
      }
    }
  }
}

std::optional<MusicTrack> MusicQueue::current() const {
  if (queue_.empty() || index_ < 0 || static_cast<size_t>(index_) >= queue_.size()) {
    return std::nullopt;
  }
  return queue_[static_cast<size_t>(index_)];
}

std::optional<MusicTrack> MusicQueue::next() {
  if (queue_.empty()) return std::nullopt;
  index_ = (index_ + 1) % static_cast<int>(queue_.size());
  return current();
}

std::optional<MusicTrack> MusicQueue::prev() {
  if (queue_.empty()) return std::nullopt;
  int n = static_cast<int>(queue_.size());
  index_ = ((index_ - 1) % n + n) % n;
  return current();
}

void MusicQueue::markCurrentFailed() {
  errorStreak_ += 1;
}

void MusicQueue::resetErrorStreak() {
  errorStreak_ = 0;
}

bool MusicQueue::allFailed() const {
  return queue_.empty() || errorStreak_ >= queue_.size();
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
    case TransitionType::FadeBlack:
      return "Fade qua đen";
    case TransitionType::Slide:
      return "Slide";
    case TransitionType::SlideVertical:
      return "Trượt dọc";
    case TransitionType::Push:
      return "Push";
    case TransitionType::CrossZoom:
      return "Cross-Zoom";
    case TransitionType::WipeHorizontal:
      return "Quét ngang";
    case TransitionType::WipeDiagonal:
      return "Quét chéo";
    case TransitionType::CurtainSplit:
      return "Mở rèm hai bên";
    case TransitionType::IrisCircle:
      return "Vòng tròn Iris";
    case TransitionType::Blinds:
      return "Rèm sáo";
    case TransitionType::Flip3D:
      return "Lật thẻ 3D";
    case TransitionType::Cube3D:
      return "Xoay khối 3D";
    case TransitionType::BlurDissolve:
      return "Mờ chuyển tiếp";
    case TransitionType::Cut:
      return "Cut";
    case TransitionType::Random:
      return "Ngẫu nhiên";
    case TransitionType::RandomGentle:
      return "Ngẫu nhiên êm dịu";
  }
  return "Ngẫu nhiên";
}

std::string kenBurnsModeToLabel(KenBurnsMode mode) {
  switch (mode) {
    case KenBurnsMode::Off: return "Tắt";
    case KenBurnsMode::Random: return "Ngẫu nhiên (6 hướng)";
    case KenBurnsMode::ZoomIn: return "Zoom vào";
    case KenBurnsMode::ZoomOut: return "Zoom ra";
    case KenBurnsMode::PanHorizontal: return "Lia ngang";
    case KenBurnsMode::PanVertical: return "Lia dọc";
  }
  return "Ngẫu nhiên (6 hướng)";
}

std::string kenBurnsModeToWire(KenBurnsMode mode) {
  switch (mode) {
    case KenBurnsMode::Off: return "off";
    case KenBurnsMode::Random: return "random";
    case KenBurnsMode::ZoomIn: return "zoom-in";
    case KenBurnsMode::ZoomOut: return "zoom-out";
    case KenBurnsMode::PanHorizontal: return "pan-horizontal";
    case KenBurnsMode::PanVertical: return "pan-vertical";
  }
  return "random";
}

std::string transitionDurationModeToLabel(TransitionDurationMode mode) {
  return mode == TransitionDurationMode::Random ? "Ngẫu nhiên (0,7–1,5s)" : "Cố định";
}

std::string frameUpdateModeToLabel(FrameUpdateMode mode) {
  switch (mode) {
    case FrameUpdateMode::SingleCell: return "Đổi từng ô";
    case FrameUpdateMode::Random: return "Ngẫu nhiên";
    case FrameUpdateMode::WholeFrame: return "Đổi cả khung";
  }
  return "Đổi cả khung";
}

std::string frameUpdateModeToWire(FrameUpdateMode mode) {
  switch (mode) {
    case FrameUpdateMode::SingleCell: return "single-cell";
    case FrameUpdateMode::Random: return "random";
    case FrameUpdateMode::WholeFrame: return "whole-frame";
  }
  return "whole-frame";
}

std::string smartAutoBalanceToLabel(SmartAutoBalance balance) {
  switch (balance) {
    case SmartAutoBalance::CollageFirst: return "Ưu tiên ghép nhiều ảnh";
    case SmartAutoBalance::SingleFirst: return "Ưu tiên 1 ảnh lớn";
    case SmartAutoBalance::Balanced: return "Cân bằng";
  }
  return "Cân bằng";
}

std::string smartAutoBalanceToWire(SmartAutoBalance balance) {
  switch (balance) {
    case SmartAutoBalance::CollageFirst: return "collage-first";
    case SmartAutoBalance::SingleFirst: return "single-first";
    case SmartAutoBalance::Balanced: return "balanced";
  }
  return "balanced";
}

std::string layoutModeToWire(const std::string& mode) {
  return mode;
}

std::string transitionTypeToWire(TransitionType type) {
  switch (type) {
    case TransitionType::Fade:
      return "fade";
    case TransitionType::FadeBlack:
      return "fade-black";
    case TransitionType::Slide:
      return "slide";
    case TransitionType::SlideVertical:
      return "slide-vertical";
    case TransitionType::Push:
      return "push";
    case TransitionType::CrossZoom:
      return "cross-zoom";
    case TransitionType::WipeHorizontal:
      return "wipe-horizontal";
    case TransitionType::WipeDiagonal:
      return "wipe-diagonal";
    case TransitionType::CurtainSplit:
      return "curtain-split";
    case TransitionType::IrisCircle:
      return "iris-circle";
    case TransitionType::Blinds:
      return "blinds";
    case TransitionType::Flip3D:
      return "flip-3d";
    case TransitionType::Cube3D:
      return "cube-3d";
    case TransitionType::BlurDissolve:
      return "blur-dissolve";
    case TransitionType::Cut:
      return "cut";
    case TransitionType::Random:
      return "random";
    case TransitionType::RandomGentle:
      return "random-gentle";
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

void CollageSwapPlanner::reset() {
  lastSwappedCell_ = -1;
  consecutiveSwaps_ = 0;
  hasPeeked_ = false;
  peekedSig_.clear();
}

std::string CollageSwapPlanner::buildSig(const PlannedFrame& currentFrame,
                                         FrameUpdateMode frameUpdateMode,
                                         const std::string& layoutMode) {
  std::string sig = currentFrame.layout + "|" +
                    std::to_string(static_cast<int>(frameUpdateMode)) + "|" + layoutMode + "|";
  for (const auto& p : currentFrame.photos) {
    sig += p.id + ",";
  }
  return sig;
}

CollageSwapPlanner::ComputedStep CollageSwapPlanner::computeStep(
    const PlannedFrame& currentFrame,
    const std::vector<PhotoItem>& pool,
    FrameUpdateMode frameUpdateMode,
    const std::string& layoutMode,
    const std::function<double()>& rng) const {
  ComputedStep out;
  out.nextLastSwappedCell = lastSwappedCell_;
  out.nextConsecutiveSwaps = 0;
  out.nextPoolCursor = poolCursor_;

  const size_t cellCount = currentFrame.photos.size();
  if (cellCount < 2 || frameUpdateMode == FrameUpdateMode::WholeFrame || pool.size() <= cellCount) {
    return out;
  }

  const bool isMixed = (layoutMode == "smart-auto" || layoutMode == "mix");
  if (isMixed && consecutiveSwaps_ >= cellCount) {
    return out;
  }

  if (frameUpdateMode == FrameUpdateMode::Random && sampleUnitRng(rng) >= 0.6) {
    return out;
  }

  std::vector<int> slots;
  for (size_t i = 0; i < cellCount; ++i) {
    if (static_cast<int>(i) != lastSwappedCell_ || cellCount == 1) {
      slots.push_back(static_cast<int>(i));
    }
  }
  size_t pickSlot = std::min(
      slots.size() - 1,
      static_cast<size_t>(std::floor(sampleUnitRng(rng) * static_cast<double>(slots.size()))));
  int cellIdx = slots[pickSlot];

  auto isVisible = [&](const std::string& id) -> bool {
    for (const auto& p : currentFrame.photos) {
      if (p.id == id) return true;
    }
    return false;
  };

  bool preferPortrait = (currentFrame.layout == "pair" || currentFrame.layout == "trio-cols" ||
                         (currentFrame.layout == "trio" && cellIdx > 0));
  bool curPortrait = (currentFrame.photos[static_cast<size_t>(cellIdx)].height >
                      currentFrame.photos[static_cast<size_t>(cellIdx)].width);
  bool wantPortrait = preferPortrait ? true : curPortrait;

  int chosenIdx = -1;
  int fallbackIdx = -1;
  size_t nextCursor = poolCursor_;
  const size_t len = pool.size();
  for (size_t off = 0; off < len; ++off) {
    size_t idx = (poolCursor_ + off) % len;
    if (isVisible(pool[idx].id)) continue;
    if (fallbackIdx < 0) fallbackIdx = static_cast<int>(idx);
    bool candPortrait = (pool[idx].height > pool[idx].width);
    if (candPortrait == wantPortrait) {
      chosenIdx = static_cast<int>(idx);
      nextCursor = (idx + 1) % len;
      break;
    }
  }
  if (chosenIdx < 0 && fallbackIdx >= 0) {
    chosenIdx = fallbackIdx;
    nextCursor = (static_cast<size_t>(fallbackIdx) + 1) % len;
  }
  if (chosenIdx < 0) {
    out.nextPoolCursor = nextCursor;
    return out;
  }

  out.result.isSwap = true;
  out.result.cellIndex = cellIdx;
  out.result.nextFrame = currentFrame;
  out.result.nextFrame.photos[static_cast<size_t>(cellIdx)] = pool[static_cast<size_t>(chosenIdx)];
  out.nextLastSwappedCell = cellIdx;
  out.nextConsecutiveSwaps = consecutiveSwaps_ + 1;
  out.nextPoolCursor = nextCursor;
  return out;
}

SwapStepResult CollageSwapPlanner::peekNextStep(const PlannedFrame& currentFrame,
                                                const std::vector<PhotoItem>& pool,
                                                FrameUpdateMode frameUpdateMode,
                                                const std::string& layoutMode,
                                                const std::function<double()>& rng) {
  std::string sig = buildSig(currentFrame, frameUpdateMode, layoutMode);
  if (hasPeeked_ && peekedSig_ == sig) {
    return peekedStep_.result;
  }
  peekedStep_ = computeStep(currentFrame, pool, frameUpdateMode, layoutMode, rng);
  peekedSig_ = std::move(sig);
  hasPeeked_ = true;
  return peekedStep_.result;
}

SwapStepResult CollageSwapPlanner::planNextStep(const PlannedFrame& currentFrame,
                                                const std::vector<PhotoItem>& pool,
                                                FrameUpdateMode frameUpdateMode,
                                                const std::string& layoutMode,
                                                const std::function<double()>& rng) {
  std::string sig = buildSig(currentFrame, frameUpdateMode, layoutMode);
  ComputedStep chosen;
  if (hasPeeked_ && peekedSig_ == sig) {
    chosen = peekedStep_;
    hasPeeked_ = false;
    peekedSig_.clear();
  } else {
    hasPeeked_ = false;
    peekedSig_.clear();
    chosen = computeStep(currentFrame, pool, frameUpdateMode, layoutMode, rng);
  }
  lastSwappedCell_ = chosen.nextLastSwappedCell;
  consecutiveSwaps_ = chosen.nextConsecutiveSwaps;
  poolCursor_ = chosen.nextPoolCursor;
  return chosen.result;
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

PlaybackTimerStep stepAutoSlideTimer(float elapsedSec,
                                     float durationSec,
                                     float dt,
                                     bool paused,
                                     bool hasCurrentFrame,
                                     bool sourceDisconnected,
                                     bool hasPendingLoad) {
  if (paused || !hasCurrentFrame || sourceDisconnected) {
    return {elapsedSec, false};
  }
  const float safeDuration = std::max(0.0f, durationSec);
  if (hasPendingLoad) {
    return {safeDuration > 0.0f ? std::min(elapsedSec, safeDuration) : elapsedSec, false};
  }
  float next = elapsedSec + std::max(0.0f, dt);
  if (safeDuration > 0.0f && next >= safeDuration) {
    return {safeDuration, true};
  }
  return {next, false};
}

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
        std::string a = p.album;
        size_t s = 0;
        while (s < a.size() && (a[s] == ' ' || a[s] == '\t' || a[s] == '\r' || a[s] == '\n')) s++;
        size_t e = a.size();
        while (e > s && (a[e - 1] == ' ' || a[e - 1] == '\t' || a[e - 1] == '\r' || a[e - 1] == '\n')) e--;
        a = a.substr(s, e - s);
        std::string lower = a;
        std::transform(lower.begin(), lower.end(), lower.begin(), [](unsigned char c) {
          return static_cast<char>(c >= 'A' && c <= 'Z' ? (c - 'A' + 'a') : c);
        });
        if (!a.empty() && lower != "root") {
          pushUnique(albums, a);
        }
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

bool isBackKeyCode(int sym, int scancode) {
  // SDL_SCANCODE_WEBOS_BACK = 482, SDLK_AC_BACK = 1073742094 (0x4000010E),
  // Escape = 27, Backspace = 8, webOS DOM back = 461, Linux KEY_BACK = 158, XF86Back = 0x1008FF26
  return scancode == 482 || sym == (482 | (1 << 30)) ||
         sym == 1073742094 || sym == 27 || sym == 8 ||
         sym == 461 || scancode == 461 ||
         scancode == 158 || sym == 0x1008FF26;
}

bool isExitKeyCode(int sym, int scancode) {
  // SDL_SCANCODE_WEBOS_EXIT = 505
  return scancode == 505 || sym == (505 | (1 << 30));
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
