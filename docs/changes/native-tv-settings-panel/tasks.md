---
change: native-tv-settings-panel
---

# Tasks

## 1. Lõi đồng bộ cấu hình đầy đủ và máy trạng thái bảng Cài đặt 4 thẻ (`slideshow_core`)

- [ ] 1.1 Mở rộng models (parse/serialize đầy đủ Settings, /api/folders, chọn thư mục) và xây dựng SettingsPanelState (4 thẻ, chỉnh Trái/Phải/OK, lưới 4×4 16 hiệu ứng, cuộn thư mục) kèm unit test host — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-032, REQ-TV-SLIDESHOW-033, REQ-SETTINGS-SYNC-008
  - Files: modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, create `tv-native/src/settings_panel.hpp`, create `tv-native/src/settings_panel.cpp`, modify `tv-native/CMakeLists.txt`, modify `tv-native/tests/core_tests.cpp`
  - Steps: viết test trong `tv-native/tests/core_tests.cpp` cho parse/serialize đầy đủ `Settings` (gồm `folders`, `includeSubfolders`, `slideDuration*`, `fitMode`, `gapSize`, `performanceMode`, `overlay`, `maxResolution`), `parseFoldersJson`, điều hướng 4 thẻ `SettingsPanelState`, chỉnh trực tiếp Trái/Phải/OK, lưới `4×4` chọn 16 hiệu ứng, cuộn chọn nhiều thư mục trên danh sách >10 mục và bảo toàn vị trí focus khi cấu hình cập nhật từ SSE → chạy thấy fail → implement `models.{hpp,cpp}`, `settings_panel.{hpp,cpp}` và cập nhật `CMakeLists.txt` → chạy xanh `ctest` → commit

## 2. Giao diện OpenGL ES 2.0 bảng Cài đặt 4 thẻ, tích hợp Remote/SSE và đóng gói ARMv7

- [ ] 2.1 Vẽ bảng Cài đặt 4 thẻ + lưới 16 hiệu ứng + cuộn thư mục trong text_renderer, tích hợp vào main.cpp (D-pad, Magic Remote, /api/folders, SSE giữ focus), biên dịch ARMv7 và kiểm thử toàn hệ thống — verify: `npm run build && npm run build:native && npm run package:ipk && npm run package:ipk:native && npm run typecheck && npx vitest run && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-032, REQ-TV-SLIDESHOW-033, REQ-SETTINGS-SYNC-008
  - Files: modify `tv-native/src/text_renderer.hpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/src/main.cpp`
  - Steps: thêm `SettingsHitTargets` và `drawSettingsModal` (4 thẻ, tối đa 8 dòng kèm thanh cuộn, lưới `4×4` 16 hiệu ứng, cắt gọn chuỗi dài) vào `text_renderer.{hpp,cpp}` → tích hợp `AppMode::SettingsPanel`, tải `/api/folders`, xử lý D-pad + Magic Remote click + SSE giữ focus vào `main.cpp` → chạy build web, cross-compile Docker ARMv7, kiểm tra `readelf -d` sạch `.so`, đóng gói cả 2 `.ipk` và chạy xanh toàn bộ `typecheck`, `vitest` và `ctest` → commit
