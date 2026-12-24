---
change: compact-split-overlay
---

# Tasks

## 1. Tách riêng và thu gọn lớp phủ đồng hồ & thông tin ảnh sát hai góc dưới

- [x] 1.1 Tách đồng hồ và dòng thông tin ảnh thành hai khối độc lập sát hai góc dưới đối diện, hoán đổi theo chu kỳ pixel-shift và xác minh build/IPK — verify: `npm run build && npm run package:ipk && npm run typecheck && npx vitest run`
  - Requirements: REQ-TV-SLIDESHOW-023
  - Files: modify `tv-app/public/styles.css`, modify `tv-app/src/overlay.ts`, modify `tests/tv/remote-overlay.test.ts`, modify `tests/packaging/ipk-chrome68.test.ts`
  - Steps: viết test kiểm tra `InfoOverlayController` ẩn riêng từng khối `.info-clock`/`.info-meta` khi chỉ bật 1 mục, `getPixelShiftPosition` hoán đổi góc `bl`/`br` với offset sát mép `±6px`, và CSS tách nền riêng cho `.info-clock` và `.info-meta` (không đặt nền đen lên `.info-overlay`, căn sát mép `14px`) → chạy thấy fail → implement trong `styles.css` và `overlay.ts` → chạy xanh toàn bộ test + build + package:ipk + typecheck → commit
