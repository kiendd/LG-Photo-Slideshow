---
change: per-device-hybrid-settings
---

# Tasks — per-device-hybrid-settings

## 1. Media Server lưu cấu hình độc lập theo thiết bị

- [x] 1.1 Mở rộng `SettingsStore` (`data/devices.json`, pass-through trường lạ) và API phạm vi `deviceId` (`/api/devices`, `/api/settings`, `/api/slides`, `/api/photos`, `/api/events`, `/api/qr.svg`, `/api/music/command`) — verify: `npx vitest run tests/server/api-sync.test.ts && npm run typecheck`
  - Requirements: REQ-MEDIA-SERVER-020, REQ-SETTINGS-SYNC-011
  - Files: modify `shared/types.ts`, modify `server/src/settings-store.ts`, modify `server/src/app.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: thêm test cho 2 thiết bị độc lập, pass-through trường lạ, `/api/slides` riêng từng thiết bị, `/api/devices`, QR theo thiết bị và tương thích ngược → chạy thấy fail → cài đặt → chạy xanh + typecheck → commit

## 2. Web TV (`tv-app`) và trang điện thoại (`/config`)

- [x] 2.1 Lưu cục bộ `deviceId` + cấu hình + `updatedAt`, hoà giải timestamp, lọc SSE theo thiết bị và tạo QR riêng trên Web TV — verify: `npx vitest run tests/tv/remote-overlay.test.ts && npm run typecheck`
  - Requirements: REQ-TV-SLIDESHOW-040, REQ-TV-SLIDESHOW-041
  - Files: modify `tv-app/src/api.ts`, modify `tv-app/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: thêm test cho `deviceId`, URL QR gắn thiết bị, lọc SSE bỏ qua thiết bị khác và `reconcileSettings` → chạy thấy fail → cài đặt → chạy xanh + typecheck → commit

- [x] 2.2 Bổ sung bộ chọn thiết bị đầu trang `/config`, tự chọn `?device=` từ mã QR và đồng bộ hai chiều độc lập trong 2 giây — verify: `npx vitest run tests/server/api-sync.test.ts && npm run typecheck && npm run build`
  - Requirements: REQ-SETTINGS-SYNC-012
  - Files: modify `mobile-ui/public/index.html`, modify `mobile-ui/public/styles.css`, modify `mobile-ui/src/main.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: thêm kiểm tra `id="deviceSelect"` trong `api-sync.test.ts` → cập nhật HTML/CSS/TS → chạy test, typecheck và build xanh → commit

## 3. Native TV & macOS Simulator (`tv-native`)

- [ ] 3.1 Mở rộng `ConfigStore`, thêm hàm hoà giải/envelope/lọc thiết bị trong `models` và nối đồng bộ cục bộ + QR riêng trong `main.cpp` — verify: `cmake --build tv-native/build-mac && ctest --test-dir tv-native/build-mac --output-on-failure && npm run build:native`
  - Requirements: REQ-TV-SLIDESHOW-040, REQ-TV-SLIDESHOW-041
  - Files: modify `tv-native/src/config_store.hpp`, modify `tv-native/src/config_store.cpp`, modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/main.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: thêm test host trong `core_tests.cpp` → build thấy fail → cài đặt → chạy `ctest` và cross-compile ARMv7 xanh → commit

## 4. Đóng gói và kiểm thử tổng thể

- [ ] 4.1 Đóng gói lại macOS simulator cùng cả 2 file `.ipk` và chạy toàn bộ bộ kiểm thử tự động — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-MEDIA-SERVER-020, REQ-TV-SLIDESHOW-040, REQ-TV-SLIDESHOW-041, REQ-SETTINGS-SYNC-011, REQ-SETTINGS-SYNC-012
  - Files: modify `docs/changes/per-device-hybrid-settings/tasks.md`
  - Steps: build + đóng gói cả 2 `.ipk` + simulator + typecheck + toàn bộ vitest + `ctest` → tick checkbox và commit
