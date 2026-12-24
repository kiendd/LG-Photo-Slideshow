---
change: tv-ux-duration-location
---

# Tasks

## 1. Schema thời gian ngẫu nhiên, EXIF GPS & Hybrid Geocoder

- [x] 1.1 Bổ sung chế độ thời gian cố định/ngẫu nhiên (min–max), tuỳ chọn hiện địa điểm và đồng bộ UI TV + /config — verify: `npx vitest run tests/shared/settings-schema.test.ts tests/server/api-sync.test.ts tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-006, REQ-TV-SLIDESHOW-021
  - Files: modify `shared/types.ts`, modify `shared/settings-schema.ts`, modify `tv-app/src/ui-controls.ts`, modify `mobile-ui/public/index.html`, modify `mobile-ui/src/main.ts`, modify `tests/shared/settings-schema.test.ts`, modify `tests/server/api-sync.test.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test kiểm tra chuẩn hoá `slideDurationMode`, hoán đổi `min > max`, `resolveSlideDurationSec`, tương thích ngược cấu hình cũ, đồng bộ `/api/settings` + HTML `/config` và nhãn TV → chạy thấy fail → implement trong `types.ts`, `settings-schema.ts`, `ui-controls.ts`, `mobile-ui` → chạy xanh → commit
- [x] 1.2 Trích xuất EXIF GPS chỉ đọc và xây dựng Hybrid LocationResolver (offline + Nominatim có cache) tích hợp vào server — verify: `npx vitest run tests/server/exif.test.ts tests/server/geocoder.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-MEDIA-SERVER-013, REQ-MEDIA-SERVER-014
  - Files: modify `server/src/exif.ts`, modify `server/src/scanner.ts`, create `server/src/geocoder.ts`, modify `server/src/app.ts`, modify `server/src/index.ts`, modify `tests/server/exif.test.ts`, create `tests/server/geocoder.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test EXIF GPS (toạ độ N/S/E/W hợp lệ & bỏ qua toạ độ lỗi), test `LocationResolver` (bảng offline 63 tỉnh/thành + du lịch VN & thế giới, lưu cache bền vững vào `DATA_DIR/geocode-cache.json`, tra cứu nền Nominatim giả lập) và test `/api/slides` trả về `location` → chạy thấy fail → implement trong `exif.ts`, `scanner.ts`, `geocoder.ts`, `app.ts`, `index.ts` → chạy xanh → commit

## 2. Lối vào Cài đặt trực quan, bộ đếm ngẫu nhiên từng khung & lớp phủ ngày giờ/địa điểm

- [ ] 2.1 Thêm nút nổi mở Cài đặt cho Magic Remote + gợi ý khởi động, dùng thời gian ngẫu nhiên từng khung và hiển thị ngày giờ + địa điểm trên lớp phủ góc — verify: `npm run build && npm run package:ipk && npm run typecheck && npx vitest run`
  - Requirements: REQ-TV-SLIDESHOW-020, REQ-TV-SLIDESHOW-021, REQ-TV-SLIDESHOW-022
  - Files: modify `tv-app/public/index.html`, modify `tv-app/public/styles.css`, modify `tv-app/src/overlay.ts`, modify `tv-app/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test kiểm tra `formatOverlayData` hiển thị `DD/MM/YYYY HH:mm`, gộp địa điểm không trùng lặp trên khung ghép nhiều ảnh và tôn trọng cờ `showLocation` → chạy thấy fail → implement trong `overlay.ts`, `index.html`, `styles.css`, `main.ts` (hiện `#floating-controls` khi di chuột/chạm, nhấp `#stage` mở thanh điều khiển, gợi ý ngắn lúc mới vào, dùng `resolveSlideDurationSec` mỗi khung) → chạy xanh toàn bộ test, `npm run build`, `npm run package:ipk` và `npm run typecheck` → commit
