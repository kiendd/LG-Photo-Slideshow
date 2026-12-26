---
change: smart-layout-fill-and-live-settings
---

# Tasks — smart-layout-fill-and-live-settings

## 1. Shared schema, di trú cấu hình và cân bằng Smart Auto

- [x] 1.1 Cập nhật lược đồ cấu hình dùng chung, preset 1 chạm và di trú một lần `fit-blur` → `fill` — verify: `npx vitest run tests/shared/settings-schema.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-009, REQ-SETTINGS-SYNC-010, REQ-TV-SLIDESHOW-037
  - Files: modify `shared/types.ts`, modify `shared/settings-schema.ts`, modify `server/src/settings-store.ts`, modify `tests/shared/settings-schema.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết/cập nhật test kiểm tra mặc định `fill`, `showProgressBar: true`, `applyDisplayPreset`, `detectDisplayPreset` và di trú `schemaVersion: 2` (kèm giữ nguyên khi user đổi ngược lại `fit-blur`) → chạy thấy fail → cài đặt trong `shared/types.ts`, `shared/settings-schema.ts`, `server/src/settings-store.ts` → chạy xanh → commit

- [x] 1.2 Cân bằng thuật toán *Smart Auto* ưu tiên khung đơn cho panorama, Live Photo và ~50% ảnh ngang chuẩn — verify: `npx vitest run tests/server/layout-planner.test.ts`
  - Requirements: REQ-MEDIA-SERVER-019
  - Files: modify `server/src/layout-planner.ts`, modify `tests/server/layout-planner.test.ts`
  - Steps: bổ sung test cho Live Photo luôn `single`, album hỗn hợp 12 ngang + 6 dọc, 8 ngang (4 `single` + 1 `grid4`) và giữ nguyên test cũ (panorama, `trio-cols`, `pair`, `DaLat` `trio`) → chạy thấy fail → cập nhật `planSmartAutoGroup` → chạy xanh → commit

## 2. Ứng dụng Web TV (`tv-app`) và trang cấu hình di động (`/config`)

- [x] 2.1 Sửa hiển thị `Fill` không viền đen, khung đơn `0px` lề ngoài, thanh tiến trình bền vững kèm tuỳ chọn ẩn/hiện, áp dụng tức thì và 3 chế độ có sẵn trên Web TV — verify: `npx vitest run tests/tv/collage-playlist.test.ts tests/tv/remote-overlay.test.ts && npm run typecheck`
  - Requirements: REQ-TV-SLIDESHOW-034, REQ-TV-SLIDESHOW-035, REQ-TV-SLIDESHOW-036, REQ-TV-SLIDESHOW-037, REQ-SETTINGS-SYNC-010
  - Files: modify `tv-app/src/transitions.ts`, modify `tv-app/public/styles.css`, modify `tv-app/src/overlay.ts`, modify `tv-app/src/main.ts`, modify `tv-app/src/ui-controls.ts`, modify `tests/tv/collage-playlist.test.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: bổ sung test `layout-single` không `padding`, `setShowProgressBar` và nhãn preset/`fill` → chạy thấy fail → cập nhật code giữ tương thích Chromium 68 (không `filter: blur(`, `backdrop-filter`, `aspect-ratio`, bare `gap:`) → chạy xanh + typecheck → commit

- [x] 2.2 Bổ sung thẻ *Chế độ trình chiếu nhanh*, toggle *Hiện thanh tiến trình*, nhãn `fitMode` rõ nghĩa và sửa selector nút gợi ý thời gian trên `/config` — verify: `npm run typecheck && npm run build`
  - Requirements: REQ-TV-SLIDESHOW-037, REQ-SETTINGS-SYNC-009, REQ-SETTINGS-SYNC-010
  - Files: modify `mobile-ui/public/index.html`, modify `mobile-ui/public/styles.css`, modify `mobile-ui/src/main.ts`
  - Steps: thêm thẻ 3 nút chế độ + badge trạng thái, checkbox `showProgressBar`, cập nhật nhãn `fitMode`, đổi selector preset thời gian sang `[data-min]` → chạy typecheck và build xanh → commit

## 3. Ứng dụng TV LG Native (`tv-native`)

- [x] 3.1 Cập nhật mô hình dữ liệu, preset 1 chạm, `showProgressBar`, mặc định `FitMode::Fill` và giao diện logic `SettingsPanelState` — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF -DBUILD_TESTS=ON && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-034, REQ-TV-SLIDESHOW-035, REQ-TV-SLIDESHOW-037, REQ-SETTINGS-SYNC-009, REQ-SETTINGS-SYNC-010
  - Files: modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/settings_panel.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: cập nhật và bổ sung unit test trong `core_tests.cpp` → build host thấy fail → cài đặt trong `models.{hpp,cpp}` và `settings_panel.cpp` → build host & `ctest` xanh → commit

- [x] 3.2 Sửa Ken Burns an toàn khi `Fill`, thêm `applyLiveSettings`/`currentNeedsBlur`, thanh tiến trình `6px` rõ cả ở *Siêu mượt* và nút *Chế độ* trên Quick Bar Native TV — verify: `cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure && npm run build:native`
  - Requirements: REQ-TV-SLIDESHOW-034, REQ-TV-SLIDESHOW-035, REQ-TV-SLIDESHOW-036, REQ-TV-SLIDESHOW-037
  - Files: modify `tv-native/src/gl_renderer.hpp`, modify `tv-native/src/gl_renderer.cpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/src/main.cpp`
  - Steps: cập nhật `gl_renderer`, `text_renderer`, `main.cpp` (giữ 12 nút Quick Bar bằng cách thay ô *Ken Burns* thành *Chế độ: ...*, giữ công tắc *Ken Burns* ở Cài đặt thẻ 1) → chạy `ctest` và cross-compile ARMv7 `npm run build:native` xanh → commit

## 4. Đóng gói và kiểm thử tổng thể

- [ ] 4.1 Đóng gói lại cả hai file `.ipk` và chạy toàn bộ bộ kiểm thử tự động — verify: `npm run build && npm run package:ipk && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-MEDIA-SERVER-019, REQ-TV-SLIDESHOW-034, REQ-TV-SLIDESHOW-035, REQ-TV-SLIDESHOW-036, REQ-TV-SLIDESHOW-037, REQ-SETTINGS-SYNC-009, REQ-SETTINGS-SYNC-010
  - Files: modify `docs/changes/smart-layout-fill-and-live-settings/tasks.md`
  - Steps: chạy build + đóng gói cả 2 `.ipk` + typecheck + toàn bộ vitest + host `ctest` → xác nhận 100% xanh → tick checkbox và commit
