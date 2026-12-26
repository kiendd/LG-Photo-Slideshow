---
change: tv-lifecycle-back-config-reset
---

# Tasks

## 1. Media Server Reset API

- [x] 1.1 Thêm `resetForDevice` và endpoint `POST /api/settings/reset` kèm kiểm thử cô lập theo thiết bị — verify: `npx vitest run tests/server/api-sync.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-015
  - Files: modify `server/src/settings-store.ts`, modify `server/src/app.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test đỏ cho `POST /api/settings/reset` (reset `tv-a` về mặc định, xoá `extras`, giữ `deviceName`, broadcast SSE, không chạm `tv-b`) → implement tối thiểu → chạy xanh → commit

## 2. Web TV & Mobile /config

- [x] 2.1 Hoàn thiện ngắt nhạc khi ẩn/thoát, chặn phím Back ở màn Setup và nút Khôi phục mặc định có xác nhận trên Web TV và `/config` — verify: `npm run typecheck && npx vitest run tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-051, REQ-TV-SLIDESHOW-052, REQ-SETTINGS-SYNC-015
  - Files: modify `tv-app/src/remote.ts`, modify `tv-app/src/api.ts`, modify `tv-app/src/overlay.ts`, modify `tv-app/src/ui-controls.ts`, modify `tv-app/src/main.ts`, modify `mobile-ui/public/index.html`, modify `mobile-ui/public/styles.css`, modify `mobile-ui/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test đỏ cho `mapKeyToAction` (Back trong `setup`), `TvApiClient.resetSettings` (giữ `serverUrl`/`deviceId`) và `PauseCoordinator` background pause/resume → implement tối thiểu cho TV Web & `/config` → chạy xanh → commit

## 3. Native TV (Core + UI Wiring)

- [ ] 3.1 Cài đặt huỷ HTTP theo cờ `cancel`, tạm dừng/đóng âm thanh tức thì, nhận diện mã phím Back/Exit webOS, dò đường dẫn cấu hình ghi được và dòng Reset trên bảng cài đặt Native — verify: `cmake --build tv-native/build-mac --target core_tests && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-051, REQ-TV-SLIDESHOW-052, REQ-TV-SLIDESHOW-053, REQ-SETTINGS-SYNC-015
  - Files: modify `tv-native/src/net.hpp`, modify `tv-native/src/net.cpp`, modify `tv-native/src/audio_player.hpp`, modify `tv-native/src/audio_player.cpp`, modify `tv-native/src/image_loader.cpp`, modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/config_store.hpp`, modify `tv-native/src/config_store.cpp`, modify `tv-native/src/settings_panel.hpp`, modify `tv-native/src/settings_panel.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: viết test đỏ cho `isBackKeyCode`/`isExitKeyCode`, `resolveWritableConfigPath`, `ConfigStore` round-trip/reset, `reset_defaults` row và `httpGet` với `cancelFlag` → implement tối thiểu → chạy xanh → commit

- [ ] 3.2 Kết nối hint webOS Back, vòng đời nền/tín hiệu thoát, áp dụng cấu hình khi khởi động và hộp thoại xác nhận Khôi phục mặc định trên ứng dụng Native — verify: `npm run build:sim && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-051, REQ-TV-SLIDESHOW-052, REQ-TV-SLIDESHOW-053, REQ-SETTINGS-SYNC-015
  - Files: modify `tv-native/src/text_renderer.hpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/src/main.cpp`
  - Steps: thêm `drawResetConfirmModal` và style cảnh báo cho `reset_defaults` → gắn `SDL_WEBOS_ACCESS_POLICY_KEYS_BACK`, signal handler, background pause/resume, khởi động áp dụng nhạc/display, thứ tự tắt `audio.shutdown()` trước tiên → build simulator & chạy `ctest` xanh → commit

## 4. Packaging & Verification

- [ ] 4.1 Build đầy đủ Web/Native ARMv7 IPK/Simulator, chạy toàn bộ kiểm thử và hoàn tất tài liệu thay đổi — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure && /Users/kien/.agents/skills/productflow/scripts/pf-index && /Users/kien/.agents/skills/productflow/scripts/pf-validate`
  - Requirements: REQ-TV-SLIDESHOW-051, REQ-TV-SLIDESHOW-052, REQ-TV-SLIDESHOW-053, REQ-SETTINGS-SYNC-015
  - Files: modify `docs/changes/tv-lifecycle-back-config-reset/change.md`, modify `docs/changes/tv-lifecycle-back-config-reset/tasks.md`
  - Steps: chạy toàn bộ build/package/test/validate → xác nhận 0 lỗi & 0 cảnh báo → đánh dấu `status: implemented` và `[x] 4.1` → commit
