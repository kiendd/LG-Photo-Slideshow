---
change: tv-memory-and-responsiveness
---

# Tasks

## 1. Media Server Resolution Tiers & Pre-Blurred Backdrops

- [x] 1.1 Hỗ trợ mức kích thước ô ghép (960px/1280px) và biến thể ảnh nền mờ (≤160px) trên Resizer & HTTP API — verify: `npx vitest run tests/server/cache-resizer.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-MEDIA-SERVER-007, REQ-MEDIA-SERVER-008
  - Files: modify `shared/types.ts`, modify `server/src/resizer.ts`, modify `server/src/app.ts`, modify `tests/server/cache-resizer.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test kiểm tra resize `960px`/`1280px` và biến thể `blur` (`≤160px`, lưu cache riêng, xử lý ảnh hỏng trả `422`) → chạy thấy fail → implement trong `shared/types.ts`, `server/src/resizer.ts`, `server/src/app.ts` → chạy xanh → commit

## 2. TV Memory Management, Menu Auto-Pause & 2D Remote Navigation

- [ ] 2.1 Áp dụng độ phân giải theo ô ghép, ảnh nền mờ từ server, bỏ CSS blur thời gian thực và giải phóng chủ động bitmap — verify: `npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-010, REQ-TV-SLIDESHOW-011
  - Files: modify `tv-app/src/api.ts`, modify `tv-app/src/transitions.ts`, modify `tv-app/public/styles.css`, modify `tests/tv/collage-playlist.test.ts`
  - Steps: viết test cho `resolveCellMaxResolution` (`960`/`1280`/`1920`/`3840`), `blurSrc` ở chế độ `fit-blur` và giải phóng bitmap qua 1×1 GIF khi xoá khung/preload → chạy thấy fail → implement trong `api.ts`, `transitions.ts`, `styles.css` (bỏ `filter: blur`, bỏ `will-change` tĩnh) → chạy xanh → commit
- [ ] 2.2 Tự động tạm dừng hiệu ứng nền khi mở menu, điều hướng Remote 2 chiều và cập nhật overlay nhẹ — verify: `npx vitest run tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-012, REQ-TV-SLIDESHOW-013
  - Files: modify `tv-app/src/remote.ts`, modify `tv-app/src/overlay.ts`, modify `tv-app/src/main.ts`, modify `tv-app/public/styles.css`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test cho điều hướng 2 chiều `moveFocus2D` (hàng/cột), bảo toàn node DOM của `InfoOverlayController` khi cập nhật giây, và tách trạng thái `menuPaused` vs `manualPaused` → chạy thấy fail → implement trong `remote.ts`, `overlay.ts`, `main.ts`, `styles.css` → chạy xanh → commit
- [ ] 2.3 Xác minh tương thích Chromium 68 (không còn CSS blur nặng) và đóng gói `.ipk` mới — verify: `npm run build && npm run package:ipk && npx vitest run tests/packaging/ipk-chrome68.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-010, REQ-TV-SLIDESHOW-011
  - Files: modify `tests/packaging/ipk-chrome68.test.ts`
  - Steps: thêm kiểm tra `dist/tv-app/styles.css` không chứa `filter: blur(` và build/đóng gói `.ipk` hợp lệ → chạy xác nhận xanh toàn bộ suite → commit
