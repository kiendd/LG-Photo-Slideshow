---
change: server-layout-planner
---

# Tasks

## 1. Server Layout Planner & Slides API

- [ ] 1.1 Xây dựng bộ lập kế hoạch bố cục khớp tỷ lệ ô, gom ảnh cùng album/ngày chụp và tối ưu vị trí ô — verify: `npx vitest run tests/server/layout-planner.test.ts`
  - Requirements: REQ-MEDIA-SERVER-009, REQ-MEDIA-SERVER-010
  - Files: modify `shared/types.ts`, create `server/src/layout-planner.ts`, create `tests/server/layout-planner.test.ts`
  - Steps: viết test kiểm tra panorama (`≥1.9`) chiếu đơn, 2 ảnh dọc `3:4` ghép `pair`, 3 ảnh dọc cao `9:16` ghép `trio-cols`, 1 dọc + 2 ngang ghép `trio` đúng vị trí trái/phải, 4 ảnh ngang ghép `grid4`, ưu tiên cùng album/ngày chụp, tối ưu ô cho chế độ thủ công và không bỏ sót ảnh → chạy thấy fail → implement `server/src/layout-planner.ts` → chạy xanh → commit
- [ ] 1.2 Bổ sung endpoint GET /api/slides có memoize và đồng bộ CachePrewarmer theo đúng kích thước ô — verify: `npx vitest run tests/server/api-sync.test.ts tests/server/cache-resizer.test.ts`
  - Requirements: REQ-MEDIA-SERVER-011
  - Files: modify `server/src/app.ts`, modify `server/src/prewarmer.ts`, modify `tests/server/api-sync.test.ts`, modify `tests/server/cache-resizer.test.ts`
  - Steps: viết test kiểm tra `GET /api/slides` trả danh sách khung kèm `cellMaxResolution`, tự tính lại khi đổi cấu hình/thư viện, và `CachePrewarmer` tạo đúng độ phân giải ô cùng biến thể `blur` khi ở `fit-blur` → chạy thấy fail → implement trong `app.ts` và `prewarmer.ts` → chạy xanh → commit

## 2. TV App Consumption of Server-Planned Frames

- [ ] 2.1 Nâng cấp TV App trình chiếu trực tiếp theo GET /api/slides, giữ lịch sử bấm lùi và tự làm mới khi đổi cấu hình/thư viện — verify: `npx vitest run tests/tv/collage-playlist.test.ts tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-014, REQ-TV-SLIDESHOW-015
  - Files: modify `tv-app/src/api.ts`, modify `tv-app/src/transitions.ts`, modify `tv-app/src/main.ts`, modify `tests/tv/collage-playlist.test.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test cho `TvApiClient.getSlides()`, trình chiếu đúng `cellMaxResolution` từ `PlannedSlideFrame` và giữ lịch sử lùi khung → chạy thấy fail → implement trong `api.ts`, `transitions.ts`, `main.ts` → chạy xanh và xác minh `npm run build && npm run package:ipk && npm run typecheck` → commit
