---
change: initial-slideshow-system
---

# Tasks

## 1. Shared Schema & USB Media Core

- [x] 1.1 Khởi tạo dự án TypeScript/Vitest và schema cấu hình dùng chung — verify: `npx vitest run tests/shared/settings-schema.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-001
  - Files: create `package.json`, create `tsconfig.json`, create `shared/types.ts`, create `shared/settings-schema.ts`, create `tests/shared/settings-schema.test.ts`
  - Steps: khởi tạo `package.json` và `tsconfig.json` → viết test kiểm tra giá trị mặc định và chuẩn hoá giá trị biên (thời lượng slide, tốc độ chuyển cảnh `0.5–2s`, bố cục, xử lý viền, hiệu ứng, độ phân giải `1920|3840`) → chạy thấy fail → implement `shared/types.ts` và `shared/settings-schema.ts` → chạy xanh → commit
- [x] 1.2 Xây dựng bộ đọc kích thước và siêu dữ liệu EXIF nhị phân không phụ thuộc — verify: `npx vitest run tests/server/exif.test.ts`
  - Requirements: REQ-MEDIA-SERVER-002, REQ-MEDIA-SERVER-005
  - Files: create `server/src/exif.ts`, create `tests/server/exif.test.ts`
  - Steps: viết test với ảnh mẫu JPG (có cờ EXIF Orientation 1/3/6/8 và `DateTimeOriginal`), PNG, WebP và buffer hỏng → chạy thấy fail → implement parser đọc tối đa `64KB` đầu tệp trong `server/src/exif.ts` trả về width/height sau xoay, hướng `portrait`/`landscape` và ngày chụp → chạy xanh → commit
- [x] 1.3 Xây dựng bộ quét thư mục USB chỉ đọc và bỏ qua ảnh hỏng — verify: `npx vitest run tests/server/scanner.test.ts`
  - Requirements: REQ-MEDIA-SERVER-001, REQ-MEDIA-SERVER-005
  - Files: create `server/src/scanner.ts`, create `tests/server/scanner.test.ts`
  - Steps: viết test trên thư mục tạm chứa `JPG/JPEG/PNG/WebP`, tệp `MP4/TXT`, thư mục con và tệp `.jpg` hỏng (kiểm tra bật/tắt thư mục con và xác nhận không ghi thêm tệp nào vào thư mục nguồn) → chạy thấy fail → implement `server/src/scanner.ts` → chạy xanh → commit
- [x] 1.4 Xây dựng bộ theo dõi cắm/rút USB nóng và thay đổi tệp ảnh — verify: `npx vitest run tests/server/watcher.test.ts`
  - Requirements: REQ-MEDIA-SERVER-003
  - Files: create `server/src/watcher.ts`, create `tests/server/watcher.test.ts`
  - Steps: viết test mô phỏng thêm/xoá tệp ảnh, xoá thư mục gốc (rút USB → trạng thái `disconnected`) và tạo lại thư mục (cắm lại USB → tự quét và về `ready`) → chạy thấy fail → implement `server/src/watcher.ts` kết hợp `fs.watch` và kiểm tra mount định kỳ có debounce → chạy xanh → commit

## 2. Pi 2 Image Pipeline, Sync & HTTP Server

- [x] 2.1 Xây dựng disk LRU cache và bộ resize/xoay EXIF giới hạn luồng cho Pi 2 — verify: `npx vitest run tests/server/cache-resizer.test.ts`
  - Requirements: REQ-MEDIA-SERVER-002, REQ-MEDIA-SERVER-004, REQ-MEDIA-SERVER-005
  - Files: create `server/src/cache.ts`, create `server/src/resizer.ts`, create `tests/server/cache-resizer.test.ts`
  - Steps: viết test kiểm tra thu nhỏ ảnh về cạnh tối đa `1920px`/`3840px`, xoay đúng chiều EXIF Orientation 6, hit cache không chạy lại resize, giới hạn concurrency = 1, tự dọn mục cũ nhất khi vượt ngưỡng dung lượng cache và xử lý tệp hỏng không dừng tiến trình → chạy thấy fail → implement `server/src/cache.ts` và `server/src/resizer.ts` (ưu tiên `vipsthumbnail`, dự phòng `ffmpeg`) → chạy xanh → commit
- [x] 2.2 Xây dựng bộ lưu cấu hình bền vững và kênh phát SSE đồng bộ tức thì — verify: `npx vitest run tests/server/api-sync.test.ts -t "settings store and sse"`
  - Requirements: REQ-SETTINGS-SYNC-001, REQ-SETTINGS-SYNC-004
  - Files: create `server/src/settings-store.ts`, create `server/src/events.ts`, create `tests/server/api-sync.test.ts`
  - Steps: viết test kiểm tra ghi/đọc bền vững `settings.json` qua khởi tạo mới và phát sự kiện `settings:updated`/`library:updated`/`source:status` qua SSE hub → chạy thấy fail → implement `server/src/settings-store.ts` (ghi nguyên tử) và `server/src/events.ts` → chạy xanh → commit
- [ ] 2.3 Xây dựng Companion HTTP Server, API REST/SSE, phát hiện IP LAN và tạo QR SVG — verify: `npx vitest run tests/server/api-sync.test.ts`
  - Requirements: REQ-MEDIA-SERVER-006, REQ-SETTINGS-SYNC-003, REQ-SETTINGS-SYNC-004
  - Files: create `server/src/network.ts`, create `server/src/app.ts`, create `server/src/index.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: bổ sung test HTTP tích hợp cho `/api/status`, `/api/folders`, `/api/photos`, `/api/image/:id`, `GET/PUT /api/settings`, `/api/events` (xác nhận cập nhật nhận được dưới 2 giây), `/api/qr.svg` (trả về SVG hợp lệ chứa URL `/config`) và hàm lấy địa chỉ LAN → chạy thấy fail → implement `server/src/network.ts`, `server/src/app.ts` và `server/src/index.ts` → chạy xanh → commit

## 3. TV Slideshow Engine

- [ ] 3.1 Xây dựng lớp kết nối LAN, lưu `serverUrl` và phục hồi kết nối tự động cho TV — verify: `npx vitest run tests/tv/remote-overlay.test.ts -t "api client"`
  - Requirements: REQ-TV-SLIDESHOW-001, REQ-TV-SLIDESHOW-009, REQ-SETTINGS-SYNC-004
  - Files: create `tv-app/src/api.ts`, create `tests/tv/remote-overlay.test.ts`
  - Steps: viết test kiểm tra lưu/đọc `IP:port` từ storage, xác thực server khi nhập mới, nhận sự kiện SSE `settings:updated`/`source:status` và backoff kết nối lại khi đứt mạng → chạy thấy fail → implement `tv-app/src/api.ts` → chạy xanh → commit
- [ ] 3.2 Xây dựng bộ sắp xếp danh sách phát, thuật toán ghép ảnh Smart Auto/thủ công và lịch sử khung — verify: `npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-003, REQ-TV-SLIDESHOW-006
  - Files: create `tv-app/src/playlist.ts`, create `tv-app/src/collage.ts`, create `tests/tv/collage-playlist.test.ts`
  - Steps: viết test kiểm tra sắp xếp theo tên/ngày chụp/ngẫu nhiên kèm lặp vô hạn, Smart Auto (ảnh ngang 1 khung, nhóm 2–3 ảnh dọc cạnh nhau), các bố cục `single`/`pair`/`trio`/`grid4`/`mix`, và lịch sử `FrameHistory` bấm lùi khôi phục chính xác tổ hợp ảnh trước đó → chạy thấy fail → implement `tv-app/src/playlist.ts` và `tv-app/src/collage.ts` → chạy xanh → commit
- [ ] 3.3 Xây dựng bộ trình chiếu hai lớp đệm tương thích Chromium 68 với 6 hiệu ứng, Ken Burns và xử lý viền — verify: `npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-002, REQ-TV-SLIDESHOW-003, REQ-TV-SLIDESHOW-004, REQ-TV-SLIDESHOW-005
  - Files: create `tv-app/src/transitions.ts`, create `tv-app/public/index.html`, create `tv-app/public/styles.css`, modify `tests/tv/collage-playlist.test.ts`
  - Steps: thêm test kiểm tra ánh xạ chế độ chuyển cảnh (`fade`, `slide`, `push`, `cross-zoom`, `cut`, `random`), thời lượng `0.5–2s`, bật/tắt độc lập Ken Burns, chế độ viền (`fit-blur`, `fit-black`, `fill`) và kích thước `grid-gap` → chạy thấy fail → implement `tv-app/src/transitions.ts`, `tv-app/public/index.html` và `tv-app/public/styles.css` (chỉ dùng CSS Grid `grid-gap`, `filter: blur()`, `transform`/`opacity`) → chạy xanh → commit

## 4. TV Controls, Overlays & Resilience

- [ ] 4.1 Xây dựng bộ điều khiển Remote webOS (D-pad + Magic Remote) và màn hình nhập IP lần đầu — verify: `npx vitest run tests/tv/remote-overlay.test.ts -t "remote"`
  - Requirements: REQ-TV-SLIDESHOW-001, REQ-TV-SLIDESHOW-007
  - Files: create `tv-app/src/remote.ts`, create `tv-app/src/ui-setup.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test ánh xạ mã phím webOS (`37–40`, `13`, `461` Back, `415`/`19` Play-Pause, `457` Info) theo từng trạng thái màn hình (đang chiếu, mở menu, đang thiết lập IP) → chạy thấy fail → implement `tv-app/src/remote.ts` và `tv-app/src/ui-setup.ts` → chạy xanh → commit
- [ ] 4.2 Xây dựng thanh điều khiển nhanh, bảng Cài đặt trên TV, hộp thoại QR và xác nhận thoát — verify: `npx vitest run tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-007, REQ-SETTINGS-SYNC-002, REQ-SETTINGS-SYNC-003
  - Files: create `tv-app/src/ui-controls.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test cho thanh điều khiển nhanh (tạm dừng/tiếp tục, chuyển nhanh bố cục, mở cài đặt, mở QR), cập nhật đầy đủ cấu hình qua Remote overlay và hành vi bấm `Back` (đóng overlay hoặc mở xác nhận thoát) → chạy thấy fail → implement `tv-app/src/ui-controls.ts` → chạy xanh → commit
- [ ] 4.3 Xây dựng lớp phủ thông tin có pixel shift, cơ chế giữ màn hình sáng và điểm khởi chạy TV App — verify: `npx vitest run tests/tv/remote-overlay.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-001, REQ-TV-SLIDESHOW-008, REQ-TV-SLIDESHOW-009
  - Files: create `tv-app/src/overlay.ts`, create `tv-app/src/keep-awake.ts`, create `tv-app/src/main.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: viết test cho định dạng lớp phủ đồng hồ/ngày chụp/tên album, chu kỳ dịch chuyển pixel shift, hiển thị thông báo góc khi mất LAN/rút USB mà vẫn giữ khung hiện tại, và bật/tắt video im lặng keep-awake → chạy thấy fail → implement `tv-app/src/overlay.ts`, `tv-app/src/keep-awake.ts` và `tv-app/src/main.ts` → chạy xanh → commit

## 5. Mobile Config UI, webOS .ipk Packaging & Pi 2 Deployment

- [ ] 5.1 Xây dựng trang Web cấu hình điện thoại (`/config`) đồng bộ hai chiều qua SSE — verify: `npx vitest run tests/server/api-sync.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-003, REQ-SETTINGS-SYNC-004
  - Files: create `mobile-ui/src/main.ts`, create `mobile-ui/public/index.html`, create `mobile-ui/public/styles.css`, modify `server/src/app.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: bổ sung test xác nhận `GET /config` trả về trang cấu hình điện thoại và `PUT /api/settings` cập nhật tức thì cho client SSE đang nghe → chạy thấy fail → implement giao diện mobile chọn nhiều thư mục, toàn bộ tuỳ chọn slideshow và lắng nghe SSE cập nhật ngược từ TV → chạy xanh → commit
- [ ] 5.2 Xây dựng pipeline build Chromium 68 IIFE, đóng gói `.ipk` webOS và cấu hình triển khai Raspberry Pi 2 — verify: `npm run build && npm run package:ipk && npx vitest run tests/packaging/ipk-chrome68.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-002, REQ-MEDIA-SERVER-004, REQ-MEDIA-SERVER-006
  - Files: create `scripts/build.mjs`, create `scripts/package-ipk.mjs`, create `tv-app/webos/appinfo.json`, create `deploy/Dockerfile`, create `deploy/lg-slideshow.service`, create `README.md`, create `tests/packaging/ipk-chrome68.test.ts`, modify `package.json`
  - Steps: viết test kiểm tra output TV build là IIFE sạch cú pháp Chromium 68 (không `?.`, không `??`, không `backdrop-filter`, không flex `gap`), cấu trúc `.ipk` chuẩn GNU `ar` chứa `debian-binary` + `control.tar.gz` + `data.tar.gz` với `appinfo.json` hợp lệ → chạy thấy fail → implement `scripts/build.mjs`, `scripts/package-ipk.mjs`, `tv-app/webos/appinfo.json`, `deploy/Dockerfile`, `deploy/lg-slideshow.service`, `README.md` → chạy xanh toàn bộ suite (`npx vitest run`) → commit
