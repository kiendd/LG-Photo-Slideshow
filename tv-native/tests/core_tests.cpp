#include <atomic>
#include <cassert>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <string>
#include <sys/stat.h>
#include <unistd.h>
#include <vector>

#include "config_store.hpp"
#include "focal_analyzer.hpp"
#include "image_loader.hpp"
#include "models.hpp"
#include "net.hpp"
#include "qrcodegen.h"
#include "settings_panel.hpp"

namespace {

bool approx(float a, float b, float eps = 0.5f) {
  return std::fabs(a - b) <= eps;
}

void testSettingsAndDuration() {
  const std::string raw = R"({
    "slideDurationSec": 15,
    "slideDurationMode": "random",
    "slideDurationMinSec": 30,
    "slideDurationMaxSec": 10,
    "sortOrder": "date-desc",
    "layoutMode": "trio",
    "fitMode": "fit-blur",
    "gapSize": "medium",
    "transitionType": "slide",
    "transitionDurationSec": 0.9,
    "kenBurns": true,
    "performanceMode": "balanced",
    "maxResolution": 1920,
    "overlay": {
      "showClock": true,
      "showDate": true,
      "showAlbum": false,
      "showLocation": true
    }
  })";

  auto s = lgs::parseSettingsJson(raw);
  assert(s.slideDurationSec == 15);
  assert(s.slideDurationMode == lgs::SlideDurationMode::Random);
  assert(s.slideDurationMinSec == 10);
  assert(s.slideDurationMaxSec == 30);
  assert(s.layoutMode == "trio");
  assert(s.fitMode == lgs::FitMode::FitBlur);
  assert(s.gapSize == lgs::GapSize::Medium);
  assert(s.transitionType == lgs::TransitionType::Slide);
  assert(approx(s.transitionDurationSec, 0.9f, 0.01f));
  assert(s.kenBurns == true);
  assert(s.overlay.showAlbum == false);
  assert(s.overlay.showLocation == true);

  assert(lgs::resolveSlideDurationSec(s, [] { return 0.0; }) == 10);
  assert(lgs::resolveSlideDurationSec(s, [] { return 0.999; }) == 30);
  s.slideDurationMode = lgs::SlideDurationMode::Fixed;
  assert(lgs::resolveSlideDurationSec(s, [] { return 0.5; }) == 15);

  // Legacy payload missing newer fields keeps defaults
  auto legacy = lgs::parseSettingsJson(R"({"slideDurationSec": 12})");
  assert(legacy.slideDurationSec == 12);
  assert(legacy.fitMode == lgs::FitMode::Fill);
  assert(legacy.showProgressBar == true);
  assert(legacy.slideDurationMode == lgs::SlideDurationMode::Random);
  assert(legacy.slideDurationMinSec == 10);
  assert(legacy.slideDurationMaxSec == 30);
  assert(legacy.overlay.showLocation == true);
  assert(legacy.performanceMode == lgs::PerformanceMode::Balanced);

  // Display presets apply cleanly without overwriting folders/sort/resolution/music
  lgs::Settings base;
  base.folders = {"DaLat"};
  base.includeSubfolders = false;
  base.sortOrder = "date-desc";
  base.maxResolution = 3840;
  base.gapSize = lgs::GapSize::Medium;
  base.music = {false, 75, lgs::MusicOrder::NameAsc};
  assert(lgs::detectDisplayPreset(base) == lgs::DisplayPreset::Slideshow);

  lgs::applyDisplayPreset(base, lgs::DisplayPreset::DigitalFrame);
  assert(base.slideDurationMode == lgs::SlideDurationMode::Fixed);
  assert(base.slideDurationSec == 60);
  assert(base.layoutMode == "single");
  assert(base.fitMode == lgs::FitMode::Fill);
  assert(base.transitionType == lgs::TransitionType::Fade);
  assert(approx(base.transitionDurationSec, 1.5f, 0.01f));
  assert(base.kenBurns == false);
  assert(base.livePhotoEnabled == false);
  assert(base.showProgressBar == false);
  assert(base.overlay.showClock == true && !base.overlay.showDate &&
         !base.overlay.showAlbum && !base.overlay.showLocation);
  assert(base.folders.size() == 1 && base.folders[0] == "DaLat");
  assert(base.includeSubfolders == false);
  assert(base.sortOrder == "date-desc");
  assert(base.maxResolution == 3840);
  assert(base.music.enabled == false && base.music.volume == 75);
  assert(lgs::detectDisplayPreset(base) == lgs::DisplayPreset::DigitalFrame);

  // Manual tweak turns active preset into Custom
  base.slideDurationSec = 45;
  assert(lgs::detectDisplayPreset(base) == lgs::DisplayPreset::Custom);

  assert(lgs::cycleNextDisplayPreset(lgs::DisplayPreset::Custom) == lgs::DisplayPreset::Slideshow);
  assert(lgs::cycleNextDisplayPreset(lgs::DisplayPreset::Slideshow) == lgs::DisplayPreset::DigitalFrame);
  assert(lgs::cycleNextDisplayPreset(lgs::DisplayPreset::DigitalFrame) == lgs::DisplayPreset::Party);
  assert(lgs::cycleNextDisplayPreset(lgs::DisplayPreset::Party) == lgs::DisplayPreset::Slideshow);

  // Older server omitting showProgressBar preserves fallback DigitalFrame preset
  lgs::Settings df;
  lgs::applyDisplayPreset(df, lgs::DisplayPreset::DigitalFrame);
  auto echoedByOldServer = lgs::parseSettingsJson(
      R"({
        "slideDurationMode": "fixed",
        "slideDurationSec": 60,
        "layoutMode": "single",
        "fitMode": "fill",
        "transitionType": "fade",
        "transitionDurationSec": 1.5,
        "kenBurns": false,
        "livePhotoEnabled": false,
        "overlay": {
          "showClock": true,
          "showDate": false,
          "showAlbum": false,
          "showLocation": false
        }
      })",
      df);
  assert(echoedByOldServer.showProgressBar == false);
  assert(lgs::detectDisplayPreset(echoedByOldServer) == lgs::DisplayPreset::DigitalFrame);

  // Suppress stale remote echoes while a local PUT is in flight
  assert(!lgs::shouldAcceptRemoteSettings(1));
  assert(lgs::shouldAcceptRemoteSettings(0));

  // Per-device reconciliation & envelope parsing & SSE device filtering
  assert(lgs::reconcileDeviceSettings(false, 0, 100) == lgs::SyncDecision::UseRemote);
  assert(lgs::reconcileDeviceSettings(true, 100, 200) == lgs::SyncDecision::UseRemote);
  assert(lgs::reconcileDeviceSettings(true, 300, 200) == lgs::SyncDecision::PushLocal);
  assert(lgs::reconcileDeviceSettings(true, 200, 200) == lgs::SyncDecision::KeepLocal);

  auto env = lgs::parseSettingsEnvelope(
      R"({"deviceId":"mac-sim","deviceName":"macOS Simulator","updatedAt":1700000001234,"slideDurationSec":22,"layoutMode":"grid4"})");
  assert(env.deviceId == "mac-sim");
  assert(env.deviceName == "macOS Simulator");
  assert(env.updatedAt == 1700000001234LL);
  assert(env.settings.slideDurationSec == 22);
  assert(env.settings.layoutMode == "grid4");

  assert(lgs::isEventForDevice("", "mac-sim"));
  assert(lgs::isEventForDevice("mac-sim", "mac-sim"));
  assert(!lgs::isEventForDevice("tv-living", "mac-sim"));
  assert(lgs::urlEncode("macOS Simulator") == "macOS%20Simulator");
}

void testSlidesParsing() {
  const std::string raw = R"({
    "totalPhotos": 2,
    "revision": "abc123",
    "status": {"state": "ready", "photoCount": 2, "message": ""},
    "frames": [
      {
        "layout": "pair",
        "cellMaxResolution": 1280,
        "photos": [
          {
            "id": "p1",
            "filename": "a.jpg",
            "album": "Trip",
            "width": 1000,
            "height": 1500,
            "takenAt": "2024-08-15T14:30:00",
            "location": "Đà Lạt, Lâm Đồng"
          },
          {
            "id": "p2",
            "filename": "b.jpg",
            "album": "Trip",
            "width": 1000,
            "height": 1500
          }
        ]
      }
    ]
  })";

  auto res = lgs::parseSlidesJson(raw);
  assert(res.totalPhotos == 2);
  assert(res.revision == "abc123");
  assert(res.status.state == "ready");
  assert(res.frames.size() == 1);
  assert(res.frames[0].layout == "pair");
  assert(res.frames[0].cellMaxResolution == 1280);
  assert(res.frames[0].photos.size() == 2);
  assert(res.frames[0].photos[0].location == "Đà Lạt, Lâm Đồng");
  assert(res.frames[0].photos[0].takenAt == "2024-08-15T14:30:00");
}

void testFrameHistory() {
  lgs::FrameHistory hist(3);
  lgs::PlannedFrame f1{"single", {{"a"}}, 1920};
  lgs::PlannedFrame f2{"single", {{"b"}}, 1920};
  lgs::PlannedFrame f3{"single", {{"c"}}, 1920};
  lgs::PlannedFrame f4{"single", {{"d"}}, 1920};

  hist.push(f1);
  hist.push(f2);
  hist.push(f3);
  assert(hist.back().value().photos[0].id == "b");
  assert(hist.forward().value().photos[0].id == "c");
  hist.push(f4);
  assert(hist.back().value().photos[0].id == "c");
  assert(hist.back().value().photos[0].id == "b");
  assert(!hist.back().has_value());
}

void testCellRects() {
  auto rSingle = lgs::computeCellRects("single", 1920, 1080, 14);
  assert(rSingle.size() == 1);
  assert(approx(rSingle[0].x, 0) && approx(rSingle[0].y, 0));
  assert(approx(rSingle[0].w, 1920) && approx(rSingle[0].h, 1080));

  auto rPair = lgs::computeCellRects("pair", 1920, 1080, 6);
  assert(rPair.size() == 2);
  assert(rPair[1].x > rPair[0].x + rPair[0].w);

  auto rTrio = lgs::computeCellRects("trio", 1920, 1080, 6);
  assert(rTrio.size() == 3);
  assert(rTrio[0].h > rTrio[1].h);
  assert(rTrio[2].y > rTrio[1].y);

  auto rTrioCols = lgs::computeCellRects("trio-cols", 1920, 1080, 6);
  assert(rTrioCols.size() == 3);
  assert(approx(rTrioCols[0].w, rTrioCols[1].w, 1.0f));

  auto rGrid4 = lgs::computeCellRects("grid4", 1920, 1080, 14);
  assert(rGrid4.size() == 4);
  assert(approx(rGrid4[0].w, rGrid4[3].w, 1.0f));
}

void testConfigStoreAndUrl() {
  assert(lgs::normalizeServerUrl("192.168.1.50:3456") == "http://192.168.1.50:3456");
  assert(lgs::normalizeServerUrl("192.168.1.50") == "http://192.168.1.50:3456");
  assert(lgs::normalizeServerUrl("http://10.0.0.2:4000/") == "http://10.0.0.2:4000");
  assert(lgs::normalizeServerUrl("   ").empty());

  const std::string path = "/tmp/lg_slideshow_core_test_cfg.json";
  std::remove(path.c_str());
  lgs::ConfigStore store(path);
  assert(store.loadServerUrl().empty());
  assert(store.saveServerUrl("192.168.1.25:3456"));
  assert(store.loadServerUrl() == "http://192.168.1.25:3456");

  // Device identity + local settings round-trip inside ConfigStore
  std::string devId = store.loadOrCreateDeviceId("test");
  assert(devId.rfind("test-", 0) == 0);
  assert(store.loadOrCreateDeviceId("test") == devId);
  assert(!store.loadLocalSettings().hasLocal);
  lgs::Settings localCfg;
  lgs::applyDisplayPreset(localCfg, lgs::DisplayPreset::DigitalFrame);
  assert(store.saveLocalSettings(localCfg, 1700000005000LL));
  auto loadedLocal = store.loadLocalSettings();
  assert(loadedLocal.hasLocal);
  assert(loadedLocal.updatedAt == 1700000005000LL);
  assert(loadedLocal.settings.layoutMode == "single");
  assert(loadedLocal.settings.slideDurationSec == 60);
  assert(store.loadServerUrl() == "http://192.168.1.25:3456");
  std::remove(path.c_str());
}

void testNetParsersAndQr() {
  auto u = lgs::parseUrl("http://192.168.1.10:3456/api/slides?reshuffle=1");
  assert(u.valid);
  assert(u.host == "192.168.1.10");
  assert(u.port == 3456);
  assert(u.path == "/api/slides?reshuffle=1");

  const std::string chunked = "5\r\nhello\r\n6\r\n world\r\n0\r\n\r\n";
  assert(lgs::decodeChunkedBody(chunked) == "hello world");

  std::vector<std::pair<std::string, std::string>> events;
  lgs::SseLineParser parser([&](const std::string& ev, const std::string& data) {
    events.emplace_back(ev, data);
  });
  parser.feed("event: settings:updated\n");
  parser.feed("data: {\"kenBurns\":false}\n\n");
  parser.feed(": keepalive\n\n");
  parser.feed("event: library:updated\ndata: {\"photoCount\":10}\n\n");
  assert(events.size() == 2);
  assert(events[0].first == "settings:updated");
  assert(events[0].second == "{\"kenBurns\":false}");
  assert(events[1].first == "library:updated");

  // qrcodegen sanity check
  uint8_t tempBuf[qrcodegen_BUFFER_LEN_MAX];
  uint8_t qrBuf[qrcodegen_BUFFER_LEN_MAX];
  bool ok = qrcodegen_encodeText(
      "http://192.168.1.10:3456/config", tempBuf, qrBuf,
      qrcodegen_Ecc_LOW, qrcodegen_VERSION_MIN, qrcodegen_VERSION_MAX,
      qrcodegen_Mask_AUTO, true);
  assert(ok);
  assert(qrcodegen_getSize(qrBuf) >= 21);
}

void testUtf8AndOverlayAndKeypad() {
  auto cps = lgs::decodeUtf8("Đà Lạt, Lâm Đồng");
  assert(!cps.empty());
  assert(cps[0] == 0x0110);  // Đ
  assert(cps[1] == 0x00E0);  // à
  assert(cps[4] == 0x1EA1);  // ạ
  assert(cps[9] == 0x00E2);  // â
  assert(cps[13] == 0x1ED3); // ồ

  lgs::PlannedFrame frame;
  frame.layout = "pair";
  frame.photos.push_back({"1", "a.jpg", "DaLat", 1000, 1500, "2024-08-15T14:30:00", "Đà Lạt, Lâm Đồng"});
  frame.photos.push_back({"2", "b.jpg", "DaLat", 1000, 1500, "2024-08-15T14:30:00", "Đà Lạt, Lâm Đồng"});
  frame.photos.push_back({"3", "c.jpg", "HoiAn", 1000, 1500, "2024-08-16T09:15:00", "Hội An, Quảng Nam"});

  lgs::OverlaySettings ov{true, true, true, true};
  auto d1 = lgs::formatOverlayData(&frame, ov, 9, 5, 12, false, false);
  assert(d1.clockText == "09:05");
  assert(d1.metaText.find("15/08/2024 14:30") != std::string::npos);
  assert(d1.metaText.find("Đà Lạt, Lâm Đồng") != std::string::npos);
  assert(d1.metaText.find("Hội An, Quảng Nam") != std::string::npos);
  assert(d1.metaText.find("Còn 12s") != std::string::npos);

  auto dUltra = lgs::formatOverlayData(&frame, ov, 9, 5, 12, false, true);
  assert(dUltra.metaText.find("Còn") == std::string::npos);

  auto dPaused = lgs::formatOverlayData(&frame, ov, 9, 5, 12, true, true);
  assert(dPaused.metaText.find("Tạm dừng") != std::string::npos);

  // Placeholder "Root" / "root" album is hidden even when showAlbum is enabled
  lgs::PlannedFrame rootFrame;
  rootFrame.layout = "single";
  rootFrame.photos.push_back({"1", "r.jpg", "Root", 1000, 1500, "", ""});
  rootFrame.photos.push_back({"2", "r2.jpg", "root", 1000, 1500, "", ""});
  lgs::OverlaySettings albumOnly{false, false, true, false};
  auto dRoot = lgs::formatOverlayData(&rootFrame, albumOnly, 9, 5, 0, false, true);
  assert(!dRoot.visible);
  assert(dRoot.metaText.empty());
  lgs::PlannedFrame realAlbumFrame;
  realAlbumFrame.layout = "single";
  realAlbumFrame.photos.push_back({"3", "d.jpg", "Đà Lạt", 1000, 1500, "", ""});
  auto dReal = lgs::formatOverlayData(&realAlbumFrame, albumOnly, 9, 5, 0, false, true);
  assert(dReal.visible);
  assert(dReal.metaText == "Đà Lạt");

  for (int i = 0; i < 6; ++i) {
    auto p = lgs::getPixelShiftPosition(i);
    assert(std::abs(p.offsetX) <= 6);
    assert(p.offsetY >= -6 && p.offsetY <= 0);
  }
  assert(lgs::getPixelShiftPosition(0).cornerRight == false);
  assert(lgs::getPixelShiftPosition(2).cornerRight == true);

  lgs::KeypadState kp;
  kp.setValue("192.168");
  kp.append('.');
  kp.append('1');
  kp.backspace();
  kp.append('2');
  assert(kp.value() == "192.168.2");
}

void testTransitionsMusicAndLslp() {
  const auto& anim = lgs::animatedTransitions();
  assert(anim.size() == 14);

  const std::vector<std::string> wires = {
      "fade", "fade-black", "slide", "slide-vertical", "push", "cross-zoom",
      "wipe-horizontal", "wipe-diagonal", "curtain-split", "iris-circle",
      "blinds", "flip-3d", "cube-3d", "blur-dissolve", "cut", "random"};
  for (const auto& w : wires) {
    auto s = lgs::parseSettingsJson(std::string(R"({"transitionType":")") + w + "\"}");
    assert(lgs::transitionTypeToWire(s.transitionType) == w);
    assert(!lgs::transitionTypeToLabel(s.transitionType).empty());
  }

  // Cycle visits all 17 modes back to start
  lgs::TransitionType cur = lgs::TransitionType::Random;
  for (int i = 0; i < 17; ++i) {
    cur = lgs::cycleNextTransition(cur);
  }
  assert(cur == lgs::TransitionType::Random);

  // Backward-compatible defaults + clamping for livePhotoEnabled and music
  auto legacy = lgs::parseSettingsJson(R"({"slideDurationSec": 10})");
  assert(legacy.livePhotoEnabled == true);
  assert(legacy.music.enabled == true);
  assert(legacy.music.volume == 40);
  assert(legacy.music.order == lgs::MusicOrder::Random);

  auto custom = lgs::parseSettingsJson(
      R"({"livePhotoEnabled":false,"music":{"enabled":false,"volume":150,"order":"name-asc"}})");
  assert(custom.livePhotoEnabled == false);
  assert(custom.music.enabled == false);
  assert(custom.music.volume == 100);
  assert(custom.music.order == lgs::MusicOrder::NameAsc);
  std::string patch = lgs::serializeSettingsPatch(custom);
  assert(patch.find("\"livePhotoEnabled\":false") != std::string::npos);
  assert(patch.find("\"volume\":100") != std::string::npos);

  // Live Photo metadata inside /api/slides
  auto slides = lgs::parseSlidesJson(R"({
    "frames": [{
      "layout": "single",
      "cellMaxResolution": 1920,
      "photos": [{
        "id": "p1",
        "filename": "IMG_1.JPG",
        "livePhoto": { "relPath": "IMG_1.MOV", "durationSec": 2.4 }
      }]
    }]
  })");
  assert(slides.frames.size() == 1);
  assert(slides.frames[0].photos[0].hasLivePhoto == true);
  assert(approx(slides.frames[0].photos[0].liveDurationSec, 2.4f, 0.05f));

  // parseMusicListJson
  auto tracks = lgs::parseMusicListJson(R"({
    "tracks": [
      {"id":"m1","filename":"b.mp3","title":"Song B"},
      {"id":"m2","filename":"a.mp3","title":"Song A"}
    ]
  })");
  assert(tracks.size() == 2);
  assert(tracks[0].id == "m1");
  assert(tracks[1].title == "Song A");

  // parseLslpPacket: valid packet with 2 frames
  std::vector<uint8_t> pkt = {'L', 'S', 'L', 'P', 100, 0, 2, 0};
  const uint8_t f1[] = {0xFF, 0xD8, 0x11, 0xFF, 0xD9};
  const uint8_t f2[] = {0xFF, 0xD8, 0x22, 0x33, 0xFF, 0xD9};
  auto appendFrame = [&](const uint8_t* ptr, uint32_t len) {
    pkt.push_back(static_cast<uint8_t>(len & 0xFF));
    pkt.push_back(static_cast<uint8_t>((len >> 8) & 0xFF));
    pkt.push_back(static_cast<uint8_t>((len >> 16) & 0xFF));
    pkt.push_back(static_cast<uint8_t>((len >> 24) & 0xFF));
    pkt.insert(pkt.end(), ptr, ptr + len);
  };
  appendFrame(f1, sizeof(f1));
  appendFrame(f2, sizeof(f2));

  lgs::LslpPacket parsed;
  assert(lgs::parseLslpPacket(pkt.data(), pkt.size(), parsed));
  assert(approx(parsed.fps, 10.0f, 0.01f));
  assert(parsed.frames.size() == 2);
  assert(parsed.frames[0].size() == sizeof(f1));
  assert(parsed.frames[1].size() == sizeof(f2));

  // Invalid / truncated LSLP
  assert(!lgs::parseLslpPacket(pkt.data(), pkt.size() - 2, parsed));
  std::vector<uint8_t> badMagic = {'N', 'O', 'P', 'E', 100, 0, 1, 0};
  assert(!lgs::parseLslpPacket(badMagic.data(), badMagic.size(), parsed));

  // MusicQueue
  lgs::MusicQueue q;
  q.setOrder(lgs::MusicOrder::NameAsc);
  q.setTracks(tracks);
  assert(q.size() == 2);
  assert(q.current().has_value());
  assert(q.current()->id == "m2"); // a.mp3 before b.mp3
  assert(q.next()->id == "m1");
  assert(q.next()->id == "m2"); // wrap-around
  assert(q.prev()->id == "m1");
  q.markCurrentFailed();
  assert(!q.allFailed());
  q.next();
  q.markCurrentFailed();
  assert(q.allFailed());
}

void testFullSettingsFoldersAndPanel() {
  const std::string raw = R"({
    "folders": ["Da Lat", "Tet 2025"],
    "includeSubfolders": false,
    "slideDurationSec": 18,
    "slideDurationMode": "random",
    "slideDurationMinSec": 15,
    "slideDurationMaxSec": 45,
    "sortOrder": "date-desc",
    "layoutMode": "pair",
    "fitMode": "fill",
    "gapSize": "medium",
    "transitionType": "iris-circle",
    "transitionDurationSec": 1.4,
    "kenBurns": false,
    "performanceMode": "ultra-smooth",
    "livePhotoEnabled": false,
    "showProgressBar": false,
    "music": { "enabled": false, "volume": 65, "order": "name-asc" },
    "overlay": {
      "showClock": false,
      "showDate": true,
      "showAlbum": false,
      "showLocation": true
    },
    "maxResolution": 3840
  })";
  auto s1 = lgs::parseSettingsJson(raw);
  assert(s1.folders.size() == 2);
  assert(s1.folders[0] == "Da Lat");
  assert(s1.includeSubfolders == false);
  auto wire = lgs::serializeSettingsPatch(s1);
  auto s2 = lgs::parseSettingsJson(wire);
  assert(s2.folders == s1.folders);
  assert(s2.includeSubfolders == false);
  assert(s2.slideDurationSec == 18);
  assert(s2.slideDurationMode == lgs::SlideDurationMode::Random);
  assert(s2.slideDurationMinSec == 15);
  assert(s2.slideDurationMaxSec == 45);
  assert(s2.sortOrder == "date-desc");
  assert(s2.layoutMode == "pair");
  assert(s2.fitMode == lgs::FitMode::Fill);
  assert(s2.gapSize == lgs::GapSize::Medium);
  assert(s2.transitionType == lgs::TransitionType::IrisCircle);
  assert(approx(s2.transitionDurationSec, 1.4f, 0.02f));
  assert(s2.kenBurns == false);
  assert(s2.performanceMode == lgs::PerformanceMode::UltraSmooth);
  assert(s2.livePhotoEnabled == false);
  assert(s2.showProgressBar == false);
  assert(s2.music.enabled == false);
  assert(s2.music.volume == 65);
  assert(s2.music.order == lgs::MusicOrder::NameAsc);
  assert(s2.overlay.showClock == false);
  assert(s2.overlay.showAlbum == false);
  assert(s2.maxResolution == 3840);

  // parseFoldersJson
  std::string fJson = R"({"folders":[)";
  for (int i = 0; i < 12; ++i) {
    if (i > 0) fJson += ",";
    fJson += "{\"path\":\"Album " + std::to_string(i) + "\",\"name\":\"Album " +
             std::to_string(i) + "\",\"photoCount\":3,\"totalPhotoCount\":" +
             std::to_string(3 + i) + "}";
  }
  fJson += "]}";
  auto folders = lgs::parseFoldersJson(fJson);
  assert(folders.size() == 12);
  assert(folders[0].path == "Album 0");
  assert(folders[11].totalPhotoCount == 14);

  // SettingsPanelState: opens on ModeHub (4 mode cards + 3 shortcuts), drills into DetailedTabs, Back steps cleanly
  lgs::Settings st;
  lgs::SettingsPanelState panel;
  panel.open();
  assert(panel.view() == lgs::SettingsView::ModeHub);
  assert(panel.hubFocusIndex() == 0);
  const auto& hubCards = lgs::SettingsPanelState::hubCards();
  assert(hubCards.size() == 4);
  assert(hubCards[0].preset == lgs::DisplayPreset::Slideshow);
  assert(hubCards[1].preset == lgs::DisplayPreset::DigitalFrame);
  assert(hubCards[2].preset == lgs::DisplayPreset::Party);
  assert(hubCards[3].preset == lgs::DisplayPreset::Custom);

  // Back from ModeHub closes panel
  auto closeFromHub = panel.handleKey(lgs::NavKey::Back, st, folders);
  assert(closeFromHub.closePanel);

  // Select DigitalFrame card (index 1) right on ModeHub
  panel.handleKey(lgs::NavKey::Right, st, folders);  // 0 -> 1
  assert(panel.hubFocusIndex() == 1);
  auto hubDf = panel.handleKey(lgs::NavKey::Ok, st, folders);
  assert(hubDf.settingsChanged && hubDf.requiresSlidesReload);
  assert(lgs::detectDisplayPreset(st) == lgs::DisplayPreset::DigitalFrame);
  assert(panel.view() == lgs::SettingsView::ModeHub);

  // Shortcut strip (4=folders, 5=music toggle, 6=music volume)
  auto hubMusicToggle = panel.activateHubItem(5, st, folders);
  assert(hubMusicToggle.settingsChanged && st.music.enabled == false);
  auto hubVol = panel.activateHubItem(6, st, folders);
  assert(hubVol.settingsChanged && st.music.volume == 60);
  auto hubFolders = panel.activateHubItem(4, st, folders);
  (void)hubFolders;
  assert(panel.view() == lgs::SettingsView::DetailedTabs);
  assert(panel.activeTab() == 3);
  auto fRowsCheck = panel.buildRows(st, folders);
  assert(panel.rowIndex() >= 0 && fRowsCheck[static_cast<size_t>(panel.rowIndex())].id == "folder_all");

  // Back from DetailedTabs returns to ModeHub (does NOT close panel)
  auto backToHub = panel.handleKey(lgs::NavKey::Back, st, folders);
  assert(!backToHub.closePanel);
  assert(panel.view() == lgs::SettingsView::ModeHub);

  // Card 3 ("Tuỳ chỉnh chi tiết…") drills into DetailedTabs Tab 0
  panel.activateHubItem(3, st, folders);
  assert(panel.view() == lgs::SettingsView::DetailedTabs);
  assert(panel.activeTab() == 0);
  lgs::applyDisplayPreset(st, lgs::DisplayPreset::Slideshow);
  st.music = {true, 40, lgs::MusicOrder::Random};

  // Tab 0 (Trình chiếu): row 0 is display_preset, row 1 is duration_mode
  auto rows0 = panel.buildRows(st, folders);
  assert(!rows0.empty() && rows0[0].id == "display_preset");
  auto aPreset = panel.handleKey(lgs::NavKey::Right, st, folders);  // Slideshow -> DigitalFrame
  assert(aPreset.settingsChanged && aPreset.requiresSlidesReload);
  assert(lgs::detectDisplayPreset(st) == lgs::DisplayPreset::DigitalFrame);
  assert(st.showProgressBar == false);
  panel.handleKey(lgs::NavKey::Left, st, folders);  // back to Slideshow
  assert(lgs::detectDisplayPreset(st) == lgs::DisplayPreset::Slideshow);
  panel.handleKey(lgs::NavKey::Right, st, folders);  // DigitalFrame
  assert(lgs::detectDisplayPreset(st) == lgs::DisplayPreset::DigitalFrame);
  panel.handleKey(lgs::NavKey::Right, st, folders);  // Party
  assert(lgs::detectDisplayPreset(st) == lgs::DisplayPreset::Party);
  panel.handleKey(lgs::NavKey::Right, st, folders);  // Slideshow
  assert(lgs::detectDisplayPreset(st) == lgs::DisplayPreset::Slideshow);
  panel.handleKey(lgs::NavKey::Down, st, folders);  // focus duration_mode
  auto a0 = panel.handleKey(lgs::NavKey::Right, st, folders);  // durationMode -> Fixed
  assert(a0.settingsChanged);
  assert(st.slideDurationMode == lgs::SlideDurationMode::Fixed);
  auto aBack = panel.handleKey(lgs::NavKey::Left, st, folders);  // back to Random
  assert(aBack.settingsChanged);
  assert(st.slideDurationMode == lgs::SlideDurationMode::Random);

  // Move to Tab 1 (Bố cục & Hiệu ứng), verify clearer fit label, and open 4x4 transition grid
  panel.selectTab(1, st, folders);
  auto rows1 = panel.buildRows(st, folders);
  int transRow = -1;
  bool foundFitLabel = false;
  for (size_t i = 0; i < rows1.size(); ++i) {
    if (rows1[i].id == "transition_type") transRow = static_cast<int>(i);
    if (rows1[i].id == "fit_mode" && rows1[i].label == "Tỷ lệ hiển thị ảnh") foundFitLabel = true;
  }
  assert(foundFitLabel);
  assert(transRow >= 0);
  panel.activateRow(transRow, st, folders);
  assert(panel.transitionGridOpen());
  auto actGrid = panel.selectTransitionGrid(11, st);  // IrisCircle (offset +2 for Random & RandomGentle)
  assert(actGrid.settingsChanged);
  assert(!panel.transitionGridOpen());
  assert(st.transitionType == lgs::TransitionType::IrisCircle);

  // Tab 2 (Nhạc & Lớp phủ): step volume, toggle show_progress & send next track command
  panel.selectTab(2, st, folders);
  auto rows2 = panel.buildRows(st, folders);
  int volRow = -1;
  int nextRow = -1;
  int progRow = -1;
  for (size_t i = 0; i < rows2.size(); ++i) {
    if (rows2[i].id == "music_volume") volRow = static_cast<int>(i);
    if (rows2[i].id == "music_next") nextRow = static_cast<int>(i);
    if (rows2[i].id == "show_progress") progRow = static_cast<int>(i);
  }
  assert(volRow >= 0 && nextRow >= 0 && progRow >= 0);
  auto aProg = panel.activateRow(progRow, st, folders);
  assert(aProg.settingsChanged && st.showProgressBar == false);
  int oldVol = st.music.volume;
  auto aVol = panel.adjustRow(volRow, 1, st, folders);
  assert(aVol.settingsChanged && st.music.volume == oldVol + 5);
  auto aNext = panel.activateRow(nextRow, st, folders);
  assert(aNext.musicCommand == "next");

  // Tab 3 (Thư mục & Hệ thống): scroll through >10 folders and pick 2 folders
  panel.selectTab(3, st, folders);
  assert(panel.buildRows(st, folders).size() >= 14);
  panel.scrollBy(6, st, folders);
  assert(panel.scrollOffset() > 0);
  auto aPick1 = panel.activateRow(2, st, folders);  // All Folders is row 1? Let's locate by id
  (void)aPick1;
  st.folders.clear();
  auto rows3 = panel.buildRows(st, folders);
  int allIdx = -1, f0Idx = -1, f1Idx = -1;
  for (size_t i = 0; i < rows3.size(); ++i) {
    if (rows3[i].id == "folder_all") allIdx = static_cast<int>(i);
    if (rows3[i].id == "folder:Album 0") f0Idx = static_cast<int>(i);
    if (rows3[i].id == "folder:Album 1") f1Idx = static_cast<int>(i);
  }
  assert(allIdx >= 0 && f0Idx >= 0 && f1Idx >= 0);
  auto pickA = panel.activateRow(f0Idx, st, folders);
  auto pickB = panel.activateRow(f1Idx, st, folders);
  assert(pickA.requiresSlidesReload && pickB.requiresSlidesReload);
  assert(st.folders.size() == 2);

  // clamp() after external SSE update keeps focus & scroll intact
  int savedTab = panel.activeTab();
  int savedRow = panel.rowIndex();
  int savedScroll = panel.scrollOffset();
  panel.clamp(st, folders);
  assert(panel.activeTab() == savedTab);
  assert(panel.rowIndex() == savedRow);
  assert(panel.scrollOffset() == savedScroll);

  // Selecting All Folders clears filter
  auto pickAll = panel.activateRow(allIdx, st, folders);
  assert(pickAll.requiresSlidesReload);
  assert(st.folders.empty());

  // Back from DetailedTabs returns to ModeHub, then second Back closes panel
  auto backAct = panel.handleKey(lgs::NavKey::Back, st, folders);
  assert(!backAct.closePanel);
  assert(panel.view() == lgs::SettingsView::ModeHub);
  auto closeAct = panel.handleKey(lgs::NavKey::Back, st, folders);
  assert(closeAct.closePanel);

  // D-pad navigation reaches header Close button in ModeHub
  panel.open();
  assert(panel.view() == lgs::SettingsView::ModeHub);
  assert(panel.hubFocusIndex() == 0);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
  panel.handleKey(lgs::NavKey::Up, st, folders);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::Close);
  panel.handleKey(lgs::NavKey::Down, st, folders);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
  assert(panel.hubFocusIndex() == 0);
  panel.handleKey(lgs::NavKey::Right, st, folders);  // card 1
  assert(panel.hubFocusIndex() == 1);
  panel.handleKey(lgs::NavKey::Up, st, folders);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::Close);
  panel.handleKey(lgs::NavKey::Down, st, folders);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
  assert(panel.hubFocusIndex() == 1);
  panel.handleKey(lgs::NavKey::Up, st, folders);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::Close);
  auto hubHeaderClose = panel.handleKey(lgs::NavKey::Ok, st, folders);
  assert(hubHeaderClose.closePanel);

  // D-pad navigation reaches header Close and BackToHub buttons in DetailedTabs
  panel.openDetailedTabs(0, st, folders);
  assert(panel.view() == lgs::SettingsView::DetailedTabs);
  assert(panel.rowIndex() == 0);
  assert(!panel.focusOnTabBar());
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
  panel.handleKey(lgs::NavKey::Up, st, folders);  // row 0 -> tab bar
  assert(panel.focusOnTabBar());
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
  panel.handleKey(lgs::NavKey::Up, st, folders);  // tab bar -> Close
  assert(!panel.focusOnTabBar());
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::Close);
  panel.handleKey(lgs::NavKey::Down, st, folders);  // Close -> tab bar
  assert(panel.focusOnTabBar());
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
  panel.handleKey(lgs::NavKey::Up, st, folders);  // tab bar -> Close
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::Close);
  panel.handleKey(lgs::NavKey::Left, st, folders);  // Close -> BackToHub
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::BackToHub);
  panel.handleKey(lgs::NavKey::Right, st, folders);  // BackToHub -> Close
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::Close);
  auto detHeaderClose = panel.handleKey(lgs::NavKey::Ok, st, folders);
  assert(detHeaderClose.closePanel);
  panel.handleKey(lgs::NavKey::Left, st, folders);  // Close -> BackToHub
  auto detHeaderBack = panel.handleKey(lgs::NavKey::Ok, st, folders);
  assert(!detHeaderBack.closePanel);
  assert(panel.view() == lgs::SettingsView::ModeHub);
  assert(panel.headerFocus() == lgs::SettingsHeaderFocus::None);
}

void testRandomEffectsAndSwapPlanner() {
  // 17 transition grid cells starting with Random & RandomGentle
  const auto& grid = lgs::SettingsPanelState::gridTransitions();
  assert(grid.size() == 17);
  assert(grid[0] == lgs::TransitionType::Random);
  assert(grid[1] == lgs::TransitionType::RandomGentle);
  assert(lgs::gentleTransitions().size() == 5);

  // Backward-compatible parsing of legacy kenBurns boolean + new fields
  auto legacyOn = lgs::parseSettingsJson(R"({"kenBurns":true,"transitionDurationSec":1.3})");
  assert(legacyOn.kenBurns == true);
  assert(legacyOn.kenBurnsMode == lgs::KenBurnsMode::Random);
  assert(legacyOn.transitionDurationMode == lgs::TransitionDurationMode::Fixed);
  assert(legacyOn.frameUpdateMode == lgs::FrameUpdateMode::WholeFrame);

  auto legacyOff = lgs::parseSettingsJson(R"({"kenBurns":false})");
  assert(legacyOff.kenBurns == false);
  assert(legacyOff.kenBurnsMode == lgs::KenBurnsMode::Off);

  auto explicitFx = lgs::parseSettingsJson(R"({
    "transitionType": "random-gentle",
    "transitionDurationMode": "random",
    "kenBurnsMode": "pan-horizontal",
    "kenBurns": false,
    "frameUpdateMode": "single-cell"
  })");
  assert(explicitFx.transitionType == lgs::TransitionType::RandomGentle);
  assert(explicitFx.transitionDurationMode == lgs::TransitionDurationMode::Random);
  assert(explicitFx.kenBurnsMode == lgs::KenBurnsMode::PanHorizontal);
  assert(explicitFx.kenBurns == true);
  assert(explicitFx.frameUpdateMode == lgs::FrameUpdateMode::SingleCell);
  auto wire = lgs::serializeSettingsPatch(explicitFx);
  assert(wire.find("\"random-gentle\"") != std::string::npos);
  assert(wire.find("\"pan-horizontal\"") != std::string::npos);
  assert(wire.find("\"frameUpdateMode\":\"single-cell\"") != std::string::npos);
  assert(wire.find("\"transitionDurationMode\":\"random\"") != std::string::npos);

  // frameUpdateMode stays outside preset detection
  lgs::Settings df;
  lgs::applyDisplayPreset(df, lgs::DisplayPreset::DigitalFrame);
  df.frameUpdateMode = lgs::FrameUpdateMode::SingleCell;
  assert(lgs::detectDisplayPreset(df) == lgs::DisplayPreset::DigitalFrame);

  // Non-repeating resolvers
  auto gPick = lgs::resolveTransitionType(
      lgs::TransitionType::RandomGentle, lgs::TransitionType::Fade, true, [] { return 0.0; });
  assert(gPick != lgs::TransitionType::Fade);
  auto durLow = lgs::resolveTransitionDurationSec(explicitFx, [] { return 0.0; });
  auto durHi = lgs::resolveTransitionDurationSec(explicitFx, [] { return 0.999; });
  assert(approx(durLow, 0.7f, 0.01f));
  assert(approx(durHi, 1.5f, 0.01f));
  assert(lgs::resolveKenBurnsVariant(lgs::KenBurnsMode::Off, 2) == -1);
  assert(lgs::resolveKenBurnsVariant(lgs::KenBurnsMode::PanHorizontal, 2, [] { return 0.0; }) == 3);
  assert(lgs::resolveKenBurnsVariant(lgs::KenBurnsMode::Random, 0, [] { return 0.0; }) != 0);

  // CollageSwapPlanner rules
  std::vector<lgs::PhotoItem> pool = {
      {"p1", "p1.jpg", "A", 1000, 1500},
      {"p2", "p2.jpg", "A", 1000, 1500},
      {"p3", "p3.jpg", "A", 1000, 1500},
      {"p4", "p4.jpg", "A", 1000, 1500},
  };
  lgs::PlannedFrame pairFrame{"pair", {pool[0], pool[1]}, 1280};
  lgs::CollageSwapPlanner planner;
  assert(!planner.planNextStep(pairFrame, pool, lgs::FrameUpdateMode::WholeFrame, "pair").isSwap);
  auto sw1 = planner.planNextStep(pairFrame, pool, lgs::FrameUpdateMode::SingleCell, "smart-auto",
                                  [] { return 0.0; });
  assert(sw1.isSwap);
  assert(sw1.nextFrame.photos[0].id != sw1.nextFrame.photos[1].id);
  auto sw2 = planner.planNextStep(sw1.nextFrame, pool, lgs::FrameUpdateMode::SingleCell,
                                  "smart-auto", [] { return 0.0; });
  assert(sw2.isSwap);
  assert(sw2.cellIndex != sw1.cellIndex);
  auto sw3 = planner.planNextStep(sw2.nextFrame, pool, lgs::FrameUpdateMode::SingleCell,
                                  "smart-auto", [] { return 0.0; });
  assert(!sw3.isSwap);  // capped after cellCount swaps in smart-auto

  // SettingsPanel Tab 1 exposes new rows and ultra-smooth warning notice
  lgs::Settings st;
  st.performanceMode = lgs::PerformanceMode::UltraSmooth;
  lgs::SettingsPanelState panel;
  panel.openDetailedTabs(1, st, {});
  auto rows = panel.buildRows(st, {});
  bool hasSwap = false, hasDurMode = false, hasNotice = false;
  for (const auto& r : rows) {
    if (r.id == "frame_update_mode") hasSwap = true;
    if (r.id == "transition_duration_mode") hasDurMode = true;
    if (r.id == "perf_notice") hasNotice = true;
  }
  assert(hasSwap && hasDurMode && hasNotice);
}

void testSmartFocalCrop() {
  // Portrait 3:4 beach photo (face in lower half y=0.66) on 16:9 TV frame
  lgs::FocalPoint beachFace{0.52f, 0.66f, 0.60f, 0.72f, true, true};
  auto uvBeach = lgs::computeFillCropUv(1536, 2048, 1920.0f, 1080.0f, beachFace);
  const float cropH = (1536.0f / 2048.0f) / (1920.0f / 1080.0f);  // ~0.422
  assert(approx(uvBeach.v1 - uvBeach.v0, cropH, 0.005f));
  assert(uvBeach.v0 > 0.45f);  // shifted down well past centered 0.289
  assert(uvBeach.v0 <= beachFace.topY - 0.02f);  // headroom protected
  assert(uvBeach.v1 >= beachFace.bottomY);       // chin/face fully inside crop

  // Close-up face near top clamps safely to v0 = 0
  lgs::FocalPoint topFace{0.5f, 0.14f, 0.08f, 0.20f, true, true};
  auto uvTop = lgs::computeFillCropUv(1536, 2048, 1920.0f, 1080.0f, topFace);
  assert(uvTop.v0 >= 0.0f && approx(uvTop.v0, 0.0f, 0.001f));
  assert(uvTop.v1 <= 1.0f);

  // Landscape 16:9 photo cropped into narrow portrait pair cell pans horizontally toward focal.x
  lgs::FocalPoint rightSubj{0.85f, 0.5f, 0.5f, 0.5f, false, true};
  auto uvHoriz = lgs::computeFillCropUv(1920, 1080, 960.0f, 1080.0f, rightSubj);
  assert(uvHoriz.u0 > 0.45f && uvHoriz.u1 <= 1.0f);

  // Saliency fallback on uniform vs off-center contrast image
  std::vector<uint8_t> flat(64 * 64 * 4, 128);
  auto fFlat = lgs::computeSaliencyFocalPoint(flat.data(), 64, 64);
  assert(fFlat.valid && !fFlat.hasFaces);
  assert(approx(fFlat.x, 0.5f, 0.05f) && approx(fFlat.y, 0.5f, 0.05f));

  std::vector<uint8_t> contrast(64 * 64 * 4, 100);
  for (int y = 42; y < 58; ++y) {
    for (int x = 36; x < 54; ++x) {
      size_t idx = (static_cast<size_t>(y) * 64u + static_cast<size_t>(x)) * 4u;
      uint8_t v = ((x + y) % 2 == 0) ? 240 : 25;
      contrast[idx + 0] = v;
      contrast[idx + 1] = static_cast<uint8_t>(v * 0.6f);
      contrast[idx + 2] = static_cast<uint8_t>(v * 0.4f);
      contrast[idx + 3] = 255;
    }
  }
  auto fOff = lgs::computeSaliencyFocalPoint(contrast.data(), 64, 64);
  assert(fOff.x > 0.58f && fOff.y > 0.62f);

  // Smoke test CNN analyzeFocalPoint on synthetic 320x240 RGBA
  std::vector<uint8_t> synth(320 * 240 * 4, 90);
  auto fCnn = lgs::analyzeFocalPoint(synth.data(), 320, 240);
  assert(fCnn.valid);
  assert(fCnn.x >= 0.0f && fCnn.x <= 1.0f);
  assert(fCnn.y >= 0.0f && fCnn.y <= 1.0f);

  // parseSlidesJson parses optional focal payload
  auto slides = lgs::parseSlidesJson(R"({
    "frames": [{
      "layout": "single",
      "cellMaxResolution": 1920,
      "photos": [{
        "id": "b1",
        "filename": "beach.jpg",
        "width": 1536,
        "height": 2048,
        "focal": { "x": 0.52, "y": 0.68, "source": "attention" }
      }]
    }]
  })");
  assert(slides.frames.size() == 1);
  assert(slides.frames[0].photos[0].focal.valid);
  assert(approx(slides.frames[0].photos[0].focal.x, 0.52f, 0.01f));
  assert(approx(slides.frames[0].photos[0].focal.y, 0.68f, 0.01f));
}

void testSmartAutoBalance() {
  auto def = lgs::parseSettingsJson("{}");
  assert(def.smartAutoBalance == lgs::SmartAutoBalance::Balanced);
  auto cf = lgs::parseSettingsJson(R"({"smartAutoBalance":"collage-first"})");
  assert(cf.smartAutoBalance == lgs::SmartAutoBalance::CollageFirst);
  assert(lgs::serializeSettingsPatch(cf).find("\"smartAutoBalance\":\"collage-first\"") !=
         std::string::npos);

  // Stays outside preset detection
  lgs::Settings df;
  lgs::applyDisplayPreset(df, lgs::DisplayPreset::DigitalFrame);
  df.smartAutoBalance = lgs::SmartAutoBalance::SingleFirst;
  assert(lgs::detectDisplayPreset(df) == lgs::DisplayPreset::DigitalFrame);

  // SettingsPanel Tab 1 exposes smart_auto_balance and triggers slides reload
  lgs::Settings st;
  lgs::SettingsPanelState panel;
  panel.openDetailedTabs(1, st, {});
  auto rows = panel.buildRows(st, {});
  int balRow = -1;
  for (size_t i = 0; i < rows.size(); ++i) {
    if (rows[i].id == "smart_auto_balance") balRow = static_cast<int>(i);
  }
  assert(balRow >= 0);
  auto act = panel.adjustRow(balRow, 1, st, {});
  assert(act.settingsChanged && act.requiresSlidesReload);
  assert(st.smartAutoBalance == lgs::SmartAutoBalance::CollageFirst);
}

void testPendingFrameTimerAndLoader() {
  // 1. Timer advances normally and holds elapsed at duration when triggering auto-advance
  auto t1 = lgs::stepAutoSlideTimer(9.5f, 10.0f, 0.25f, false, true, false, false);
  assert(approx(t1.elapsedSec, 9.75f, 0.001f));
  assert(!t1.shouldAutoAdvance);

  auto t2 = lgs::stepAutoSlideTimer(t1.elapsedSec, 10.0f, 0.5f, false, true, false, false);
  assert(approx(t2.elapsedSec, 10.0f, 0.001f));
  assert(t2.shouldAutoAdvance);

  // 2. While waiting for a pending frame/swap, timer MUST hold at duration and never re-trigger
  float elapsed = t2.elapsedSec;
  for (int i = 0; i < 30; ++i) {
    auto held = lgs::stepAutoSlideTimer(elapsed, 10.0f, 1.0f, false, true, false, true);
    assert(approx(held.elapsedSec, 10.0f, 0.001f));
    assert(!held.shouldAutoAdvance);
    elapsed = held.elapsedSec;
  }

  // Paused / disconnected / no current frame hold state without advancing
  auto pausedStep = lgs::stepAutoSlideTimer(4.0f, 10.0f, 1.0f, true, true, false, false);
  assert(approx(pausedStep.elapsedSec, 4.0f, 0.001f));
  assert(!pausedStep.shouldAutoAdvance);

  auto discStep = lgs::stepAutoSlideTimer(4.0f, 10.0f, 1.0f, false, true, true, false);
  assert(approx(discStep.elapsedSec, 4.0f, 0.001f));
  assert(!discStep.shouldAutoAdvance);

  // 3. ImageLoader tracks queued keys, promotes existing key on highPriority, clears cleanly
  lgs::ImageLoader loader;
  lgs::PlannedFrame f1;
  f1.layout = "single";
  f1.cellMaxResolution = 1920;
  lgs::PhotoItem p1;
  p1.id = "p1";
  f1.photos.push_back(p1);

  assert(!loader.isTracked("frame-1"));
  loader.requestFrame("frame-1", "http://127.0.0.1:1", f1, lgs::FitMode::Fill, false);
  assert(loader.isTracked("frame-1"));
  loader.requestFrame("frame-2", "http://127.0.0.1:1", f1, lgs::FitMode::Fill, false);
  loader.requestFrame("frame-1", "http://127.0.0.1:1", f1, lgs::FitMode::Fill, true);
  assert(loader.isTracked("frame-1"));
  assert(loader.isTracked("frame-2"));
  loader.clearQueue();
  assert(!loader.isTracked("frame-1"));
  assert(!loader.isTracked("frame-2"));

  // 4. DecodedFrame::hasValidCell detects frames where all cells failed to decode
  lgs::DecodedFrame df;
  assert(!df.hasValidCell());
  lgs::DecodedCell emptyCell;
  emptyCell.photoId = "bad";
  df.cells.push_back(emptyCell);
  assert(!df.hasValidCell());
  lgs::DecodedCell goodCell;
  goodCell.photoId = "ok";
  goodCell.main.width = 2;
  goodCell.main.height = 2;
  goodCell.main.rgba.assign(16, 255);
  df.cells.push_back(goodCell);
  assert(df.hasValidCell());
}

void testLifecycleBackConfigAndReset() {
  // 1. webOS Back and Exit keycode matching
  assert(lgs::isBackKeyCode(0, 482));             // SDL_SCANCODE_WEBOS_BACK
  assert(lgs::isBackKeyCode(482 | (1 << 30), 0)); // SDLK derived from scancode 482
  assert(lgs::isBackKeyCode(1073742094, 0));      // SDLK_AC_BACK
  assert(lgs::isBackKeyCode(27, 0));              // ESC
  assert(lgs::isBackKeyCode(8, 0));               // Backspace
  assert(lgs::isBackKeyCode(461, 0));             // webOS DOM keycode 461
  assert(lgs::isBackKeyCode(0, 158));             // Linux KEY_BACK
  assert(lgs::isBackKeyCode(0x1008FF26, 0));      // XF86Back
  assert(!lgs::isBackKeyCode(13, 40));            // Enter
  assert(!lgs::isBackKeyCode(32, 44));            // Space
  assert(!lgs::isBackKeyCode(1073741904, 80));    // Left arrow

  assert(lgs::isExitKeyCode(0, 505));             // SDL_SCANCODE_WEBOS_EXIT
  assert(lgs::isExitKeyCode(505 | (1 << 30), 0));
  assert(!lgs::isExitKeyCode(0, 482));

  // 2. resolveWritableConfigPath skips unwritable dir and prefers existing file in writable dir
  char tmpl[] = "/tmp/lgs-cfg-test-XXXXXX";
  char* rootC = mkdtemp(tmpl);
  assert(rootC != nullptr);
  std::string root(rootC);
  std::string roDir = root + "/ro";
  std::string rwDir = root + "/rw";
  std::string rwDir2 = root + "/rw2";
  mkdir(roDir.c_str(), 0755);
  mkdir(rwDir.c_str(), 0755);
  mkdir(rwDir2.c_str(), 0755);
  chmod(roDir.c_str(), 0555);

  std::string chosen = lgs::resolveWritableConfigPath({
      roDir + "/config.json",
      rwDir + "/config.json",
      rwDir2 + "/config.json"
  });
  assert(chosen == rwDir + "/config.json");

  // Prefer existing file in a later writable dir
  std::string existingPath = rwDir2 + "/config.json";
  {
    FILE* f = std::fopen(existingPath.c_str(), "wb");
    assert(f != nullptr);
    std::fputs("{}", f);
    std::fclose(f);
  }
  std::string chosenExisting = lgs::resolveWritableConfigPath({
      roDir + "/config.json",
      rwDir + "/config.json",
      existingPath
  });
  assert(chosenExisting == existingPath);

  // 3. ConfigStore round-trip + reset keeps serverUrl and deviceId
  {
    lgs::ConfigStore store(existingPath);
    assert(store.saveServerUrl("http://192.168.1.26:3456"));
    std::string devId = store.loadOrCreateDeviceId("lgtv");
    lgs::Settings custom;
    custom.layoutMode = "grid4";
    custom.music.enabled = false;
    custom.music.volume = 85;
    custom.music.order = lgs::MusicOrder::NameAsc;
    assert(store.saveLocalSettings(custom, 5555));

    // Reload from fresh ConfigStore instance
    lgs::ConfigStore reloaded(existingPath);
    assert(reloaded.loadServerUrl() == "http://192.168.1.26:3456");
    assert(reloaded.loadOrCreateDeviceId("lgtv") == devId);
    auto snap = reloaded.loadLocalSettings();
    assert(snap.hasLocal && snap.updatedAt == 5555);
    assert(snap.settings.layoutMode == "grid4");
    assert(!snap.settings.music.enabled && snap.settings.music.volume == 85);
    assert(snap.settings.music.order == lgs::MusicOrder::NameAsc);

    // Reset settings keeps serverUrl & deviceId
    assert(reloaded.saveLocalSettings(lgs::Settings{}, 6666));
    auto afterReset = reloaded.loadLocalSettings();
    assert(afterReset.hasLocal && afterReset.updatedAt == 6666);
    assert(afterReset.settings.layoutMode == "smart-auto");
    assert(afterReset.settings.music.enabled && afterReset.settings.music.volume == 40);
    assert(reloaded.loadServerUrl() == "http://192.168.1.26:3456");
    assert(reloaded.loadOrCreateDeviceId("lgtv") == devId);
  }

  chmod(roDir.c_str(), 0755);
  std::remove(existingPath.c_str());
  rmdir(roDir.c_str());
  rmdir(rwDir.c_str());
  rmdir(rwDir2.c_str());
  rmdir(root.c_str());

  // 4. SettingsPanel Tab 3 has reset_defaults action row that requests confirmation without mutating
  lgs::Settings s;
  s.layoutMode = "grid4";
  lgs::SettingsPanelState panel;
  panel.openDetailedTabs(3, s, {});
  auto rows = panel.buildRows(s, {});
  int resetRow = -1;
  for (size_t i = 0; i < rows.size(); ++i) {
    if (rows[i].id == "reset_defaults") resetRow = static_cast<int>(i);
  }
  assert(resetRow >= 0);
  auto act = panel.activateRow(resetRow, s, {});
  assert(act.requestResetDefaults);
  assert(!act.settingsChanged);
  assert(s.layoutMode == "grid4");

  // 5. httpGet with pre-set cancel flag aborts immediately (< 50ms)
  std::atomic<bool> cancel{true};
  auto t0 = std::chrono::steady_clock::now();
  auto resp = lgs::httpGet("http://192.0.2.1:3456/api/status", 5000, &cancel);
  auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::steady_clock::now() - t0)
                .count();
  assert(!resp.ok());
  assert(ms < 100);
}

void testPreloadPeekAndQueueCapacity() {
  // 1. CollageSwapPlanner::peekNextStep returns identical result consumed by planNextStep
  lgs::CollageSwapPlanner planner;
  lgs::PhotoItem p1{"p1", "p1.jpg", "Trip", 1000, 1500, "", ""};
  lgs::PhotoItem p2{"p2", "p2.jpg", "Trip", 1000, 1500, "", ""};
  lgs::PhotoItem p3{"p3", "p3.jpg", "Trip", 1000, 1500, "", ""};
  lgs::PhotoItem p4{"p4", "p4.jpg", "Trip", 1000, 1500, "", ""};
  std::vector<lgs::PhotoItem> pool = {p1, p2, p3, p4};
  lgs::PlannedFrame pair;
  pair.layout = "pair";
  pair.photos = {p1, p2};

  auto peek1 = planner.peekNextStep(pair, pool, lgs::FrameUpdateMode::SingleCell, "pair", [] { return 0.1; });
  auto peek2 = planner.peekNextStep(pair, pool, lgs::FrameUpdateMode::SingleCell, "pair", [] { return 0.9; });
  assert(peek1.isSwap && peek2.isSwap);
  assert(peek1.cellIndex == peek2.cellIndex);
  assert(peek1.nextFrame.photos[static_cast<size_t>(peek1.cellIndex)].id ==
         peek2.nextFrame.photos[static_cast<size_t>(peek2.cellIndex)].id);

  auto consumed = planner.planNextStep(pair, pool, lgs::FrameUpdateMode::SingleCell, "pair", [] { return 0.9; });
  assert(consumed.isSwap);
  assert(consumed.cellIndex == peek1.cellIndex);
  assert(consumed.nextFrame.photos[static_cast<size_t>(consumed.cellIndex)].id ==
         peek1.nextFrame.photos[static_cast<size_t>(peek1.cellIndex)].id);

  planner.reset();
  auto afterReset = planner.peekNextStep(pair, pool, lgs::FrameUpdateMode::SingleCell, "pair", [] { return 0.1; });
  assert(afterReset.isSwap);

  // 2. ImageLoader tracks up to 6 queued jobs (3 lookahead frames + swap cell + high-priority live frame)
  lgs::ImageLoader loader;
  lgs::PlannedFrame f;
  f.layout = "single";
  f.cellMaxResolution = 1280;
  f.photos = {p1};
  loader.requestFrame("lookahead-1", "http://127.0.0.1:1", f, lgs::FitMode::Fill, false);
  loader.requestFrame("lookahead-2", "http://127.0.0.1:1", f, lgs::FitMode::Fill, false);
  loader.requestFrame("lookahead-3", "http://127.0.0.1:1", f, lgs::FitMode::Fill, false);
  loader.requestSingleCell("swap-next", "http://127.0.0.1:1", p2, 1280, lgs::FitMode::Fill, false);
  loader.requestFrame("live-high", "http://127.0.0.1:1", f, lgs::FitMode::Fill, true);
  assert(loader.isTracked("live-high"));
  assert(loader.isTracked("lookahead-1"));
  assert(loader.isTracked("lookahead-2"));
  assert(loader.isTracked("lookahead-3"));
  assert(loader.isTracked("swap-next"));
  loader.clearQueue();
}

}  // namespace

int main() {
  testSettingsAndDuration();
  testSlidesParsing();
  testFrameHistory();
  testCellRects();
  testConfigStoreAndUrl();
  testNetParsersAndQr();
  testUtf8AndOverlayAndKeypad();
  testTransitionsMusicAndLslp();
  testFullSettingsFoldersAndPanel();
  testRandomEffectsAndSwapPlanner();
  testSmartFocalCrop();
  testSmartAutoBalance();
  testPendingFrameTimerAndLoader();
  testLifecycleBackConfigAndReset();
  testPreloadPeekAndQueueCapacity();
  std::cout << "All slideshow_core tests passed!" << std::endl;
  return 0;
}
