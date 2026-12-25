---
change: native-webos-tv-app
---

# Tasks

## 1. Tự phát hiện LAN trên Media Server & Thư viện lõi C++17 (slideshow_core)

- [ ] 1.1 Bổ sung dịch vụ phản hồi dò tìm mạng LAN UDP (cổng 41234) trên Media Server — verify: `npx vitest run tests/server/discovery.test.ts`
  - Requirements: REQ-MEDIA-SERVER-015
  - Files: create `server/src/discovery.ts`, modify `server/src/index.ts`, create `tests/server/discovery.test.ts`
  - Steps: viết test kiểm tra gửi gói UDP `LG_SLIDESHOW_DISCOVER_V1` nhận lại JSON chứa `url`, `port`, `state`, `photoCount` và đóng socket sạch khi dừng → chạy thấy fail → implement `server/src/discovery.ts` và tích hợp vào `server/src/index.ts` → chạy xanh → commit
- [ ] 1.2 Khởi tạo dự án CMake tv-native, vendored single-header deps và thư viện lõi slideshow_core kèm unit test host (ctest) — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-025, REQ-TV-SLIDESHOW-026, REQ-TV-SLIDESHOW-027
  - Files: create `tv-native/CMakeLists.txt`, create `tv-native/third_party/stb_image.h`, create `tv-native/third_party/stb_truetype.h`, create `tv-native/third_party/json.hpp`, create `tv-native/third_party/qrcodegen.h`, create `tv-native/third_party/qrcodegen.c`, create `tv-native/assets/font.ttf`, create `tv-native/src/models.hpp`, create `tv-native/src/models.cpp`, create `tv-native/src/config_store.hpp`, create `tv-native/src/config_store.cpp`, create `tv-native/src/net.hpp`, create `tv-native/src/net.cpp`, create `tv-native/tests/core_tests.cpp`
  - Steps: tải/vendor thư viện single-header và font tiếng Việt → viết `core_tests.cpp` kiểm tra parse JSON `/api/slides` + `/api/settings`, `resolveSlideDurationSec`, `FrameHistory`, tính toạ độ 5 bố cục ghép ảnh, giải mã HTTP chunked + SSE event, lưu/đọc `config_store`, và tạo ma trận QR → chạy biên dịch/test thấy fail → implement `models`, `config_store`, `net` → chạy xanh toàn bộ `ctest` → commit

## 2. Engine OpenGL ES 2.0 60fps, giao diện Remote/QR tiếng Việt & đóng gói .ipk ARMv7

- [ ] 2.1 Xây dựng image_loader đa luồng nền, gl_renderer OpenGL ES 2.0 60fps, text_renderer tiếng Việt + QR và ứng dụng chính SDL2 Wayland — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-024, REQ-TV-SLIDESHOW-025, REQ-TV-SLIDESHOW-026, REQ-TV-SLIDESHOW-027, REQ-TV-SLIDESHOW-028
  - Files: create `tv-native/src/image_loader.hpp`, create `tv-native/src/image_loader.cpp`, create `tv-native/src/gl_renderer.hpp`, create `tv-native/src/gl_renderer.cpp`, create `tv-native/src/text_renderer.hpp`, create `tv-native/src/text_renderer.cpp`, create `tv-native/src/main.cpp`, modify `tv-native/CMakeLists.txt`, modify `tv-native/tests/core_tests.cpp`
  - Steps: bổ sung test trong `core_tests.cpp` cho bộ giải mã UTF-8 tiếng Việt, định dạng lớp phủ 2 góc dưới tách biệt (`DD/MM/YYYY HH:mm`, `📍 location`, pixel-shift), và điều hướng Quick Control Bar + IP keypad → chạy fail → implement `image_loader` (decode JPEG nền), `gl_renderer` (collage 1–4 ô, 6 chuyển cảnh, Ken Burns độc lập từng ô, `glDeleteTextures` khung cũ), `text_renderer` (font tiếng Việt + QR + thanh điều khiển + bàn phím IP) và `main.cpp` (SDL2 Wayland, `argv[1]` JSON, keep-awake, D-pad/Magic Remote, SSE live sync) → chạy xanh `ctest` → commit
- [ ] 2.2 Tạo Docker cross-compile ARMv7 (webosbrew + SDL-webOS), script đóng gói .ipk native và kiểm thử toàn hệ thống — verify: `npm run build && npm run build:native && npm run package:ipk && npm run package:ipk:native && npm run typecheck && npx vitest run`
  - Requirements: REQ-TV-SLIDESHOW-024
  - Files: create `tv-native/Dockerfile`, create `tv-native/webos/appinfo.json`, create `scripts/package-native-ipk.mjs`, modify `package.json`, create `tests/packaging/native-ipk.test.ts`
  - Steps: viết test `tests/packaging/native-ipk.test.ts` kiểm tra gói `dist/com.lgslideshow.app_2.0.0_arm.ipk` chứa `appinfo.json` (`type: "native"`, `main: "lg-slideshow"`), binary ELF ARM hợp lệ (header `\x7fELF`, machine ARM `40`, quyền thực thi `0755`), `assets/font.ttf` và icon PNG → chạy thấy fail → tạo `tv-native/Dockerfile`, `appinfo.json`, `scripts/package-native-ipk.mjs` và script npm `build:native` / `package:ipk:native` → chạy biên dịch ARMv7 qua Docker, đóng gói cả 2 `.ipk` và chạy xanh toàn bộ test + typecheck → commit
