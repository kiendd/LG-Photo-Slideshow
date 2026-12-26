---
change: preset-first-settings-ui
---

# Tasks — preset-first-settings-ui

## 1. Giao diện Mode-First trên TV LG Native (`tv-native`)

- [x] 1.1 Bổ sung trạng thái 2 tầng (`ModeHub` / `DetailedTabs`), 4 thẻ chế độ, 3 lối tắt Thư mục/Nhạc và phím `Back` theo tầng trong `SettingsPanelState` — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-038
  - Files: modify `tv-native/src/settings_panel.hpp`, modify `tv-native/src/settings_panel.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: cập nhật/bổ sung unit test cho `ModeHub`, 4 thẻ chế độ, 3 lối tắt (*Thư mục ảnh*, *Nhạc nền*, *Âm lượng*), drill-down vào `DetailedTabs`/Tab 3 và `Back` theo tầng → build host thấy fail → cài đặt trong `settings_panel.{hpp,cpp}` → chạy `ctest` xanh → commit

- [x] 1.2 Vẽ giao diện 4 thẻ chế độ nổi bật, thanh lối tắt Thư mục/Nhạc, nút `← Chế độ` và nối điều khiển con trỏ Magic Remote trong `text_renderer` & `main.cpp` — verify: `cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure && npm run build:native`
  - Requirements: REQ-TV-SLIDESHOW-038
  - Files: modify `tv-native/src/text_renderer.hpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/src/main.cpp`
  - Steps: thêm `hubCards`/`hubShortcuts`/`backToHubBtn` vào `SettingsHitTargets`, vẽ màn hình `ModeHub` `2×2` và nút `← Chế độ`, nối hit-test con trỏ trong `main.cpp` → chạy `ctest` và cross-compile ARMv7 `npm run build:native` xanh → commit

## 2. Giao diện Mode-First trên Web TV (`tv-app`) và điện thoại (`/config`)

- [ ] 2.1 Nâng cấp `TvControlsUi` trên Web TV sang màn hình Mode-First 2 tầng (`hub` / `details`), lối tắt Thư mục/Nhạc và `Back` theo tầng — verify: `npx vitest run tests/tv/remote-overlay.test.ts && npm run typecheck`
  - Requirements: REQ-TV-SLIDESHOW-038
  - Files: modify `tv-app/src/ui-controls.ts`, modify `tv-app/src/main.ts`, modify `tv-app/public/styles.css`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test cho `TvControlsUi` view `hub`/`details`, đổi chế độ ngay, drill-down và `handleBack()` → chạy thấy fail → cài đặt tương thích Chromium 68 (chỉ `grid-gap`, không `aspect-ratio`/`backdrop-filter`/`filter: blur(`) → chạy xanh + typecheck → commit

- [ ] 2.2 Nâng cấp `/config` trên điện thoại với 4 thẻ chế độ nổi bật, giữ mở Thư mục & Nhạc nền và tự thu gọn/mở rộng nhóm tuỳ chỉnh chi tiết — verify: `npx vitest run tests/server/api-sync.test.ts && npm run typecheck && npm run build`
  - Requirements: REQ-TV-SLIDESHOW-039
  - Files: modify `mobile-ui/public/index.html`, modify `mobile-ui/public/styles.css`, modify `mobile-ui/src/main.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: cập nhật assertion `/config` HTML trong `api-sync.test.ts` → cập nhật `index.html`, `styles.css`, `main.ts` với 4 thẻ đầu trang + `#detailed-settings-group` tự thu gọn theo chế độ → chạy test, typecheck và build xanh → commit

## 3. Đóng gói và kiểm thử tổng thể

- [ ] 3.1 Đóng gói lại cả hai file `.ipk` và chạy toàn bộ bộ kiểm thử tự động — verify: `npm run build && npm run package:ipk && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-038, REQ-TV-SLIDESHOW-039
  - Files: modify `docs/changes/preset-first-settings-ui/tasks.md`
  - Steps: build + đóng gói cả 2 `.ipk` + typecheck + toàn bộ vitest + host `ctest` → xác nhận 100% xanh → tick checkbox và commit
