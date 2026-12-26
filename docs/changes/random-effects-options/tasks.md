---
change: random-effects-options
---

# Tasks

## 1. Lược đồ dùng chung & Đồng bộ Media Server

- [x] 1.1 Mở rộng lược đồ và bộ chọn hiệu ứng dùng chung (`shared/`) với `random-gentle`, `kenBurnsMode`, `transitionDurationMode`, `frameUpdateMode` — verify: `npx vitest run tests/shared/settings-schema.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-043, REQ-TV-SLIDESHOW-044, REQ-TV-SLIDESHOW-045, REQ-TV-SLIDESHOW-046, REQ-SETTINGS-SYNC-013
  - Files: modify `shared/types.ts`, modify `shared/settings-schema.ts`, modify `tests/shared/settings-schema.test.ts`
  - Steps: viết test đỏ cho `random-gentle`, `kenBurnsMode` (6 chế độ + ánh xạ `kenBurns: boolean` cũ), `transitionDurationMode` (`fixed`/`random` trong `0.7–1.5s`), `frameUpdateMode` (mặc định `whole-frame`, giữ ngoài `DisplayPresetSpec`) và hàm chọn không lặp → chạy thấy fail → cài đặt tối thiểu → chạy xanh → commit

- [x] 1.2 Kiểm chứng và bảo toàn lưu trữ bền vững theo thiết bị cùng đồng bộ hai chiều trên Media Server — verify: `npx vitest run tests/server/api-sync.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-013
  - Files: modify `server/src/settings-store.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test đỏ kiểm tra lưu/đọc theo `deviceId`, phát SSE `settings:updated` cho các trường hiệu ứng mới và nạp tệp cấu hình cũ → chạy thấy fail → chỉnh `settings-store.ts` nếu cần → chạy xanh → commit

## 2. Ứng dụng TV Web (`tv-app/`) & Trang `/config` (`mobile-ui/`)

- [x] 2.1 Cài đặt `CollageSwapPlanner`, 6 hướng Ken Burns an toàn Fill, thời lượng chuyển cảnh ngẫu nhiên và `SlideRenderer.swapCell` trên TV Web — verify: `npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-043, REQ-TV-SLIDESHOW-044, REQ-TV-SLIDESHOW-045, REQ-TV-SLIDESHOW-046
  - Files: modify `tv-app/src/collage.ts`, modify `tv-app/src/transitions.ts`, modify `tv-app/public/styles.css`, modify `tv-app/src/main.ts`, modify `tests/tv/collage-playlist.test.ts`
  - Steps: viết test đỏ cho `CollageSwapPlanner` (chọn ô không lặp, không trùng ảnh đang hiện, chế độ `random`, giới hạn chuỗi trong `smart-auto`/`mix`, fallback thư viện nhỏ) và `buildFrameRenderSpec` (`random-gentle`, 6 hướng Ken Burns, thời lượng random `0.7–1.5s`) → chạy thấy fail → cài đặt tối thiểu kèm CSS Chromium 68 → chạy xanh → commit

- [ ] 2.2 Cập nhật giao diện Cài đặt TV Web và trang `/config` với đầy đủ tuỳ chọn mới và cảnh báo chế độ Siêu mượt — verify: `npx vitest run tests/tv/remote-overlay.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-043, REQ-TV-SLIDESHOW-044, REQ-TV-SLIDESHOW-045, REQ-TV-SLIDESHOW-046, REQ-SETTINGS-SYNC-013
  - Files: modify `tv-app/src/ui-controls.ts`, modify `mobile-ui/public/index.html`, modify `mobile-ui/public/styles.css`, modify `mobile-ui/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test đỏ cho thứ tự `Ngẫu nhiên` / `Ngẫu nhiên êm dịu`, 6 chế độ Ken Burns, chế độ thời lượng chuyển cảnh `Ngẫu nhiên`, `Kiểu đổi ảnh khung ghép` và ghi chú cảnh báo khi bật *Siêu mượt* → chạy thấy fail → cập nhật UI → chạy xanh → commit

## 3. Ứng dụng TV Gốc (`tv-native/`)

- [ ] 3.1 Mở rộng lõi C++ (`models`, `settings_panel`) cho các tuỳ chọn hiệu ứng ngẫu nhiên, `CollageSwapPlanner`, lưới 17 hiệu ứng và cảnh báo Siêu mượt — verify: `cmake --build tv-native/build-mac --target core_tests && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-043, REQ-TV-SLIDESHOW-044, REQ-TV-SLIDESHOW-045, REQ-TV-SLIDESHOW-046, REQ-SETTINGS-SYNC-013
  - Files: modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/settings_panel.hpp`, modify `tv-native/src/settings_panel.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: viết test đỏ trong `core_tests.cpp` cho parse/serialize tương thích ngược, bộ chọn không lặp, `CollageSwapPlanner` và `SettingsPanelState` (lưới 17 ô bắt đầu bằng *Ngẫu nhiên* & *Ngẫu nhiên êm dịu*, các dòng mới, dòng cảnh báo *Siêu mượt*) → chạy thấy fail → cài đặt tối thiểu → chạy xanh → commit

- [ ] 3.2 Cài đặt 6 hướng Ken Burns, chuyển cảnh GPU theo 1 ô (`GlRenderer::commitCellSwap`), tải nền 1 ô ảnh, vẽ lưới 17 hiệu ứng và nối luồng chính `main.cpp` — verify: `npm run build:sim && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-043, REQ-TV-SLIDESHOW-044, REQ-TV-SLIDESHOW-045, REQ-TV-SLIDESHOW-046
  - Files: modify `tv-native/src/image_loader.hpp`, modify `tv-native/src/image_loader.cpp`, modify `tv-native/src/gl_renderer.hpp`, modify `tv-native/src/gl_renderer.cpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/src/main.cpp`
  - Steps: bổ sung tải đơn ô trong `ImageLoader` → cài đặt `commitCellSwap` bằng cặp FBO sẵn có kết hợp `glScissor` và 6 hướng Ken Burns an toàn Fill trong `GlRenderer` → vẽ lưới 4×5 (17 ô) và dòng ghi chú màu hổ phách trong `TextRenderer` → nối `CollageSwapPlanner` + `FrameHistory` vào `main.cpp` → build simulator và chạy `ctest` xanh → commit

## 4. Đóng gói & Kiểm chứng toàn diện

- [ ] 4.1 Build đủ bản Web, Server, macOS Simulator, Native ARMv7 `.ipk`, chạy toàn bộ kiểm thử/validator và cập nhật trạng thái `implemented` — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure && /Users/kien/.agents/skills/productflow/scripts/pf-validate`
  - Requirements: REQ-TV-SLIDESHOW-043, REQ-TV-SLIDESHOW-044, REQ-TV-SLIDESHOW-045, REQ-TV-SLIDESHOW-046, REQ-SETTINGS-SYNC-013
  - Files: modify `docs/changes/random-effects-options/change.md`, modify `docs/changes/random-effects-options/tasks.md`
  - Steps: chạy build/đóng gói theo đúng thứ tự (`build` → `package:ipk` → `build:sim` → `build:native` → `package:ipk:native`) → chạy `typecheck`, `vitest`, `ctest`, `pf-validate` → đánh dấu `status: implemented` và tick hoàn tất → commit
