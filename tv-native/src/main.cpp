#include <SDL.h>
#include "gl_compat.hpp"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <mutex>
#include <random>
#include <string>
#include <thread>
#include <vector>

#include "audio_player.hpp"
#include "config_store.hpp"
#include "gl_renderer.hpp"
#include "image_loader.hpp"
#include "models.hpp"
#include "net.hpp"
#include "settings_panel.hpp"
#include "text_renderer.hpp"

namespace {

using namespace lgs;

enum class AppMode { Setup, Playing, QuickBar, SettingsPanel, QrModal, ExitConfirm, ResetConfirm };

static std::atomic<bool> gSignalQuit{false};

void handleTerminationSignal(int) {
  gSignalQuit.store(true);
}

std::string buildFrameKey(const PlannedFrame& f, const Settings& s) {
  std::string key = f.layout + "|" + std::to_string(f.cellMaxResolution) + "|" +
                    std::to_string(static_cast<int>(s.fitMode)) + "|";
  for (const auto& p : f.photos) {
    key += p.id + ",";
  }
  return key;
}

bool hitTest(const Rect& r, float mx, float my) {
  return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
}

std::string resolveFontPath(const char* argv0) {
  std::vector<std::string> candidates;
  if (argv0) {
    std::string p(argv0);
    auto slash = p.rfind('/');
    if (slash != std::string::npos) {
      candidates.push_back(p.substr(0, slash) + "/assets/font.ttf");
    }
  }
  candidates.push_back("./assets/font.ttf");
  candidates.push_back("assets/font.ttf");
  candidates.push_back("tv-native/assets/font.ttf");
  candidates.push_back("../../assets/font.ttf");
  for (const auto& c : candidates) {
    FILE* f = std::fopen(c.c_str(), "rb");
    if (f) {
      std::fclose(f);
      return c;
    }
  }
  return "assets/font.ttf";
}

bool isBackKey(const SDL_Keysym& ks) {
  return isBackKeyCode(static_cast<int>(ks.sym), static_cast<int>(ks.scancode));
}

bool isExitKey(const SDL_Keysym& ks) {
  return isExitKeyCode(static_cast<int>(ks.sym), static_cast<int>(ks.scancode));
}

bool isPlayPauseKey(const SDL_Keysym& ks) {
  return ks.sym == SDLK_SPACE || ks.sym == SDLK_AUDIOPLAY || ks.sym == SDLK_PAUSE;
}

}  // namespace

int main(int argc, char* argv[]) {
  std::string cliServerOverride;
#ifdef __APPLE__
  if (const char* envUrl = std::getenv("LGS_SERVER_URL")) {
    cliServerOverride = normalizeServerUrl(envUrl);
  }
  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--server" && i + 1 < argc) {
      cliServerOverride = normalizeServerUrl(argv[++i]);
    } else if (arg.rfind("--server=", 0) == 0) {
      cliServerOverride = normalizeServerUrl(arg.substr(9));
    }
  }
#endif
#ifdef __linux__
  if (!std::getenv("SDL_VIDEODRIVER")) {
    SDL_setenv("SDL_VIDEODRIVER", "wayland", 0);
  }
  SDL_SetHint("SDL_WEBOS_ACCESS_POLICY_KEYS_BACK", "true");
  SDL_SetHint("SDL_WEBOS_REGISTER_APP", "true");
#endif
  std::signal(SIGTERM, handleTerminationSignal);
  std::signal(SIGINT, handleTerminationSignal);
  std::signal(SIGHUP, handleTerminationSignal);
  SDL_SetHint(SDL_HINT_VIDEO_MINIMIZE_ON_FOCUS_LOSS, "0");

  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_EVENTS) != 0) {
    std::fprintf(stderr, "SDL_Init failed: %s\n", SDL_GetError());
    return 1;
  }

  SDL_DisableScreenSaver();
#ifdef __APPLE__
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_COMPATIBILITY);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 2);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 1);
  SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);

  int winW = 960;
  int winH = 540;
  SDL_Window* window = SDL_CreateWindow(
      "LG Slideshow — TV Simulator (macOS)",
      SDL_WINDOWPOS_CENTERED,
      SDL_WINDOWPOS_CENTERED,
      winW,
      winH,
      SDL_WINDOW_OPENGL | SDL_WINDOW_SHOWN | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI);
#else
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_ES);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 2);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 0);
  SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);

  int winW = 1920;
  int winH = 1080;
  SDL_DisplayMode dm{};
  if (SDL_GetCurrentDisplayMode(0, &dm) == 0 && dm.w > 0 && dm.h > 0) {
    winW = dm.w;
    winH = dm.h;
  }

  SDL_Window* window = SDL_CreateWindow(
      "LG Slideshow",
      SDL_WINDOWPOS_UNDEFINED,
      SDL_WINDOWPOS_UNDEFINED,
      winW,
      winH,
      SDL_WINDOW_OPENGL | SDL_WINDOW_FULLSCREEN | SDL_WINDOW_SHOWN);
#endif
  if (!window) {
    std::fprintf(stderr, "SDL_CreateWindow failed: %s\n", SDL_GetError());
    SDL_Quit();
    return 1;
  }

  SDL_GLContext glCtx = SDL_GL_CreateContext(window);
  if (!glCtx) {
    std::fprintf(stderr, "SDL_GL_CreateContext failed: %s\n", SDL_GetError());
    SDL_DestroyWindow(window);
    SDL_Quit();
    return 1;
  }
  SDL_GL_SetSwapInterval(1);  // VSync 60fps

  int drawW = winW;
  int drawH = winH;
  SDL_GetWindowSize(window, &winW, &winH);
  SDL_GL_GetDrawableSize(window, &drawW, &drawH);
#ifdef __APPLE__
  // On 1x non-Retina displays, bump logical window size to 1280x720 for comfortable viewing
  if (drawW < 1600) {
    SDL_SetWindowSize(window, 1280, 720);
    SDL_SetWindowPosition(window, SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED);
    SDL_GetWindowSize(window, &winW, &winH);
    SDL_GL_GetDrawableSize(window, &drawW, &drawH);
  }
  bool simFullscreen = false;
#endif

  GlRenderer renderer;
  if (!renderer.init(drawW, drawH)) {
    std::fprintf(stderr, "GlRenderer init failed\n");
    SDL_GL_DeleteContext(glCtx);
    SDL_DestroyWindow(window);
    SDL_Quit();
    return 1;
  }

  TextRenderer text;
  if (!text.init(resolveFontPath(argc > 0 ? argv[0] : nullptr), 34.0f)) {
    std::fprintf(stderr, "Warning: could not load Vietnamese font\n");
  }

  std::string appDir;
  if (argc > 0 && argv[0]) {
    std::string p(argv[0]);
    auto slash = p.rfind('/');
    if (slash != std::string::npos) appDir = p.substr(0, slash);
  }
  ConfigStore configStore(defaultConfigFilePath(appDir));
  std::string serverUrl = cliServerOverride.empty() ? configStore.loadServerUrl() : cliServerOverride;
#ifdef __APPLE__
  const std::string deviceId = configStore.loadOrCreateDeviceId("mac");
  const std::string deviceName = configStore.loadDeviceName("macOS Simulator");
#else
  const std::string deviceId = configStore.loadOrCreateDeviceId("lgtv");
  const std::string deviceName = configStore.loadDeviceName("LG TV");
#endif
  const std::string deviceQuery =
      "deviceId=" + urlEncode(deviceId) + "&deviceName=" + urlEncode(deviceName);
  auto nowEpochMs = []() -> int64_t {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
               std::chrono::system_clock::now().time_since_epoch())
        .count();
  };

  LocalSettingsSnapshot localSnap = configStore.loadLocalSettings();
  Settings settings = localSnap.hasLocal ? localSnap.settings : Settings{};
  bool hasLocalSettings = localSnap.hasLocal;
  int64_t localSettingsUpdatedAt = localSnap.updatedAt;
  std::vector<PlannedFrame> frames;
  int frameIndex = -1;
  FrameHistory history(200);
  PlannedFrame currentFrame;
  bool hasCurrentFrame = false;
  std::string pendingFrameKey;
  PlannedFrame pendingFrame;
  bool hasPendingFrame = false;
  bool pendingImmediate = false;
  bool pendingFrameRetried = false;
  int consecutiveLoadFailures = 0;
  float pendingWaitSec = 0.0f;

  CollageSwapPlanner swapPlanner;
  bool hasLastTransition = false;
  TransitionType lastResolvedTransition = TransitionType::Fade;
  int lastKbVariant = -1;
  bool hasPendingSwap = false;
  std::string pendingSwapKey;
  size_t pendingSwapCellIdx = 0;
  PlannedFrame pendingSwapFrame;
  bool pendingSwapImmediate = false;

  SourceStatus sourceStatus;
  std::string toastMsg;
  bool toastWarning = false;
  float toastRemainSec = 0.0f;
  bool toastSticky = false;
  bool startupHintShown = false;

  bool manualPaused = false;
  bool appBackgrounded = false;
  bool overlayForceHidden = false;
  float slideElapsedSec = 0.0f;
  float currentFrameDurationSec = 10.0f;
  int shiftStep = 0;
  float shiftElapsedSec = 0.0f;
  float floatingRemainSec = 0.0f;
  int floatingHover = -1;
  float spinnerAngle = 0.0f;

  AppMode mode = AppMode::Playing;
  int quickBarFocus = 0;
  int exitFocus = 0;
  int resetFocus = 0;
  int keypadFocus = 15;
  KeypadState keypad;
  std::string setupStatus = "Nhập IP:port của Raspberry Pi hoặc bấm Dò LAN";
  std::atomic<bool> discovering{false};
  std::mutex discoveryMutex;
  std::string discoveredUrl;
  bool discoveryFinished = false;
  std::thread discoveryThread;

  GLuint qrTex = 0;
  std::string qrUrl;

  ImageLoader loader;
  loader.start();

  AudioPlayer audio;
  audio.init();
  audio.applySettings(settings.music);
  currentFrameDurationSec = static_cast<float>(resolveSlideDurationSec(settings));
  renderer.applyLiveSettings(settings, currentFrameDurationSec);

  SseClient sse;
  std::mutex sseMutex;
  std::vector<std::pair<std::string, std::string>> sseEvents;
  std::atomic<bool> sseConnected{false};
  std::atomic<bool> needReloadSlides{false};
  std::atomic<bool> needReloadAll{false};
  std::atomic<bool> needReloadSlidesOnly{false};
  std::atomic<bool> needReloadMusic{false};
  std::atomic<bool> needReshuffle{false};
  std::atomic<uint64_t> settingsWriteSeq{0};
  std::atomic<int> settingsWritesInFlight{0};
  std::mutex settingsPutMutex;
  std::mutex dataMutex;
  SlidesResponse fetchedSlides;
  bool hasFetchedSlides = false;
  Settings fetchedSettings;
  int64_t fetchedSettingsUpdatedAt = 0;
  bool hasFetchedSettings = false;
  std::vector<FolderInfo> folders;
  std::vector<FolderInfo> fetchedFolders;
  bool hasFetchedFolders = false;
  std::vector<MusicTrack> fetchedMusic;
  bool hasFetchedMusic = false;
  std::atomic<bool> fetching{false};
  std::thread fetchThread;
  std::atomic<bool> fetchingMusic{false};
  std::thread musicThread;
  std::vector<std::string> pendingLiveKeys;
  SettingsPanelState settingsPanel;
  SettingsHitTargets settingsHits;

  auto showToast = [&](const std::string& msg, bool warning, bool sticky, float sec = 4.5f) {
    toastMsg = msg;
    toastWarning = warning;
    toastSticky = sticky;
    toastRemainSec = sticky ? 99999.0f : sec;
  };

  auto clearToast = [&]() {
    toastMsg.clear();
    toastSticky = false;
    toastRemainSec = 0.0f;
  };

  auto startDiscovery = [&]() {
    if (discovering) return;
    if (discoveryThread.joinable()) discoveryThread.join();
    discovering = true;
    {
      std::lock_guard<std::mutex> lock(discoveryMutex);
      discoveredUrl.clear();
      discoveryFinished = false;
    }
    discoveryThread = std::thread([&]() {
      std::string found = discoverLanServer(2500, 41234);
      std::lock_guard<std::mutex> lock(discoveryMutex);
      discoveredUrl = found;
      discoveryFinished = true;
      discovering = false;
    });
  };

  auto kickFetchMusic = [&]() {
    if (serverUrl.empty() || fetchingMusic) return;
    if (musicThread.joinable()) musicThread.join();
    fetchingMusic = true;
    const std::string base = serverUrl;
    musicThread = std::thread([&, base]() {
      auto mResp = httpGet(base + "/api/music", 5000);
      if (mResp.ok()) {
        std::string body(mResp.body.begin(), mResp.body.end());
        auto parsed = parseMusicListJson(body);
        std::lock_guard<std::mutex> lock(dataMutex);
        fetchedMusic = std::move(parsed);
        hasFetchedMusic = true;
      }
      fetchingMusic = false;
    });
  };

  auto kickFetchAll = [&](bool reshuffleOnly) {
    if (serverUrl.empty() || fetching) return;
    if (fetchThread.joinable()) fetchThread.join();
    fetching = true;
    const std::string base = serverUrl;
    fetchThread = std::thread([&, base, reshuffleOnly]() {
      if (!reshuffleOnly) {
        auto sResp = httpGet(base + "/api/settings?" + deviceQuery, 5000);
        if (sResp.ok() && shouldAcceptRemoteSettings(settingsWritesInFlight.load())) {
          std::string body(sResp.body.begin(), sResp.body.end());
          Settings baseSettings;
          {
            std::lock_guard<std::mutex> lock(dataMutex);
            baseSettings = settings;
          }
          auto env = parseSettingsEnvelope(body, baseSettings);
          std::lock_guard<std::mutex> lock(dataMutex);
          fetchedSettings = env.settings;
          fetchedSettingsUpdatedAt = env.updatedAt;
          hasFetchedSettings = true;
        }
      }
      const std::string q = reshuffleOnly ? ("?" + deviceQuery + "&reshuffle=1") : ("?" + deviceQuery);
      auto slResp = httpGet(base + "/api/slides" + q, 8000);
      if (slResp.ok()) {
        std::string body(slResp.body.begin(), slResp.body.end());
        auto parsed = parseSlidesJson(body);
        std::lock_guard<std::mutex> lock(dataMutex);
        fetchedSlides = std::move(parsed);
        hasFetchedSlides = true;
      }
      if (!reshuffleOnly) {
        auto fResp = httpGet(base + "/api/folders", 5000);
        if (fResp.ok()) {
          std::string body(fResp.body.begin(), fResp.body.end());
          auto parsed = parseFoldersJson(body);
          std::lock_guard<std::mutex> lock(dataMutex);
          fetchedFolders = std::move(parsed);
          hasFetchedFolders = true;
        }
        auto mResp = httpGet(base + "/api/music", 5000);
        if (mResp.ok()) {
          std::string body(mResp.body.begin(), mResp.body.end());
          auto parsed = parseMusicListJson(body);
          std::lock_guard<std::mutex> lock(dataMutex);
          fetchedMusic = std::move(parsed);
          hasFetchedMusic = true;
        }
      }
      fetching = false;
    });
  };

  auto kickFetchSlidesOnly = [&](bool reshuffleOnly) {
    if (serverUrl.empty() || fetching.exchange(true)) return;
    if (fetchThread.joinable()) fetchThread.join();
    const std::string base = serverUrl;
    fetchThread = std::thread([&, base, reshuffleOnly]() {
      const std::string q = reshuffleOnly ? ("?" + deviceQuery + "&reshuffle=1") : ("?" + deviceQuery);
      auto slResp = httpGet(base + "/api/slides" + q, 8000);
      if (slResp.ok()) {
        std::string body(slResp.body.begin(), slResp.body.end());
        auto parsed = parseSlidesJson(body);
        std::lock_guard<std::mutex> lock(dataMutex);
        fetchedSlides = std::move(parsed);
        hasFetchedSlides = true;
      }
      fetching = false;
    });
  };

  auto connectSession = [&](const std::string& url) {
    serverUrl = url;
    configStore.saveServerUrl(url);
    audio.setServerUrl(url);
    if (qrTex) {
      glDeleteTextures(1, &qrTex);
      qrTex = 0;
    }
    qrUrl = serverUrl + "/config?device=" + urlEncode(deviceId);
    qrTex = TextRenderer::buildQrTexture(qrUrl, 8);
    mode = AppMode::Playing;
    clearToast();
    loader.clearQueue();
    pendingLiveKeys.clear();
    sse.start(
        serverUrl + "/api/events?" + deviceQuery,
        [&](const std::string& ev, const std::string& data) {
          std::lock_guard<std::mutex> lock(sseMutex);
          sseEvents.emplace_back(ev, data);
        },
        [&](bool connected) {
          sseConnected = connected;
          if (connected) {
            needReloadAll = true;
          }
        });
    kickFetchAll(false);
  };

  auto queueFrameToShow = [&](const PlannedFrame& f, bool immediate) {
    hasPendingSwap = false;
    std::string key = buildFrameKey(f, settings);
    pendingFrame = f;
    pendingFrameKey = key;
    hasPendingFrame = true;
    pendingImmediate = immediate;
    pendingFrameRetried = false;
    pendingWaitSec = 0.0f;
    loader.requestFrame(key, serverUrl, f, settings.fitMode, true);
  };

  auto preloadNext = [&]() {
    if (frames.empty() || serverUrl.empty()) return;
    // 1. Predictively preload next single-cell swap when frame has >= 2 cells
    if (hasCurrentFrame && currentFrame.photos.size() >= 2 &&
        settings.frameUpdateMode != FrameUpdateMode::WholeFrame) {
      std::vector<PhotoItem> pool;
      for (const auto& fr : frames) {
        for (const auto& p : fr.photos) pool.push_back(p);
      }
      auto sw = swapPlanner.peekNextStep(
          currentFrame, pool, settings.frameUpdateMode, settings.layoutMode);
      if (sw.isSwap && sw.cellIndex >= 0 &&
          static_cast<size_t>(sw.cellIndex) < sw.nextFrame.photos.size()) {
        const auto& photo = sw.nextFrame.photos[static_cast<size_t>(sw.cellIndex)];
        int res = sw.nextFrame.cellMaxResolution > 0 ? sw.nextFrame.cellMaxResolution : 1280;
        std::string swapKey = "swap|" + photo.id + "|" + std::to_string(res) + "|" +
                              std::to_string(static_cast<int>(settings.fitMode));
        loader.requestSingleCell(swapKey, serverUrl, photo, res, settings.fitMode, false);
      }
    }
    // 2. Preload next 3 whole frames at low priority
    const int totalFrames = static_cast<int>(frames.size());
    for (int offset = 1; offset <= 3 && offset < totalFrames; ++offset) {
      int nextIdx = (frameIndex + offset) % totalFrames;
      const auto& next = frames[static_cast<size_t>(nextIdx)];
      std::string key = buildFrameKey(next, settings);
      loader.requestFrame(key, serverUrl, next, settings.fitMode, false);
    }
  };

  auto showNext = [&](bool fromRemote) {
    if (frames.empty()) return;
    bool immediate = fromRemote && (renderer.isTransitioning() || hasPendingFrame || hasPendingSwap);
    auto fromHist = history.forward();
    if (fromHist.has_value()) {
      swapPlanner.reset();
      queueFrameToShow(*fromHist, immediate);
      return;
    }

    if (hasCurrentFrame && currentFrame.photos.size() >= 2 &&
        settings.frameUpdateMode != FrameUpdateMode::WholeFrame && !serverUrl.empty()) {
      std::vector<PhotoItem> pool;
      for (const auto& fr : frames) {
        for (const auto& p : fr.photos) pool.push_back(p);
      }
      auto sw = swapPlanner.planNextStep(
          currentFrame, pool, settings.frameUpdateMode, settings.layoutMode);
      if (sw.isSwap && sw.cellIndex >= 0 &&
          static_cast<size_t>(sw.cellIndex) < currentFrame.photos.size()) {
        hasPendingFrame = false;
        size_t cIdx = static_cast<size_t>(sw.cellIndex);
        const auto& photo = sw.nextFrame.photos[cIdx];
        int res = sw.nextFrame.cellMaxResolution > 0 ? sw.nextFrame.cellMaxResolution : 1280;
        pendingSwapKey = "swap|" + photo.id + "|" + std::to_string(res) + "|" +
                         std::to_string(static_cast<int>(settings.fitMode));
        pendingSwapCellIdx = cIdx;
        pendingSwapFrame = sw.nextFrame;
        pendingSwapImmediate = immediate;
        hasPendingSwap = true;
        pendingWaitSec = 0.0f;
        history.push(sw.nextFrame);
        loader.requestSingleCell(pendingSwapKey, serverUrl, photo, res, settings.fitMode, true);
        return;
      }
    }

    swapPlanner.reset();
    int nextIdx = frameIndex + 1;
    if (nextIdx >= static_cast<int>(frames.size())) {
      if (settings.sortOrder == "random") {
        needReshuffle = true;
      }
      frameIndex = 0;
    } else {
      frameIndex = nextIdx;
    }
    const auto& next = frames[static_cast<size_t>(frameIndex)];
    history.push(next);
    queueFrameToShow(next, immediate);
  };

  auto showPrev = [&](bool fromRemote) {
    auto prev = history.back();
    if (!prev.has_value()) return;
    swapPlanner.reset();
    bool immediate = fromRemote && (renderer.isTransitioning() || hasPendingFrame || hasPendingSwap);
    queueFrameToShow(*prev, immediate);
  };

  auto syncLiveDisplaySettings = [&](const Settings& prev) {
    bool durationChanged =
        prev.slideDurationMode != settings.slideDurationMode ||
        prev.slideDurationSec != settings.slideDurationSec ||
        prev.slideDurationMinSec != settings.slideDurationMinSec ||
        prev.slideDurationMaxSec != settings.slideDurationMaxSec;
    if (durationChanged) {
      currentFrameDurationSec = static_cast<float>(resolveSlideDurationSec(settings));
      slideElapsedSec = 0.0f;
    }
    renderer.applyLiveSettings(settings, currentFrameDurationSec);
    if (hasCurrentFrame && !needReloadSlides && renderer.currentNeedsBlur()) {
      queueFrameToShow(currentFrame, true);
    }
  };

  auto sendSettingsPutAsync = [&](const std::string& body, bool reloadSlidesAfter) {
    const std::string url = serverUrl + "/api/settings?" + deviceQuery;
    const uint64_t mySeq = ++settingsWriteSeq;
    settingsWritesInFlight.fetch_add(1);
    std::thread([&, url, body, mySeq, reloadSlidesAfter]() {
      {
        std::lock_guard<std::mutex> lock(settingsPutMutex);
        httpPutJson(url, body, 4000);
      }
      if (reloadSlidesAfter && mySeq == settingsWriteSeq.load()) {
        needReloadSlidesOnly = true;
      }
      settingsWritesInFlight.fetch_sub(1);
    }).detach();
  };

  auto persistSettingsAsync = [&](const Settings& nextSettings, bool reloadSlidesAfter = false) {
    Settings prev = settings;
    settings = nextSettings;
    hasLocalSettings = true;
    localSettingsUpdatedAt = nowEpochMs();
    configStore.saveLocalSettings(settings, localSettingsUpdatedAt);
    syncLiveDisplaySettings(prev);
    sendSettingsPutAsync(
        serializeSettingsPatch(settings, localSettingsUpdatedAt, deviceId, deviceName),
        reloadSlidesAfter);
  };

  Settings settingsBeforePanel;
  bool panelSnapshotValid = false;
  auto applySettingsAction = [&](const SettingsAction& act) {
    if (act.settingsChanged) {
      Settings prev = panelSnapshotValid ? settingsBeforePanel : settings;
      hasLocalSettings = true;
      localSettingsUpdatedAt = nowEpochMs();
      configStore.saveLocalSettings(settings, localSettingsUpdatedAt);
      audio.applySettings(settings.music);
      syncLiveDisplaySettings(prev);
      sendSettingsPutAsync(
          serializeSettingsPatch(settings, localSettingsUpdatedAt, deviceId, deviceName),
          act.requiresSlidesReload);
      settingsBeforePanel = settings;
      panelSnapshotValid = true;
    } else if (act.requiresSlidesReload) {
      needReloadSlidesOnly = true;
    }
    if (act.musicCommand == "next") {
      audio.commandNext();
      showToast("Chuyển sang bài tiếp theo", false, false, 2.0f);
    } else if (act.musicCommand == "prev") {
      audio.commandPrev();
      showToast("Quay lại bài trước", false, false, 2.0f);
    }
    if (act.openQr) {
      mode = AppMode::QrModal;
    } else if (act.openServerSetup) {
      mode = AppMode::Setup;
      keypad.setValue(serverUrl);
      keypadFocus = 15;
    } else if (act.requestResetDefaults) {
      resetFocus = 0;
      mode = AppMode::ResetConfirm;
    } else if (act.closePanel) {
      mode = AppMode::Playing;
    }
  };

  auto performResetDefaults = [&]() {
    Settings prev = settings;
    settings = Settings{};
    hasLocalSettings = true;
    localSettingsUpdatedAt = nowEpochMs();
    configStore.saveLocalSettings(settings, localSettingsUpdatedAt);
    settingsBeforePanel = settings;
    panelSnapshotValid = true;
    audio.applySettings(settings.music);
    syncLiveDisplaySettings(prev);
    settingsPanel.open();
    mode = AppMode::SettingsPanel;
    showToast("Đã khôi phục cấu hình mặc định", false, false, 3.0f);
    if (!serverUrl.empty()) {
      const std::string resetUrl = serverUrl + "/api/settings/reset?" + deviceQuery;
      const std::string putUrl = serverUrl + "/api/settings?" + deviceQuery;
      const std::string body =
          serializeSettingsPatch(settings, localSettingsUpdatedAt, deviceId, deviceName);
      const uint64_t mySeq = ++settingsWriteSeq;
      settingsWritesInFlight.fetch_add(1);
      std::thread([&, resetUrl, putUrl, body, mySeq]() {
        {
          std::lock_guard<std::mutex> lock(settingsPutMutex);
          auto resp = httpPostJson(resetUrl, body, 4000);
          if (resp.statusCode == 404 || resp.statusCode == 405) {
            httpPutJson(putUrl, body, 4000);
          }
        }
        if (mySeq == settingsWriteSeq.load()) {
          needReloadSlidesOnly = true;
        }
        settingsWritesInFlight.fetch_sub(1);
      }).detach();
    }
  };

  auto activateQuickBarItem = [&](int idx) {
    switch (idx) {
      case 0:
        manualPaused = !manualPaused;
        showToast(manualPaused ? "Đã tạm dừng" : "Tiếp tục trình chiếu", false, false, 2.5f);
        break;
      case 1:
        settingsBeforePanel = settings;
        panelSnapshotValid = true;
        settingsPanel.open();
        mode = AppMode::SettingsPanel;
        break;
      case 2: {
        Settings next = settings;
        next.layoutMode = cycleNextLayout(settings.layoutMode);
        persistSettingsAsync(next, true);
        break;
      }
      case 3: {
        Settings next = settings;
        std::string prevLayout = settings.layoutMode;
        DisplayPreset nextPreset = cycleNextDisplayPreset(detectDisplayPreset(settings), 1);
        applyDisplayPreset(next, nextPreset);
        persistSettingsAsync(next, next.layoutMode != prevLayout);
        showToast("Chế độ: " + displayPresetToLabel(nextPreset), false, false, 2.5f);
        break;
      }
      case 4: {
        Settings next = settings;
        next.transitionType = cycleNextTransition(settings.transitionType);
        persistSettingsAsync(next);
        break;
      }
      case 5: {
        Settings next = settings;
        next.livePhotoEnabled = !settings.livePhotoEnabled;
        persistSettingsAsync(next);
        break;
      }
      case 6: {
        Settings next = settings;
        next.music.enabled = !settings.music.enabled;
        audio.applySettings(next.music);
        persistSettingsAsync(next);
        break;
      }
      case 7: {
        Settings next = settings;
        int v = settings.music.volume;
        int nextVol = (v < 20) ? 20 : (v < 40) ? 40 : (v < 60) ? 60 : (v < 80) ? 80 : (v < 100) ? 100 : 0;
        next.music.volume = nextVol;
        audio.applySettings(next.music);
        persistSettingsAsync(next);
        break;
      }
      case 8:
        audio.commandNext();
        showToast("Chuyển sang bài tiếp theo", false, false, 2.0f);
        break;
      case 9:
        mode = AppMode::QrModal;
        break;
      case 10:
        mode = AppMode::Setup;
        keypad.setValue(serverUrl);
        keypadFocus = 15;
        break;
      case 11:
        mode = AppMode::ExitConfirm;
        exitFocus = 0;
        break;
      default:
        break;
    }
  };

  auto activateKeypad = [&](int idx) {
    const char* keys[16] = {
        "1", "2", "3", "Xoá",
        "4", "5", "6", ".",
        "7", "8", "9", ":",
        "0", "Dò LAN", "Xoá hết", "Kết nối"};
    std::string k = keys[std::max(0, std::min(15, idx))];
    if (k == "Xoá") {
      keypad.backspace();
    } else if (k == "Xoá hết") {
      keypad.clear();
    } else if (k == "Dò LAN") {
      setupStatus = "Đang tự dò tìm Raspberry Pi trong mạng LAN...";
      startDiscovery();
    } else if (k == "Kết nối") {
      std::string norm = normalizeServerUrl(keypad.value());
      if (norm.empty()) {
        setupStatus = "Địa chỉ IP:port không hợp lệ";
        return;
      }
      auto st = httpGet(norm + "/api/status", 2500);
      if (!st.ok()) {
        setupStatus = "Không kết nối được tới " + norm;
        return;
      }
      connectSession(norm);
    } else {
      keypad.append(k[0]);
    }
  };

  if (serverUrl.empty()) {
    mode = AppMode::Setup;
    startDiscovery();
  } else {
    connectSession(serverUrl);
  }

  std::vector<UiButton> floatingBtns;
  std::vector<UiButton> quickBtns;
  std::vector<UiButton> exitBtns;
  std::vector<UiButton> resetBtns;
  std::vector<UiButton> setupBtns;
  UiButton qrCloseBtn;

  bool running = true;
  bool wasTransitioning = false;
  auto lastTick = std::chrono::steady_clock::now();

  while (running) {
    if (gSignalQuit.load()) {
      running = false;
      break;
    }
    auto now = std::chrono::steady_clock::now();
    float dt = std::chrono::duration<float>(now - lastTick).count();
    lastTick = now;
    if (dt < 0.0f) dt = 0.0f;
    if (dt > 0.1f) dt = 0.1f;

    spinnerAngle += dt * 5.0f;

    // Poll LAN discovery result
    {
      std::string found;
      bool done = false;
      {
        std::lock_guard<std::mutex> lock(discoveryMutex);
        if (discoveryFinished) {
          found = discoveredUrl;
          discoveryFinished = false;
          done = true;
        }
      }
      if (done && mode == AppMode::Setup) {
        if (!found.empty()) {
          keypad.setValue(found);
          connectSession(found);
        } else {
          setupStatus = "Không tự tìm thấy server. Hãy nhập IP:port thủ công.";
        }
      }
    }

    // Drain SSE events
    {
      std::vector<std::pair<std::string, std::string>> evs;
      {
        std::lock_guard<std::mutex> lock(sseMutex);
        evs.swap(sseEvents);
      }
      for (const auto& [ev, data] : evs) {
        if (ev == "settings:updated") {
          if (!shouldAcceptRemoteSettings(settingsWritesInFlight.load())) {
            continue;
          }
          auto env = parseSettingsEnvelope(data, settings);
          if (!isEventForDevice(env.deviceId, deviceId)) {
            continue;
          }
          Settings prev = settings;
          settings = env.settings;
          hasLocalSettings = true;
          localSettingsUpdatedAt = env.updatedAt > 0 ? env.updatedAt : nowEpochMs();
          configStore.saveLocalSettings(settings, localSettingsUpdatedAt);
          settingsBeforePanel = settings;
          panelSnapshotValid = true;
          audio.applySettings(settings.music);
          settingsPanel.clamp(settings, folders);
          if (prev.layoutMode != settings.layoutMode ||
              prev.smartAutoBalance != settings.smartAutoBalance ||
              prev.sortOrder != settings.sortOrder ||
              prev.maxResolution != settings.maxResolution || prev.folders != settings.folders ||
              prev.includeSubfolders != settings.includeSubfolders) {
            needReloadSlidesOnly = true;
          }
          syncLiveDisplaySettings(prev);
        } else if (ev == "library:updated") {
          needReloadSlides = true;
        } else if (ev == "music:updated") {
          needReloadMusic = true;
        } else if (ev == "music:command") {
          auto env = parseSettingsEnvelope(data, settings);
          if (!isEventForDevice(env.deviceId, deviceId)) {
            continue;
          }
          if (data.find("\"next\"") != std::string::npos) {
            audio.commandNext();
          } else if (data.find("\"prev\"") != std::string::npos) {
            audio.commandPrev();
          } else if (data.find("\"toggle\"") != std::string::npos) {
            Settings next = settings;
            next.music.enabled = !settings.music.enabled;
            audio.applySettings(next.music);
            persistSettingsAsync(next);
          }
        } else if (ev == "source:status") {
          sourceStatus = parseStatusJson(data);
          audio.setSourceDisconnected(sourceStatus.state == "disconnected");
          if (sourceStatus.state == "disconnected") {
            showToast("Nguồn USB tạm ngắt — đang chờ kết nối lại", true, true);
          } else if (sourceStatus.state == "ready" && toastSticky) {
            clearToast();
          }
        }
      }
    }

    if (needReloadAll.exchange(false)) {
      kickFetchAll(false);
    } else if (needReshuffle.exchange(false)) {
      kickFetchSlidesOnly(true);
    } else if (needReloadSlidesOnly.exchange(false)) {
      kickFetchSlidesOnly(false);
    } else if (needReloadSlides.exchange(false)) {
      kickFetchAll(false);
    }
    if (needReloadMusic.exchange(false)) {
      kickFetchMusic();
    }

    // Apply completed HTTP fetches
    {
      std::lock_guard<std::mutex> lock(dataMutex);
      if (hasFetchedSettings) {
        auto decision = reconcileDeviceSettings(
            hasLocalSettings, localSettingsUpdatedAt, fetchedSettingsUpdatedAt);
        if (decision == SyncDecision::UseRemote) {
          Settings prev = settings;
          settings = fetchedSettings;
          hasLocalSettings = true;
          localSettingsUpdatedAt = fetchedSettingsUpdatedAt > 0
                                       ? fetchedSettingsUpdatedAt
                                       : nowEpochMs();
          configStore.saveLocalSettings(settings, localSettingsUpdatedAt);
          settingsBeforePanel = settings;
          panelSnapshotValid = true;
          audio.applySettings(settings.music);
          settingsPanel.clamp(settings, folders);
          if (prev.layoutMode != settings.layoutMode ||
              prev.smartAutoBalance != settings.smartAutoBalance ||
              prev.sortOrder != settings.sortOrder ||
              prev.maxResolution != settings.maxResolution || prev.folders != settings.folders ||
              prev.includeSubfolders != settings.includeSubfolders) {
            needReloadSlidesOnly = true;
          }
          syncLiveDisplaySettings(prev);
        } else if (decision == SyncDecision::PushLocal) {
          audio.applySettings(settings.music);
          settingsPanel.clamp(settings, folders);
          sendSettingsPutAsync(
              serializeSettingsPatch(settings, localSettingsUpdatedAt, deviceId, deviceName),
              true);
        } else {
          audio.applySettings(settings.music);
          settingsPanel.clamp(settings, folders);
        }
        hasFetchedSettings = false;
      }
      if (hasFetchedFolders) {
        folders = std::move(fetchedFolders);
        settingsPanel.clamp(settings, folders);
        hasFetchedFolders = false;
      }
      if (hasFetchedSlides) {
        frames = std::move(fetchedSlides.frames);
        sourceStatus = fetchedSlides.status;
        audio.setSourceDisconnected(sourceStatus.state == "disconnected");
        hasFetchedSlides = false;
        history.clear();
        if (!frames.empty()) {
          frameIndex = 0;
          history.push(frames[0]);
          queueFrameToShow(frames[0], false);
          clearToast();
        }
      }
      if (hasFetchedMusic) {
        audio.setTracks(fetchedMusic);
        hasFetchedMusic = false;
      }
    }

    // Check if pending single-cell swap finished decoding on background thread
    if (hasPendingSwap) {
      auto decoded = loader.popCompleted(pendingSwapKey);
      if (decoded) {
        if (!decoded->cells.empty() && decoded->cells[0].main.valid() &&
            pendingSwapCellIdx < currentFrame.photos.size()) {
          consecutiveLoadFailures = 0;
          currentFrame = pendingSwapFrame;
          hasPendingSwap = false;
          currentFrameDurationSec = static_cast<float>(resolveSlideDurationSec(settings));
          slideElapsedSec = 0.0f;
          TransitionType tr = resolveTransitionType(
              settings.transitionType, lastResolvedTransition, hasLastTransition);
          lastResolvedTransition = tr;
          hasLastTransition = true;
          float trDur = resolveTransitionDurationSec(settings);
          int kbVar = resolveKenBurnsVariant(settings.kenBurnsMode, lastKbVariant);
          if (kbVar >= 0) lastKbVariant = kbVar;
          renderer.commitCellSwap(pendingSwapCellIdx, decoded->cells[0], settings,
                                  currentFrameDurationSec, tr, trDur, kbVar, pendingSwapImmediate);

          if (settings.livePhotoEnabled && !serverUrl.empty() &&
              pendingSwapCellIdx < currentFrame.photos.size() &&
              currentFrame.photos[pendingSwapCellIdx].hasLivePhoto) {
            if (pendingLiveKeys.size() < currentFrame.photos.size()) {
              pendingLiveKeys.resize(currentFrame.photos.size());
            }
            std::string lpKey = pendingSwapKey + "#lp" + std::to_string(pendingSwapCellIdx);
            pendingLiveKeys[pendingSwapCellIdx] = lpKey;
            loader.requestLivePhoto(lpKey, serverUrl, currentFrame.photos[pendingSwapCellIdx].id, 720);
          }
          preloadNext();
        } else {
          hasPendingSwap = false;
          swapPlanner.reset();
          consecutiveLoadFailures += 1;
          if (frames.size() > 1 &&
              consecutiveLoadFailures < std::min<int>(5, static_cast<int>(frames.size()))) {
            showNext(false);
          } else {
            showToast("Không tải được khung tiếp theo — đang thử lại", true, false, 4.0f);
            slideElapsedSec = std::max(0.0f, currentFrameDurationSec - 3.0f);
          }
        }
      } else if (!loader.isTracked(pendingSwapKey)) {
        hasPendingSwap = false;
        swapPlanner.reset();
        if (!frames.empty()) {
          showNext(false);
        }
      } else {
        pendingWaitSec += dt;
      }
    }

    // Check if pending frame finished decoding on background thread
    if (hasPendingFrame) {
      auto decoded = loader.popCompleted(pendingFrameKey);
      if (decoded) {
        if (decoded->hasValidCell()) {
          consecutiveLoadFailures = 0;
          currentFrame = pendingFrame;
          hasCurrentFrame = true;
          hasPendingFrame = false;
          currentFrameDurationSec = static_cast<float>(resolveSlideDurationSec(settings));
          slideElapsedSec = 0.0f;
          TransitionType tr = resolveTransitionType(
              settings.transitionType, lastResolvedTransition, hasLastTransition);
          lastResolvedTransition = tr;
          hasLastTransition = true;
          float trDur = resolveTransitionDurationSec(settings);
          std::vector<int> kbVars;
          kbVars.reserve(decoded->cells.size());
          for (size_t i = 0; i < decoded->cells.size(); ++i) {
            int v = resolveKenBurnsVariant(settings.kenBurnsMode, lastKbVariant);
            if (v >= 0) lastKbVariant = v;
            kbVars.push_back(v);
          }
          renderer.commitFrame(decoded, settings, currentFrameDurationSec, tr, trDur, kbVars,
                               pendingImmediate);

          // Request background Live Photo clips for cells that have paired MOV
          pendingLiveKeys.assign(currentFrame.photos.size(), "");
          if (settings.livePhotoEnabled && !serverUrl.empty()) {
            int lpRes = (currentFrame.photos.size() == 1) ? 960 : 720;
            for (size_t i = 0; i < currentFrame.photos.size(); ++i) {
              const auto& p = currentFrame.photos[i];
              if (p.hasLivePhoto) {
                std::string lpKey = pendingFrameKey + "#lp" + std::to_string(i);
                pendingLiveKeys[i] = lpKey;
                loader.requestLivePhoto(lpKey, serverUrl, p.id, lpRes);
              }
            }
          }

          if (!startupHintShown) {
            startupHintShown = true;
            showToast("Bấm OK hoặc di chuyển con trỏ để mở Điều khiển", false, false, 5.0f);
          }
          preloadNext();
        } else {
          hasPendingFrame = false;
          consecutiveLoadFailures += 1;
          if (frames.size() > 1 &&
              consecutiveLoadFailures < std::min<int>(5, static_cast<int>(frames.size()))) {
            showNext(false);
          } else {
            showToast("Không tải được khung tiếp theo — đang thử lại", true, false, 4.0f);
            slideElapsedSec = std::max(0.0f, currentFrameDurationSec - 3.0f);
          }
        }
      } else if (!loader.isTracked(pendingFrameKey)) {
        if (!pendingFrameRetried && !serverUrl.empty()) {
          pendingFrameRetried = true;
          loader.requestFrame(pendingFrameKey, serverUrl, pendingFrame, settings.fitMode, true);
        } else {
          hasPendingFrame = false;
          consecutiveLoadFailures += 1;
          if (frames.size() > 1 &&
              consecutiveLoadFailures < std::min<int>(5, static_cast<int>(frames.size()))) {
            showNext(false);
          } else {
            showToast("Không tải được khung tiếp theo — đang thử lại", true, false, 4.0f);
            slideElapsedSec = std::max(0.0f, currentFrameDurationSec - 3.0f);
          }
        }
      } else {
        pendingWaitSec += dt;
      }
    }

    // Attach ready Live Photo clips once transition has completed
    if (hasCurrentFrame && !renderer.isTransitioning()) {
      for (size_t i = 0; i < pendingLiveKeys.size(); ++i) {
        if (pendingLiveKeys[i].empty()) continue;
        auto clip = loader.popLivePhoto(pendingLiveKeys[i]);
        if (clip) {
          renderer.attachLiveClip(i, clip);
          pendingLiveKeys[i].clear();
        }
      }
    }

    // Handle SDL events
    SDL_Event ev;
    while (SDL_PollEvent(&ev)) {
      if (gSignalQuit.load() || ev.type == SDL_QUIT || ev.type == SDL_APP_TERMINATING ||
          (ev.type == SDL_WINDOWEVENT && ev.window.event == SDL_WINDOWEVENT_CLOSE)) {
        running = false;
        break;
      }
      if (ev.type == SDL_APP_WILLENTERBACKGROUND || ev.type == SDL_APP_DIDENTERBACKGROUND ||
          (ev.type == SDL_WINDOWEVENT &&
           (ev.window.event == SDL_WINDOWEVENT_HIDDEN ||
            ev.window.event == SDL_WINDOWEVENT_MINIMIZED))) {
        appBackgrounded = true;
        audio.setSuspended(true);
        continue;
      }
      if (ev.type == SDL_APP_WILLENTERFOREGROUND || ev.type == SDL_APP_DIDENTERFOREGROUND ||
          (ev.type == SDL_WINDOWEVENT &&
           (ev.window.event == SDL_WINDOWEVENT_SHOWN ||
            ev.window.event == SDL_WINDOWEVENT_RESTORED))) {
        appBackgrounded = false;
        audio.setSuspended(false);
        continue;
      }
      if (ev.type == SDL_WINDOWEVENT && ev.window.event == SDL_WINDOWEVENT_SIZE_CHANGED) {
        SDL_GetWindowSize(window, &winW, &winH);
        SDL_GL_GetDrawableSize(window, &drawW, &drawH);
        renderer.setViewport(drawW, drawH);
        continue;
      }
      auto scaleMouseX = [&](int x) -> float {
        return static_cast<float>(x) * static_cast<float>(drawW) /
               static_cast<float>(std::max(1, winW));
      };
      auto scaleMouseY = [&](int y) -> float {
        return static_cast<float>(y) * static_cast<float>(drawH) /
               static_cast<float>(std::max(1, winH));
      };
      if (ev.type == SDL_MOUSEMOTION && mode == AppMode::Playing) {
        float mx = scaleMouseX(ev.motion.x);
        float my = scaleMouseY(ev.motion.y);
        floatingRemainSec = 4.5f;
        floatingHover = -1;
        for (size_t i = 0; i < floatingBtns.size(); ++i) {
          if (hitTest(floatingBtns[i].rect, mx, my)) {
            floatingHover = static_cast<int>(i);
          }
        }
      } else if (ev.type == SDL_MOUSEWHEEL && mode == AppMode::SettingsPanel) {
        settingsPanel.scrollBy(-ev.wheel.y, settings, folders);
      } else if (ev.type == SDL_MOUSEBUTTONDOWN && ev.button.button == SDL_BUTTON_LEFT) {
        float mx = scaleMouseX(ev.button.x);
        float my = scaleMouseY(ev.button.y);
        if (mode == AppMode::Playing) {
          bool handled = false;
          if (floatingRemainSec > 0.0f) {
            for (size_t i = 0; i < floatingBtns.size(); ++i) {
              if (hitTest(floatingBtns[i].rect, mx, my)) {
                if (i == 0) {
                  settingsBeforePanel = settings;
                  panelSnapshotValid = true;
                  settingsPanel.open();
                  mode = AppMode::SettingsPanel;
                } else {
                  mode = AppMode::QuickBar;
                  quickBarFocus = 0;
                }
                handled = true;
                break;
              }
            }
          }
          if (!handled) {
            mode = AppMode::QuickBar;
            quickBarFocus = 0;
          }
        } else if (mode == AppMode::QuickBar) {
          for (size_t i = 0; i < quickBtns.size(); ++i) {
            if (hitTest(quickBtns[i].rect, mx, my)) {
              activateQuickBarItem(static_cast<int>(i));
              break;
            }
          }
        } else if (mode == AppMode::SettingsPanel) {
          settingsBeforePanel = settings;
          panelSnapshotValid = true;
          if (hitTest(settingsHits.closeBtn.rect, mx, my)) {
            mode = AppMode::Playing;
          } else if (settingsPanel.view() == SettingsView::ModeHub) {
            bool hit = false;
            for (size_t i = 0; i < settingsHits.hubCards.size(); ++i) {
              if (hitTest(settingsHits.hubCards[i].rect, mx, my)) {
                applySettingsAction(
                    settingsPanel.activateHubItem(static_cast<int>(i), settings, folders));
                hit = true;
                break;
              }
            }
            if (!hit) {
              for (size_t i = 0; i < settingsHits.hubShortcuts.size(); ++i) {
                if (hitTest(settingsHits.hubShortcuts[i].rect, mx, my)) {
                  applySettingsAction(
                      settingsPanel.activateHubItem(4 + static_cast<int>(i), settings, folders));
                  break;
                }
              }
            }
          } else if (hitTest(settingsHits.backToHubBtn.rect, mx, my)) {
            settingsPanel.backToModeHub();
          } else {
            bool hit = false;
            for (size_t i = 0; i < settingsHits.tabs.size(); ++i) {
              if (hitTest(settingsHits.tabs[i].rect, mx, my)) {
                settingsPanel.selectTab(static_cast<int>(i), settings, folders);
                hit = true;
                break;
              }
            }
            if (!hit && settingsPanel.transitionGridOpen()) {
              for (size_t i = 0; i < settingsHits.gridCells.size(); ++i) {
                if (hitTest(settingsHits.gridCells[i].rect, mx, my)) {
                  applySettingsAction(
                      settingsPanel.selectTransitionGrid(static_cast<int>(i), settings));
                  hit = true;
                  break;
                }
              }
            }
            if (!hit && hitTest(settingsHits.scrollUp.rect, mx, my)) {
              settingsPanel.scrollBy(-3, settings, folders);
              hit = true;
            }
            if (!hit && hitTest(settingsHits.scrollDown.rect, mx, my)) {
              settingsPanel.scrollBy(3, settings, folders);
              hit = true;
            }
            if (!hit && !settingsPanel.transitionGridOpen()) {
              int start = settingsPanel.scrollOffset();
              for (size_t i = 0; i < settingsHits.rows.size(); ++i) {
                if (hitTest(settingsHits.rows[i].rect, mx, my)) {
                  applySettingsAction(
                      settingsPanel.activateRow(start + static_cast<int>(i), settings, folders));
                  break;
                }
              }
            }
          }
        } else if (mode == AppMode::QrModal) {
          if (hitTest(qrCloseBtn.rect, mx, my)) mode = AppMode::Playing;
        } else if (mode == AppMode::ExitConfirm) {
          for (size_t i = 0; i < exitBtns.size(); ++i) {
            if (hitTest(exitBtns[i].rect, mx, my)) {
              if (i == 1) running = false;
              else mode = AppMode::Playing;
              break;
            }
          }
        } else if (mode == AppMode::ResetConfirm) {
          for (size_t i = 0; i < resetBtns.size(); ++i) {
            if (hitTest(resetBtns[i].rect, mx, my)) {
              if (i == 1) performResetDefaults();
              else mode = AppMode::SettingsPanel;
              break;
            }
          }
        } else if (mode == AppMode::Setup) {
          for (size_t i = 0; i < setupBtns.size(); ++i) {
            if (hitTest(setupBtns[i].rect, mx, my)) {
              keypadFocus = static_cast<int>(i);
              activateKeypad(static_cast<int>(i));
              break;
            }
          }
        }
      } else if (ev.type == SDL_KEYDOWN) {
        const auto& ks = ev.key.keysym;
#ifdef __APPLE__
        if (ks.sym == SDLK_f && mode != AppMode::Setup) {
          simFullscreen = !simFullscreen;
          SDL_SetWindowFullscreen(window, simFullscreen ? SDL_WINDOW_FULLSCREEN_DESKTOP : 0);
          SDL_GetWindowSize(window, &winW, &winH);
          SDL_GL_GetDrawableSize(window, &drawW, &drawH);
          renderer.setViewport(drawW, drawH);
          continue;
        }
#endif
        if (isExitKey(ks)) {
          mode = AppMode::ExitConfirm;
          exitFocus = 0;
        } else if (mode == AppMode::Playing) {
          if (isBackKey(ks)) {
            mode = AppMode::ExitConfirm;
            exitFocus = 0;
          } else if (ks.sym == SDLK_LEFT) {
            showPrev(true);
          } else if (ks.sym == SDLK_RIGHT) {
            showNext(true);
          } else if (ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER || isPlayPauseKey(ks)) {
            mode = AppMode::QuickBar;
            quickBarFocus = 0;
          } else if (ks.sym == SDLK_UP || ks.sym == SDLK_DOWN || ks.sym == SDLK_i) {
            overlayForceHidden = !overlayForceHidden;
          }
        } else if (mode == AppMode::QuickBar) {
          if (isBackKey(ks)) mode = AppMode::Playing;
          else if (ks.sym == SDLK_LEFT) quickBarFocus = (quickBarFocus + 11) % 12;
          else if (ks.sym == SDLK_RIGHT) quickBarFocus = (quickBarFocus + 1) % 12;
          else if (ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER) {
            activateQuickBarItem(quickBarFocus);
          }
        } else if (mode == AppMode::SettingsPanel) {
          settingsBeforePanel = settings;
          panelSnapshotValid = true;
          if (isBackKey(ks)) {
            applySettingsAction(settingsPanel.handleKey(NavKey::Back, settings, folders));
          } else if (ks.sym == SDLK_UP) {
            applySettingsAction(settingsPanel.handleKey(NavKey::Up, settings, folders));
          } else if (ks.sym == SDLK_DOWN) {
            applySettingsAction(settingsPanel.handleKey(NavKey::Down, settings, folders));
          } else if (ks.sym == SDLK_LEFT) {
            applySettingsAction(settingsPanel.handleKey(NavKey::Left, settings, folders));
          } else if (ks.sym == SDLK_RIGHT) {
            applySettingsAction(settingsPanel.handleKey(NavKey::Right, settings, folders));
          } else if (ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER) {
            applySettingsAction(settingsPanel.handleKey(NavKey::Ok, settings, folders));
          }
        } else if (mode == AppMode::QrModal) {
          if (isBackKey(ks) || ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER) {
            mode = AppMode::Playing;
          }
        } else if (mode == AppMode::ExitConfirm) {
          if (isBackKey(ks)) mode = AppMode::Playing;
          else if (ks.sym == SDLK_LEFT || ks.sym == SDLK_RIGHT) exitFocus = 1 - exitFocus;
          else if (ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER) {
            if (exitFocus == 1) running = false;
            else mode = AppMode::Playing;
          }
        } else if (mode == AppMode::ResetConfirm) {
          if (isBackKey(ks)) mode = AppMode::SettingsPanel;
          else if (ks.sym == SDLK_LEFT || ks.sym == SDLK_RIGHT) resetFocus = 1 - resetFocus;
          else if (ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER) {
            if (resetFocus == 1) performResetDefaults();
            else mode = AppMode::SettingsPanel;
          }
        } else if (mode == AppMode::Setup) {
          if (isBackKey(ks) && !serverUrl.empty()) mode = AppMode::Playing;
          else if (ks.sym == SDLK_LEFT) keypadFocus = (keypadFocus + 15) % 16;
          else if (ks.sym == SDLK_RIGHT) keypadFocus = (keypadFocus + 1) % 16;
          else if (ks.sym == SDLK_UP) keypadFocus = (keypadFocus + 12) % 16;
          else if (ks.sym == SDLK_DOWN) keypadFocus = (keypadFocus + 4) % 16;
          else if (ks.sym == SDLK_RETURN || ks.sym == SDLK_KP_ENTER) {
            activateKeypad(keypadFocus);
          } else if (ks.sym >= SDLK_0 && ks.sym <= SDLK_9) {
            keypad.append(static_cast<char>('0' + (ks.sym - SDLK_0)));
          } else if (ks.sym == SDLK_PERIOD) {
            keypad.append('.');
          } else if (ks.sym == SDLK_COLON) {
            keypad.append(':');
          } else if (ks.sym == SDLK_BACKSPACE) {
            keypad.backspace();
          }
        }
      }
    }

    // Update timers & animation
    bool paused = manualPaused || appBackgrounded || (mode != AppMode::Playing);
    renderer.update(dt, paused);

    bool isTr = renderer.isTransitioning();
    if (!isTr) {
      if (wasTransitioning) {
        slideElapsedSec = 0.0f;
      }
      auto timerStep = stepAutoSlideTimer(
          slideElapsedSec,
          currentFrameDurationSec,
          dt,
          paused,
          hasCurrentFrame,
          sourceStatus.state == "disconnected",
          hasPendingFrame || hasPendingSwap);
      slideElapsedSec = timerStep.elapsedSec;
      if (timerStep.shouldAutoAdvance) {
        showNext(false);
      }
      shiftElapsedSec += dt;
      if (shiftElapsedSec >= 120.0f) {
        shiftElapsedSec = 0.0f;
        shiftStep += 1;
      }
    }
    wasTransitioning = isTr;

    if (floatingRemainSec > 0.0f) {
      floatingRemainSec = std::max(0.0f, floatingRemainSec - dt);
    }
    if (!toastSticky && toastRemainSec > 0.0f) {
      toastRemainSec -= dt;
      if (toastRemainSec <= 0.0f) toastMsg.clear();
    }

    // Render frame
    renderer.render();

    if (mode == AppMode::Setup) {
      text.drawSetupModal(renderer, keypad.value(), setupStatus, discovering, keypadFocus, setupBtns);
    } else if (!hasCurrentFrame) {
      text.drawEmptyState(renderer,
                          serverUrl.empty() ? "Đang chờ kết nối server" : "Đang tải ảnh từ USB...",
                          "Kết nối tới: " + serverUrl);
    } else {
      bool ultraSmooth = settings.performanceMode == PerformanceMode::UltraSmooth;
      if (!overlayForceHidden && !isTr) {
        std::time_t tt = std::time(nullptr);
        std::tm* lt = std::localtime(&tt);
        int hh = lt ? lt->tm_hour : 0;
        int mm = lt ? lt->tm_min : 0;
        int rem = std::max(0, static_cast<int>(std::ceil(currentFrameDurationSec - slideElapsedSec)));
        auto ovData = formatOverlayData(&currentFrame, settings.overlay, hh, mm, rem,
                                        manualPaused, ultraSmooth);
        text.drawSplitOverlay(renderer, ovData, getPixelShiftPosition(shiftStep));
      }
      if (settings.showProgressBar && !isTr && currentFrameDurationSec > 0.0f) {
        text.drawProgressBar(renderer, std::min(1.0f, slideElapsedSec / currentFrameDurationSec));
      }
      if ((hasPendingFrame || hasPendingSwap) && pendingWaitSec > 0.35f) {
        text.drawLoadingPill(renderer, "Đang tải khung tiếp theo...", spinnerAngle);
      }
      if (mode == AppMode::Playing && floatingRemainSec > 0.0f) {
        text.drawFloatingButtons(renderer, floatingHover, floatingBtns);
      }
      if (mode == AppMode::QuickBar) {
        std::vector<std::string> items = {
            manualPaused ? "Tiếp tục" : "Tạm dừng",
            "Cài đặt",
            "Bố cục: " + layoutModeToLabel(settings.layoutMode),
            "Chế độ: " + displayPresetToLabel(detectDisplayPreset(settings)),
            "Hiệu ứng: " + transitionTypeToLabel(settings.transitionType),
            std::string("Live Photo: ") + (settings.livePhotoEnabled ? "Bật" : "Tắt"),
            std::string("Nhạc: ") + (settings.music.enabled ? "Bật" : "Tắt"),
            "Âm lượng: " + std::to_string(settings.music.volume) + "%",
            "Bài tiếp",
            "Mã QR /config",
            "Đổi Server",
            "Thoát"};
        text.drawQuickBar(renderer, items, quickBarFocus, quickBtns);
      } else if (mode == AppMode::SettingsPanel) {
        text.drawSettingsModal(renderer, settingsPanel, settings, folders, settingsHits);
      } else if (mode == AppMode::QrModal) {
        text.drawQrModal(renderer, qrUrl, qrTex, qrCloseBtn);
      } else if (mode == AppMode::ExitConfirm) {
        text.drawExitModal(renderer, exitFocus, exitBtns);
      } else if (mode == AppMode::ResetConfirm) {
        text.drawResetConfirmModal(renderer, resetFocus, resetBtns);
      }
    }

    if (!toastMsg.empty()) {
      text.drawToast(renderer, toastMsg, toastWarning);
    }

    SDL_GL_SwapWindow(window);
  }

  audio.shutdown();
  sse.stop();
  loader.stop();
  if (discoveryThread.joinable()) discoveryThread.join();
  if (fetchThread.joinable()) fetchThread.join();
  if (musicThread.joinable()) musicThread.join();
  if (qrTex) glDeleteTextures(1, &qrTex);
  text.shutdown();
  renderer.shutdown();
  SDL_GL_DeleteContext(glCtx);
  SDL_DestroyWindow(window);
  SDL_Quit();
  return 0;
}
