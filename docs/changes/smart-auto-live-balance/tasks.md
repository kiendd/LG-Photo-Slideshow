---
change: smart-auto-live-balance
---

# Tasks

## 1. Lược đồ dùng chung & Bộ lập bố cục Media Server

- [x] 1.1 Thêm `SmartAutoBalance` vào `shared/`, cập nhật `layout-planner.ts` (ghép ảnh dọc Live Photo, ưu tiên Live Photo ngang theo hạn mức, xen kẽ chống dồn khung đơn), `settings-store.ts` và `app.ts` — verify: `npx vitest run tests/shared/settings-schema.test.ts tests/server/layout-planner.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-MEDIA-SERVER-022, REQ-SETTINGS-SYNC-014
  - Files: modify `shared/types.ts`, modify `shared/settings-schema.ts`, modify `server/src/settings-store.ts`, modify `server/src/layout-planner.ts`, modify `server/src/app.ts`, modify `tests/shared/settings-schema.test.ts`, modify `tests/server/layout-planner.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: cập nhật & thêm test đỏ cho `smartAutoBalance`, ảnh dọc Live Photo ghép tự nhiên, ưu tiên không ép buộc Live Photo ngang và xen kẽ `<= 2` khung đơn → chạy thấy fail → cài đặt tối thiểu → chạy xanh → commit

## 2. Giao diện TV Web, `/config` & TV Native

- [x] 2.1 Thêm tuỳ chọn *Cân bằng Smart Auto* trên ứng dụng TV Web (`tv-app/`) và trang điện thoại `/config` (`mobile-ui/`) — verify: `npx vitest run tests/tv/remote-overlay.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-049, REQ-SETTINGS-SYNC-014
  - Files: modify `tv-app/src/main.ts`, modify `tv-app/src/ui-controls.ts`, modify `mobile-ui/public/index.html`, modify `mobile-ui/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test đỏ cho dòng *Cân bằng Smart Auto* và DOM `#smartAutoBalance` → chạy thấy fail → cập nhật UI & `requiresSlideRefetch` → chạy xanh → commit

- [ ] 2.2 Thêm `SmartAutoBalance` vào ứng dụng TV gốc (`tv-native/`): `models`, `settings_panel`, `main.cpp` và `core_tests.cpp` — verify: `npm run build:sim && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-049, REQ-SETTINGS-SYNC-014
  - Files: modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/settings_panel.cpp`, modify `tv-native/src/main.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: viết test đỏ trong `core_tests.cpp` → chạy thấy fail → cài đặt tối thiểu → build simulator & chạy `ctest` xanh → commit

## 3. Đóng gói & Kiểm chứng toàn diện

- [ ] 3.1 Build đủ Web, Server, macOS Simulator, Native ARMv7 `.ipk`, chạy toàn bộ kiểm thử/validator và đánh dấu `status: implemented` — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure && /Users/kien/.agents/skills/productflow/scripts/pf-validate`
  - Requirements: REQ-MEDIA-SERVER-022, REQ-TV-SLIDESHOW-049, REQ-SETTINGS-SYNC-014
  - Files: modify `docs/changes/smart-auto-live-balance/change.md`, modify `docs/changes/smart-auto-live-balance/tasks.md`
  - Steps: chạy build/đóng gói theo đúng thứ tự → chạy toàn bộ kiểm thử & validator → đánh dấu `status: implemented` và tick hoàn tất → commit
