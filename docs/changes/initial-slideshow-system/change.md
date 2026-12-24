---
id: initial-slideshow-system
title: Hệ thống trình chiếu ảnh LG webOS qua Raspberry Pi 2
status: in-progress
classification: architectural
created: 2026-12-24
domains: [media-server, tv-slideshow, settings-sync]
---

# Hệ thống trình chiếu ảnh LG webOS qua Raspberry Pi 2

## Why

TV LG UN7350PTD (webOS 5.0, chưa root) chặn ứng dụng bên thứ ba đọc trực tiếp cổng USB vật lý. Ứng dụng phát ảnh mặc định của TV thiếu chế độ ghép nhiều ảnh thông minh và không đáp ứng nhu cầu tùy biến hiệu ứng, bố cục hay cấu hình nhanh.

Hệ thống kết hợp một Companion Server siêu nhẹ chạy trên Raspberry Pi 2 (nơi gắn ổ USB trong mạng LAN) với ứng dụng trình chiếu trên TV webOS để biến TV thành khung ảnh gia đình mượt mà mà không cần root TV.

## What Changes

Khởi tạo ba domain mới với tổng cộng 19 yêu cầu mới:

- **Media Server (`product.media-server`)**: 6 yêu cầu (`REQ-MEDIA-SERVER-001` đến `REQ-MEDIA-SERVER-006`) về đọc USB chỉ đọc, xoay ảnh theo EXIF, phát hiện cắm/rút USB, resize/cache tiết kiệm RAM và thẻ SD cho Raspberry Pi 2, bỏ qua ảnh lỗi và cung cấp API/địa chỉ LAN.
- **TV Slideshow (`product.tv-slideshow`)**: 9 yêu cầu (`REQ-TV-SLIDESHOW-001` đến `REQ-TV-SLIDESHOW-009`) về tự kết nối & phát khi mở, tương thích LG UN7350PTD (webOS 5.0 / Chromium 68, 4K), ghép ảnh thông minh & thủ công, xử lý viền khung, hiệu ứng chuyển cảnh + Ken Burns, lịch sử khung & thứ tự phát, điều khiển Remote, lớp phủ thông tin có dịch chuyển chống lưu ảnh, và tự phục hồi kèm ngăn screensaver.
- **Settings & Sync (`product.settings-sync`)**: 4 yêu cầu (`REQ-SETTINGS-SYNC-001` đến `REQ-SETTINGS-SYNC-004`) về lưu bền vững bộ cấu hình, chỉnh trên TV bằng Remote, chỉnh nhanh trên điện thoại qua mã QR và đồng bộ hai chiều tức thì.

## Scope

### In scope

- **Companion Server trên Raspberry Pi 2 (ARMv7, 1GB RAM)**: quét thư mục ảnh từ USB ở chế độ chỉ đọc (`JPG`, `JPEG`, `PNG`, `WebP`), tự xoay đúng chiều theo EXIF, theo dõi thay đổi tệp và rút/cắm USB nóng, giảm kích thước ảnh theo nhu cầu với giới hạn luồng xử lý và giới hạn dung lượng bộ nhớ đệm đĩa, bỏ qua ảnh hỏng an toàn và in địa chỉ kết nối `IP:port` trong LAN.
- **Ứng dụng webOS TV (`.ipk` cài qua Developer Mode + chạy dự phòng trên trình duyệt tích hợp TV)**: tương thích LG UN7350PTD (webOS 5.0 / Chromium 68, màn hình 4K UHD LCD).
- **Trình chiếu & ghép ảnh**: tự phát khi mở ứng dụng; *Smart Auto* (tự ghép 2–3 ảnh dọc cạnh nhau, ảnh ngang toàn màn hình) cùng chế độ thủ công (`1 ảnh`, `2 ảnh song song`, `3 ảnh 1+2`, `lưới 2×2`, `Mix ngẫu nhiên`); xử lý tỷ lệ ảnh (*Fit nền mờ* mặc định, *Fit nền đen*, *Fill*); chỉnh độ rộng viền ngăn cách.
- **Hiệu ứng & chuyển động**: 6 chế độ chuyển cảnh (*Fade*, *Slide*, *Push*, *Cross-Zoom*, *Cut*, *Random*) với thời lượng `0,5–2` giây và hiệu ứng *Ken Burns* bật/tắt độc lập.
- **Điều khiển, lớp phủ & chịu lỗi**: hỗ trợ cả D-pad và Magic Remote; lưu lịch sử khung khi bấm lùi; lớp phủ đồng hồ/ngày chụp/tên album tự dịch chuyển nhẹ vị trí; ngăn screensaver khi đang chiếu; tự phục hồi khi mất mạng LAN hoặc rút USB tạm thời.
- **Cấu hình & đồng bộ**: lưu bền vững toàn bộ tuỳ chọn; chỉnh trực tiếp bằng Remote TV hoặc qua trang web trên điện thoại mở bằng mã QR; đồng bộ hai chiều trong vòng 2 giây.

### Out of scope

- Không root TV, không phụ thuộc Homebrew Channel và không đọc trực tiếp cổng USB vật lý trên TV.
- Không hỗ trợ video, ảnh GIF động hoặc nhạc nền.
- Không có tài khoản, đăng nhập, phân quyền hoặc đồng bộ đám mây (Google Photos, iCloud).
- Không chỉnh sửa, đổi tên hoặc xoá bất kỳ tệp nào trên ổ USB.
- Không phát hành công khai lên LG Content Store.

## Impact

- **Domain bị ảnh hưởng**: tạo mới `product.media-server`, `product.tv-slideshow`, `product.settings-sync` và cập nhật tổng quan `product`.
- **Ràng buộc phần cứng TV**: mã nguồn frontend phải tương thích **LG UN7350PTD** (firmware `04.64`, **webOS 5.0**, engine **Chromium 68**, màn hình **4K UHD LCD**) — cần tránh cú pháp JS/CSS không được Chromium 68 hỗ trợ và hạn chế bộ nhớ ảnh đang hiển thị.
- **Ràng buộc phần cứng server**: dịch vụ backend phải vận hành ổn định trên **Raspberry Pi 2** (**ARMv7 32-bit**, **1GB RAM**, **USB 2.0**, thẻ SD) — cần giới hạn luồng xử lý ảnh đồng thời và giới hạn dung lượng cache đĩa.

## Design

### Context

- **TV mục tiêu**: **LG UN7350PTD** (firmware `04.64`, **webOS 5.0**, engine **Chromium 68**, màn hình **4K UHD LCD**, chưa root). Cài đặt chính qua gói `.ipk` ở Developer Mode và có phương án chạy dự phòng trực tiếp trên trình duyệt tích hợp của TV.
- **Thiết bị server**: **Raspberry Pi 2** (**ARMv7 32-bit**, Quad-Core 900MHz, **1GB RAM**, **USB 2.0**, thẻ SD).
- **Toolchain máy phát triển**: Node.js `v22.19.0`, `npm`, `ffmpeg`, `docker` (chưa có `go` và `ares-package`).

### Decisions

#### 1. Monorepo TypeScript toàn hệ thống với Node.js cho Companion Server
- **Chọn**: TypeScript chia theo bốn thư mục `shared/`, `server/`, `tv-app/`, `mobile-ui/`; dùng `esbuild` đóng gói và `vitest` kiểm thử; Companion Server chạy trên Node.js.
- **Loại bỏ**: Go (chưa cài sẵn trên máy dev, phải nhân đôi kiểu dữ liệu giữa backend và frontend); Python (event loop SSE nặng hơn và không chia sẻ kiểu dữ liệu trực tiếp với frontend).
- **Lý do**: Dùng chung trực tiếp kiểu `Settings`, `PhotoItem`, `SseEvent` và bộ chuẩn hoá cấu hình; mức RAM Node.js khoảng 40–60MB phù hợp giới hạn 1GB của Raspberry Pi 2; không cần biên dịch native C++.

#### 2. Đọc EXIF/kích thước bằng parser nhị phân pure-JS + resize qua CLI hệ thống có giới hạn luồng & disk LRU cache
- **Chọn**: Parser nhị phân chỉ đọc tối đa `64KB` đầu tệp để trích xuất kích thước `JPG`/`PNG`/`WebP`, cờ `EXIF Orientation` (1–8) và `DateTimeOriginal`. Việc thu nhỏ và xoay ảnh thực hiện theo yêu cầu qua `vipsthumbnail` (ưu tiên trên Pi 2) hoặc `ffmpeg` (sẵn có trên macOS dev và Pi 2) với hàng đợi `maxConcurrency = 1` mặc định (cấu hình tối đa `2`). Bản đã xử lý lưu vào disk LRU cache (mặc định `512MB`) tại `DATA_DIR`, tách biệt hoàn toàn khỏi `USB_ROOT` chỉ đọc.
- **Loại bỏ**: `sharp` (bản mới ngừng cung cấp prebuilt cho `linux-armv7` 32-bit, biên dịch từ mã nguồn dễ treo Pi 2); xử lý trước toàn bộ kho ảnh khi khởi động (gây nghẽn CPU và mòn thẻ SD).
- **Lý do**: Quét nhanh hàng nghìn ảnh trên USB 2.0, kiểm soát đỉnh RAM ổn định và bảo vệ tuyệt đối dữ liệu gốc trên USB.

#### 3. Đồng bộ cấu hình hai chiều bằng Server-Sent Events (SSE) + HTTP REST
- **Chọn**: Kênh `GET /api/events` (SSE chuẩn dùng `http` gốc của Node.js, gửi `settings:updated`, `library:updated`, `source:status`, và nhịp `ping` mỗi 10 giây) kết hợp `PUT /api/settings` ghi nguyên tử vào `DATA_DIR/settings.json` (`ghi tệp tạm + rename`).
- **Loại bỏ**: WebSocket / Socket.IO (phức tạp và thêm phụ thuộc không cần thiết cho mô hình server đẩy một chiều + client cập nhật qua REST); polling định kỳ (độ trễ cao và tốn CPU trên TV/Pi 2).
- **Lý do**: `EventSource` chạy gốc trên Chromium 68 và trình duyệt điện thoại, tự kết nối lại khi đứt mạng và đạt độ trễ đồng bộ dưới 200ms (thấp hơn nhiều ngưỡng yêu cầu 2 giây).

#### 4. TV App TypeScript không framework, đóng gói IIFE mục tiêu `chrome68`
- **Chọn**: TypeScript thuần đóng gói bằng `esbuild` sang định dạng `iife` với `target: 'chrome68'`, hoạt động ổn định cả qua `file://` bên trong gói `.ipk` lẫn qua `http://` trên trình duyệt tích hợp TV. Giao diện chỉ dùng CSS Grid (`grid-gap`), ảnh nền làm mờ bằng lớp `<img>` phụ kết hợp `filter: blur(24px)` và chuyển cảnh hai lớp đệm (double-buffered) chỉ anim `transform` và `opacity`.
- **Loại bỏ**: `<script type="module">` (Chromium 68 chặn CORS khi tải ES module qua `file://` trên webOS); `backdrop-filter` (chỉ có từ Chrome 76); Flexbox `gap` (chỉ có từ Chrome 84); framework SPA lớn (tăng dung lượng gói và nguy cơ giật khung 4K).
- **Lý do**: Loại trừ lỗi cú pháp/CORS trên LG UN7350PTD webOS 5.0, giữ gói tải nhẹ dưới 50KB và đạt chuyển cảnh mượt trên chip TV.

#### 5. Đóng gói `.ipk` trực tiếp không cần webOS SDK + chạy dự phòng trên trình duyệt TV
- **Chọn**: Script Node.js tạo trực tiếp tệp `.ipk` chuẩn GNU `ar` (`debian-binary`, `control.tar.gz`, `data.tar.gz`) chứa `tv-app/webos/appinfo.json` (`disableBackHistoryAPI: true`) để cài qua webOS Dev Manager hoặc `ares-install`. Đồng thời Companion Server phục vụ luôn bản build TV tại `/`, trang cấu hình điện thoại tại `/config` và mã QR SVG offline tại `/api/qr.svg`.
- **Loại bỏ**: Bắt buộc cài `@webos-tools/cli` trên máy phát triển mới đóng gói được `.ipk`.
- **Lý do**: Tự chủ hoàn toàn quy trình build/kiểm thử và có sẵn đường chạy dự phòng ngay trên trình duyệt TV khi phiên Developer Mode hết hạn.

#### 6. Cơ chế giữ màn hình sáng & theo dõi USB nóng
- **Chọn**: Phần tử `<video autoplay loop muted playsinline>` kích thước `1×1` (`opacity: 0.01`) chứa MP4 im lặng 1 giây mã hoá base64 nội tuyến chạy trong lúc đang chiếu. Bộ theo dõi nguồn kết hợp `fs.watch` và kiểm tra sự tồn tại của đường dẫn mount mỗi 3 giây (debounce `500ms`) để bắt tin cậy sự kiện rút/cắm nóng USB trên Linux.
- **Loại bỏ**: `navigator.wakeLock` (bị webOS 5.0 bỏ qua); chỉ dùng `fs.watch` (mất sự kiện khi thư mục mount USB biến mất).
- **Lý do**: Đảm bảo phát hiện rút/cắm USB ổn định trên Raspberry Pi OS và ngăn screensaver thực tế trên LG webOS 5.0.

#### 7. Bản đồ tệp dự kiến (File Map)

| File | Responsibility |
|---|---|
| `package.json` | Khai báo scripts build/test/package và phụ thuộc (`typescript`, `esbuild`, `vitest`, `qrcode`) |
| `tsconfig.json` | Cấu hình TypeScript dùng chung cho `shared/`, `server/`, `tv-app/`, `mobile-ui/` |
| `shared/types.ts` | Định nghĩa kiểu dùng chung (`Settings`, `PhotoItem`, `FolderInfo`, `SourceStatus`, `SseEvent`) |
| `shared/settings-schema.ts` | Giá trị mặc định và hàm chuẩn hoá/kiểm tra biên cho toàn bộ cấu hình slideshow |
| `server/src/exif.ts` | Đọc nhị phân `64KB` đầu tệp lấy kích thước JPG/PNG/WebP, EXIF Orientation (1–8), `DateTimeOriginal` |
| `server/src/scanner.ts` | Quét thư mục ảnh `JPG/JPEG/PNG/WebP` chỉ đọc, bật/tắt thư mục con, bỏ qua tệp lỗi có ghi log |
| `server/src/watcher.ts` | Kết hợp `fs.watch` + kiểm tra mount định kỳ (debounce `500ms`) phát hiện thay đổi ảnh và rút/cắm USB |
| `server/src/cache.ts` | Disk LRU cache lưu ngoài USB tại `DATA_DIR`, theo dõi dung lượng và tự dọn mục cũ nhất |
| `server/src/resizer.ts` | Hàng đợi giới hạn luồng (`maxConcurrency` 1–2) gọi `vipsthumbnail` / `ffmpeg` resize & xoay EXIF |
| `server/src/settings-store.ts` | Đọc/ghi nguyên tử `DATA_DIR/settings.json` đảm bảo lưu trữ bền vững |
| `server/src/events.ts` | Hub quản lý kết nối SSE (`/api/events`) và gửi heartbeat `ping` mỗi 10 giây |
| `server/src/network.ts` | Phát hiện địa chỉ IPv4 LAN để in log khởi chạy và tạo URL mã QR |
| `server/src/app.ts` | HTTP router phục vụ REST API, SSE, QR SVG, TV App (`/`) và trang cấu hình mobile (`/config`) |
| `server/src/index.ts` | Điểm khởi chạy Companion Server, đọc biến môi trường (`USB_ROOT`, `DATA_DIR`, `PORT`), in `IP:port` |
| `tv-app/src/api.ts` | Lưu/đọc `serverUrl`, gọi REST API, nghe SSE và tự kết nối lại theo backoff |
| `tv-app/src/collage.ts` | Thuật toán ghép ảnh *Smart Auto* (ảnh dọc 2–3 ảnh, ảnh ngang 1 khung) và bố cục `single/pair/trio/grid4/mix` |
| `tv-app/src/playlist.ts` | Sắp xếp danh sách phát (tên/ngày chụp/ngẫu nhiên), lặp vô hạn và `FrameHistory` bấm lùi đúng tổ hợp |
| `tv-app/src/transitions.ts` | Bộ trình chiếu hai lớp đệm 6 hiệu ứng (`fade`, `slide`, `push`, `cross-zoom`, `cut`, `random`), Ken Burns và viền |
| `tv-app/src/remote.ts` | Ánh xạ phím Remote webOS (D-pad, `OK`, `Back` `461`, `Play-Pause`, `Info` `457`) và Magic Remote |
| `tv-app/src/overlay.ts` | Lớp phủ đồng hồ, ngày chụp, tên album có pixel shift định kỳ và thông báo góc mất LAN/USB |
| `tv-app/src/keep-awake.ts` | Quản lý phần tử `<video>` im lặng `1×1` giúp ngăn screensaver webOS khi đang chiếu |
| `tv-app/src/ui-setup.ts` | Màn hình nhập và kiểm tra `IP:port` của Companion Server ở lần mở đầu tiên |
| `tv-app/src/ui-controls.ts` | Thanh điều khiển nhanh, bảng Cài đặt trên TV, hộp thoại QR và xác nhận thoát |
| `tv-app/src/main.ts` | Điểm khởi chạy TV App, điều phối luồng tự phát, kết nối SSE, điều khiển và phục hồi lỗi |
| `tv-app/public/index.html` | Khung HTML TV App dùng script IIFE tương thích `file://` và `http://` |
| `tv-app/public/styles.css` | CSS tương thích Chromium 68 (`grid-gap`, `filter: blur()`, `transform`/`opacity`) |
| `tv-app/webos/appinfo.json` | Metadata đóng gói ứng dụng LG webOS (`disableBackHistoryAPI: true`) |
| `mobile-ui/src/main.ts` | Logic trang cấu hình điện thoại chọn nhiều thư mục, sửa tuỳ chọn và đồng bộ SSE hai chiều |
| `mobile-ui/public/index.html` | Giao diện HTML trang cấu hình điện thoại (`/config`) |
| `mobile-ui/public/styles.css` | CSS tối ưu màn hình dọc điện thoại |
| `scripts/build.mjs` | Script `esbuild` đóng gói `server`, `tv-app` (IIFE `chrome68`) và `mobile-ui` |
| `scripts/package-ipk.mjs` | Script Node.js đóng gói trực tiếp tệp `.ipk` chuẩn GNU `ar` không cần webOS SDK |
| `deploy/Dockerfile` | Dockerfile build Companion Server tương thích `linux/arm/v7` (Raspberry Pi 2) |
| `deploy/lg-slideshow.service` | Unit file `systemd` tự khởi chạy server trên Raspberry Pi OS |
| `README.md` | Hướng dẫn cài đặt trên Raspberry Pi 2, đóng gói/cài `.ipk` qua Developer Mode và mở dự phòng |
| `tests/shared/settings-schema.test.ts` | Kiểm thử giá trị mặc định và chuẩn hoá biên cho cấu hình |
| `tests/server/exif.test.ts` | Kiểm thử đọc kích thước, EXIF Orientation 1/3/6/8, ngày chụp và buffer hỏng |
| `tests/server/scanner.test.ts` | Kiểm thử quét chỉ đọc, bật/tắt thư mục con và bỏ qua ảnh hỏng |
| `tests/server/watcher.test.ts` | Kiểm thử thêm/xoá ảnh, rút USB (`disconnected`) và cắm lại (`ready`) |
| `tests/server/cache-resizer.test.ts` | Kiểm thử resize `1920`/`3840`, xoay EXIF, concurrency = 1, cache hit và LRU eviction |
| `tests/server/api-sync.test.ts` | Kiểm thử lưu `settings.json`, SSE hub, REST API, QR SVG, `/config` và đồng bộ < 2 giây |
| `tests/tv/collage-playlist.test.ts` | Kiểm thử playlist, Smart Auto/bố cục thủ công, `FrameHistory`, 6 hiệu ứng, Ken Burns và viền |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử API client backoff, ánh xạ phím Remote, bảng cài đặt TV, overlay pixel shift và keep-awake |
| `tests/packaging/ipk-chrome68.test.ts` | Kiểm thử tương thích Chromium 68 của TV bundle và cấu trúc GNU `ar` của gói `.ipk` |

### Risks & Trade-offs

- **Chống screensaver bằng `<video>` im lặng `1×1`**: đây không phải API chính thức của LG nên cần kiểm thử thực tế trên LG UN7350PTD firmware `04.64` (vì màn hình là LCD nên có thể tắt thêm Screen Saver trong cài đặt TV nếu firmware chặn).
- **Thời hạn phiên Developer Mode**: ứng dụng `.ipk` cài qua Developer Mode cần gia hạn định kỳ; giảm thiểu bằng việc phục vụ luôn giao diện TV tại `http://<LAN-IP>:<port>/` để mở dự phòng ngay trên trình duyệt TV.
- **Độ trễ tạo ảnh lần đầu trên Raspberry Pi 2**: ảnh độ phân giải lớn (12MP–48MP) chưa có trong cache có thể tốn khoảng 0,5–2 giây khi resize; giảm thiểu bằng preload khung kế tiếp phía TV và lưu cache đĩa.
- **Không có xác thực trong mạng LAN**: phù hợp sử dụng nội bộ gia đình; không nên mở cổng dịch vụ ra Internet.

### Migration

- Dự án mới hoàn toàn, không có dữ liệu cũ cần di trú.

### Open Questions

- Kiểm chứng trực tiếp trên **LG UN7350PTD (`04.64`)**: mã phím thực tế cho `Back` (`461`), `Info` (`457`), phím Play/Pause trên Magic Remote và hiệu quả giữ màn hình sáng bằng video `1×1` trong phiên chiếu kéo dài.
- Xác nhận đường dẫn tự động mount USB trên hệ điều hành đang chạy trên **Raspberry Pi 2** (ví dụ `/media/pi/...`, `usbmount` hoặc quy tắc `udev`).

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
