---
change: instant-background-preload
---

# Tasks

## 1. Media Server Device-Aware Prewarmer

- [ ] 1.1 Cập nhật `CachePrewarmer` ưu tiên đúng danh sách khung sắp chiếu (`15` khung kế tiếp) và cỡ ô thực tế của từng thiết bị đang hoạt động, kèm móc nối `/api/slides` & `/api/image/:id` — verify: `npx vitest run tests/server/cache-resizer.test.ts`
  - Requirements: REQ-MEDIA-SERVER-023
  - Files: modify `server/src/prewarmer.ts`, modify `server/src/app.ts`, modify `tests/server/cache-resizer.test.ts`
  - Steps: viết test đỏ xác nhận prewarmer ưu tiên khung kế tiếp của thiết bị đang hoạt động đúng cỡ ô `960`/`1280px` trước hồ sơ mặc định `3840px` và cập nhật con trỏ qua `hintActivePhoto` → implement tối thiểu → chạy xanh → commit

## 2. Web TV Pre-Fetch & Predictive Swap

- [ ] 2.1 Bổ sung `peekNextStep` cho `CollageSwapPlanner`, hàng đợi `prefetchImageUrls` nhẹ (dedupe, không tăng tầng DOM) và tải nền ô dự báo cùng khung `+2`, `+3` (`?priority=low`) trên TV Web — verify: `npm run typecheck && npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-056
  - Files: modify `tv-app/src/collage.ts`, modify `tv-app/src/transitions.ts`, modify `tv-app/src/main.ts`, modify `tests/tv/collage-playlist.test.ts`
  - Steps: viết test đỏ cho `peekNextStep`/`reset` và `prefetchImageUrls` → implement tối thiểu → chạy xanh → commit

## 3. Native TV Multi-Frame Lookahead & LRU Cache

- [ ] 3.1 Thêm `peekNextStep`, bộ đệm LRU `5` khung (giữ khung vừa xem + khung tới), tải nền `3` khung + ô dự báo với `&priority=low` và tải song song giới hạn `2` ô trên TV gốc — verify: `npm run build:sim && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-055
  - Files: modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/image_loader.hpp`, modify `tv-native/src/image_loader.cpp`, modify `tv-native/src/main.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: kiểm tra thread-safety của `analyzeFocalPoint` → viết test đỏ cho `peekNextStep` và hàng đợi/LRU `ImageLoader` → implement tối thiểu → build simulator & chạy `ctest` xanh → commit

## 4. Packaging & Verification

- [ ] 4.1 Build đầy đủ Web/Native ARMv7 IPK/Simulator, chạy toàn bộ kiểm thử và hoàn tất tài liệu thay đổi — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure && /Users/kien/.agents/skills/productflow/scripts/pf-index && /Users/kien/.agents/skills/productflow/scripts/pf-validate`
  - Requirements: REQ-MEDIA-SERVER-023, REQ-TV-SLIDESHOW-055, REQ-TV-SLIDESHOW-056
  - Files: modify `docs/changes/instant-background-preload/change.md`, modify `docs/changes/instant-background-preload/tasks.md`
  - Steps: chạy toàn bộ build/package/test/validate → xác nhận 0 lỗi & 0 cảnh báo → đánh dấu `status: implemented` và `[x] 4.1` → commit
