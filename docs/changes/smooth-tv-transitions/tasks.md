---
change: smooth-tv-transitions
---

# Tasks

## 1. Cấu hình Chế độ hiệu năng & Nền mờ làm tối sẵn trên Media Server

- [ ] 1.1 Bổ sung PerformanceMode, mặc định chuyển cảnh 0,9s và đồng bộ UI trên TV + /config — verify: `npx vitest run tests/shared/settings-schema.test.ts tests/server/api-sync.test.ts tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-005, REQ-TV-SLIDESHOW-019
  - Files: modify `shared/types.ts`, modify `shared/settings-schema.ts`, modify `tv-app/src/ui-controls.ts`, modify `mobile-ui/public/index.html`, modify `mobile-ui/src/main.ts`, modify `tests/shared/settings-schema.test.ts`, modify `tests/server/api-sync.test.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test kiểm tra mặc định `transitionDurationSec === 0.9`, `performanceMode === 'balanced'`, tương thích ngược cấu hình cũ thiếu `performanceMode`, đồng bộ `PUT /api/settings` + HTML `/config` có `#performanceMode` và nhãn hiển thị TV → chạy thấy fail → implement trong `types.ts`, `settings-schema.ts`, `ui-controls.ts`, `mobile-ui` → chạy xanh → commit
- [ ] 1.2 Tối ưu biến thể ảnh nền mờ làm tối sẵn ≤128px với khoá cache blur-v2 trên Media Server — verify: `npx vitest run tests/server/cache-resizer.test.ts`
  - Requirements: REQ-MEDIA-SERVER-012
  - Files: modify `server/src/resizer.ts`, modify `tests/server/cache-resizer.test.ts`
  - Steps: viết test kiểm tra `variant='blur'` xuất ảnh cạnh lớn nhất `≤128px`, độ sáng ảnh đã làm tối rõ rệt so với ảnh gốc (đo bằng `ffmpeg`), lưu khoá cache `:blur-v2` riêng và bỏ qua an toàn ảnh hỏng → chạy thấy fail → cập nhật `BLUR_MAX_PX = 128`, khoá `:blur-v2` và bộ lọc `colorchannelmixer` trong `server/src/resizer.ts` → chạy xanh → commit

## 2. Double-buffering giải mã trước, tách pha Ken Burns & đóng gói TV App

- [ ] 2.1 Xây dựng pre-decode tầng ẩn, tách pha Ken Burns/chuyển cảnh, hủy nhanh khi bấm liên tiếp và chế độ Siêu mượt — verify: `npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-016, REQ-TV-SLIDESHOW-017, REQ-TV-SLIDESHOW-018, REQ-TV-SLIDESHOW-019
  - Files: modify `tv-app/src/transitions.ts`, modify `tv-app/public/styles.css`, modify `tests/tv/collage-playlist.test.ts`
  - Steps: viết test kiểm tra `buildFrameRenderSpec` ở `ultra-smooth` tắt Ken Burns và ép `fade`/`cut`, `SlideRenderer.prepareNext()` tái sử dụng DOM đã gọi `decode()`, lớp `.kb-active` bị gỡ khi chuyển cảnh và chỉ bật sau khi chuyển cảnh xong, và tuỳ chọn `immediate: true` hủy chuyển cảnh đang chạy không xếp hàng → chạy thấy fail → implement trong `transitions.ts` và `styles.css` (nền mờ đục `opacity: 1`, không `filter: blur(`) → chạy xanh → commit
- [ ] 2.2 Tạm hoãn repaint lớp phủ giữa chuyển cảnh, kết nối pipeline pre-decode + bấm nhanh trong main.ts và xác minh build/IPK — verify: `npm run build && npm run package:ipk && npm run typecheck && npx vitest run`
  - Requirements: REQ-TV-SLIDESHOW-016, REQ-TV-SLIDESHOW-017, REQ-TV-SLIDESHOW-018, REQ-TV-SLIDESHOW-019
  - Files: modify `tv-app/src/overlay.ts`, modify `tv-app/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test kiểm tra `InfoOverlayController.setTransitioning(true/false)` hoãn cập nhật DOM cho tới khi chuyển cảnh xong và `setUltraSmooth(true)` ẩn thanh tiến độ cùng bỏ đếm `Còn Xs` → chạy thấy fail → implement trong `overlay.ts` và `main.ts` (gọi `prepareNext`, chờ `onTransitionComplete` mới chạy đồng hồ/progress, truyền `immediate: true` khi bấm Next/Prev lúc đang chuyển cảnh) → chạy xanh toàn bộ test, `npm run build`, `npm run package:ipk` và `npm run typecheck` → commit
