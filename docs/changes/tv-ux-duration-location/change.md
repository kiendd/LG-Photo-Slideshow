---
id: tv-ux-duration-location
title: Nút mở Cài đặt trực quan, thời gian khung ngẫu nhiên và hiển thị địa điểm/ngày giờ chụp
status: in-progress
classification: architectural
created: 2026-12-24
domains: [media-server, tv-slideshow, settings-sync]
---

# Nút mở Cài đặt trực quan, thời gian khung ngẫu nhiên và hiển thị địa điểm/ngày giờ chụp

## Why

Trong quá trình sử dụng thực tế trên TV LG UN7350PTD, người dùng gặp ba hạn chế trải nghiệm:

1. Khó tìm và mở bảng Cài đặt ngay trong ứng dụng slideshow vì hiện chỉ mở được bằng phím `OK`/`Play-Pause` mà chưa có nút nổi hay phản hồi khi di chuyển/nhấp con trỏ Magic Remote.
2. Thời gian chuyển khung chỉ chọn được một con số cố định, chưa hỗ trợ đặt ngẫu nhiên theo khoảng (như `10–30 giây`) hoặc tuỳ chỉnh khoảng thời gian linh hoạt.
3. Lớp phủ thông tin ảnh mới chỉ có ngày chụp và tên thư mục, thiếu giờ chụp chi tiết và địa điểm chụp từ toạ độ GPS trong ảnh.

## What Changes

Bổ sung 6 yêu cầu mới trên ba domain:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-013` và `REQ-MEDIA-SERVER-014` về trích xuất toạ độ GPS từ EXIF ở chế độ chỉ đọc và chuyển đổi sang tên địa điểm bằng cơ chế kết hợp bảng địa danh offline cùng tra cứu nền có lưu đệm bền vững.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-020` đến `REQ-TV-SLIDESHOW-022` về lối vào mở Cài đặt trực quan bằng con trỏ Magic Remote kèm gợi ý ngắn khi mới mở ứng dụng, chế độ thời gian khung cố định hoặc ngẫu nhiên theo khoảng `min–max`, và hiển thị ngày giờ chụp cùng địa điểm gọn gàng ở góc màn hình.
- **Settings & Sync (`product.settings-sync`)**: thêm `REQ-SETTINGS-SYNC-006` về lưu trữ bền vững, tương thích ngược và đồng bộ hai chiều các tuỳ chọn thời gian ngẫu nhiên và hiển thị địa điểm giữa TV và trang `/config`.

## Scope

### In scope

- Nút mở nhanh Cài đặt / thanh điều khiển hiện lên khi di chuyển hoặc nhấp con trỏ Magic Remote trên màn hình đang chiếu (tự ẩn sau vài giây không tương tác) kèm gợi ý ngắn khi mới vào slideshow.
- Chế độ thời gian mỗi khung hỗ trợ cả *Cố định* (tuỳ chỉnh giây) và *Ngẫu nhiên theo khoảng* (`min–max` giây, có sẵn các mức nhanh như `10–30s` trên TV và nhập tuỳ chỉnh trên cả TV lẫn `/config`).
- Trích xuất toạ độ GPS từ EXIF ở chế độ chỉ đọc và chuyển thành tên địa điểm theo cơ chế kết hợp: bảng địa danh offline (63 tỉnh/thành + điểm du lịch chính VN & thành phố lớn thế giới) kết hợp tra cứu chi tiết nền có lưu đệm bền vững trên đĩa khi Pi có Internet.
- Hiển thị ngày giờ chụp đầy đủ và tên địa điểm chụp gọn ở góc màn hình (gộp gọn cho khung ghép nhiều ảnh), kèm tuỳ chọn bật/tắt độc lập đồng bộ hai chiều TV ↔ `/config`.

### Out of scope

- Không chèn chữ chú thích đè lên từng ô ảnh con trong khung ghép.
- Không yêu cầu tài khoản, API key trả phí hay kết nối Internet bắt buộc (luôn có địa danh offline dự phòng).
- Không ghi sửa tệp ảnh gốc trên USB.

## Impact

- **Domain bị ảnh hưởng**: `product.media-server`, `product.tv-slideshow` và `product.settings-sync`.
- **Liên kết yêu cầu hiện có**: mở rộng hành vi cho `REQ-MEDIA-SERVER-002`, `REQ-MEDIA-SERVER-006`, `REQ-TV-SLIDESHOW-006`, `REQ-TV-SLIDESHOW-007`, `REQ-TV-SLIDESHOW-008` và `REQ-SETTINGS-SYNC-001`.
- **Tương thích ngược**: cấu hình cũ đã lưu vẫn giữ nguyên `slideDurationSec`, tự mặc định chế độ thời gian về *Cố định*, khoảng ngẫu nhiên mặc định `10–30` giây và mặc định bật hiển thị địa điểm chụp.
- **An toàn dữ liệu USB**: bộ nhớ đệm tra cứu địa điểm chỉ lưu trong thư mục dữ liệu của server (`DATA_DIR`), tuyệt đối không ghi vào USB nguồn.

## Design

### Context

Qua kiểm tra mã nguồn hiện tại có ba khoảng trống rõ rệt:

1. **Khó tìm nút Cài đặt trên TV**: `#stage` chưa có xử lý di chuyển/nhấp con trỏ Magic Remote và không có nút nổi mở nhanh Cài đặt nên người dùng chỉ biết bấm phím `OK` mới thấy menu.
2. **Thời gian mỗi khung cố định**: `Settings` mới chỉ lưu một số duy nhất `slideDurationSec`, chưa hỗ trợ chế độ ngẫu nhiên theo khoảng (như `10–30` giây) hay tuỳ chỉnh `min–max`.
3. **Thiếu GPS/địa điểm và giờ chụp**: `server/src/exif.ts` mới đọc cờ xoay và `DateTimeOriginal`, chưa đọc GPS IFD (`0x8825`); `tv-app/src/overlay.ts` mới hiển thị ngày chụp (`DD/MM/YYYY`), chưa có giờ chụp và tên địa điểm.

### Decisions

#### 1. Schema thời gian linh hoạt & tương thích ngược (`shared/types.ts`, `shared/settings-schema.ts`, `tv-app/src/ui-controls.ts`, `mobile-ui/`)
- **Chọn**: Thêm `SlideDurationMode = 'fixed' | 'random'`, `slideDurationMinSec` (mặc định `10`), `slideDurationMaxSec` (mặc định `30`), `overlay.showLocation` (mặc định `true`), cùng hàm dùng chung `resolveSlideDurationSec(settings, rng?)` trả về `slideDurationSec` hoặc số nguyên ngẫu nhiên trong `[min, max]` (tự hoán đổi nếu `min > max`, kẹp trong `[3, 3600]`). Hỗ trợ bật/tắt chế độ, mức nhanh (`5–15s`, `10–30s`, `15–45s`, `20–60s`) và tuỳ chỉnh `min–max` trên cả bảng cài đặt TV lẫn trang `/config`.
- **Loại bỏ**: Thay thế hẳn `slideDurationSec` bằng trường khoảng mới gây phá vỡ tương thích ngược.
- **Lý do**: Giữ nguyên 100% cấu hình đã lưu của người dùng cũ, đồng thời hỗ trợ linh hoạt cả cố định lẫn ngẫu nhiên.

#### 2. Đọc toạ độ GPS EXIF nhị phân không thêm thư viện (`server/src/exif.ts`, `server/src/scanner.ts`)
- **Chọn**: Mở rộng `parseTiffExif()` đi theo tag `0x8825` (GPS IFD) ngay trong bộ đệm 64KB chỉ đọc sẵn có, giải mã `GPSLatitudeRef`/`GPSLatitude` và `GPSLongitudeRef`/`GPSLongitude` (3 bộ số hữu tỉ DMS) sang `{ lat, lon }` thập phân đã kiểm tra biên và gắn vào `PhotoItem.gps`.
- **Loại bỏ**: Cài thêm thư viện EXIF nặng hoặc đọc toàn bộ tệp ảnh gốc.
- **Lý do**: Cực nhanh trên Raspberry Pi 2, không thêm phụ thuộc mới và đảm bảo USB chỉ đọc tuyệt đối.

#### 3. Hybrid Reverse Geocoder: Offline tức thì + Nominatim nền có cache (`server/src/geocoder.ts`, `server/src/app.ts`, `server/src/index.ts`)
- **Chọn**: Xây dựng `LocationResolver` kết hợp bảng địa danh tích hợp sẵn (63 tỉnh/thành + các điểm du lịch chính Việt Nam + ~80 thành phố lớn thế giới, khớp gần nhất theo công thức haversine trong ngưỡng) với tra cứu chi tiết nền qua OpenStreetMap Nominatim giới hạn tần suất (`≥1100ms`/lượt), lưu nguyên tử vào `DATA_DIR/geocode-cache.json` theo lưới `0.01°` (~1,1km). `app.ts` trả `photo.location` ngay lập tức (cache → offline), và khi tra cứu nền có kết quả chi tiết hơn thì làm mới memo slides và phát SSE `library:updated`.
- **Loại bỏ**: Chặn quét ảnh để chờ mạng Internet hoặc yêu cầu API key trả phí.
- **Lý do**: Hoạt động tức thì cả khi Pi mất mạng, tự nâng cấp lên tên quận/huyện/phường khi có Internet và không bao giờ ghi dữ liệu lên USB.

#### 4. Lối vào Cài đặt trực quan cho Magic Remote & lớp phủ góc gọn đẹp (`tv-app/public/index.html`, `tv-app/public/styles.css`, `tv-app/src/overlay.ts`, `tv-app/src/main.ts`)
- **Chọn**: Thêm cụm nút nổi `#floating-controls` (`⚙ Cài đặt`, `☰ Điều khiển`) tự hiện khi di chuyển con trỏ và tự ẩn sau 4,5 giây không tương tác; nhấp trực tiếp vào `#stage` mở thanh điều khiển nhanh; hiển thị toast gợi ý 5 giây lúc mới vào phiên (`"Bấm OK hoặc chạm màn hình để mở Cài đặt"`). Mở rộng `formatOverlayData()` trong `overlay.ts` để hiện ngày giờ chụp đầy đủ `DD/MM/YYYY HH:mm` và gộp gọn các địa điểm không trùng lặp (`📍 ...`) ở góc màn hình.
- **Loại bỏ**: Hiện nút cố định vĩnh viễn (nguy cơ lưu ảnh màn hình) hoặc chèn chữ đè lên từng ô ảnh con trong khung ghép.
- **Lý do**: Dễ thấy ngay với Magic Remote mà không làm rối ảnh hay gây burn-in.

#### 5. Bản đồ tệp (File Map)

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `SlideDurationMode`, `slideDurationMode`, `slideDurationMinSec`, `slideDurationMaxSec`, `OverlaySettings.showLocation`, `PhotoItem.gps`, `PhotoItem.location` |
| `shared/settings-schema.ts` | Chuẩn hoá trường thời gian/địa điểm với bất biến `min ≤ max` và export `resolveSlideDurationSec` |
| `server/src/exif.ts` | Phân tích GPS IFD (`0x8825`) DMS sang `{ lat, lon }` hợp lệ |
| `server/src/scanner.ts` | Gắn toạ độ `gps` đã phân tích vào `PhotoItem` |
| `server/src/geocoder.ts` | Bảng địa danh offline VN/thế giới + `LocationResolver` tra cứu nền Nominatim có cache `DATA_DIR/geocode-cache.json` |
| `server/src/app.ts` | Tích hợp `locationResolver` vào `/api/photos` và `/api/slides`, làm mới memo và phát `library:updated` khi tra cứu nền xong |
| `server/src/index.ts` | Khởi tạo `LocationResolver` theo `DATA_DIR` và truyền vào `createAppServer` |
| `tv-app/src/ui-controls.ts` | Bổ sung chế độ thời gian, preset/min/max ngẫu nhiên và bật/tắt `Hiện địa điểm chụp` |
| `mobile-ui/public/index.html` | Bổ sung chọn chế độ thời gian, ô nhập min/max + preset nhanh và checkbox `showLocation` |
| `mobile-ui/src/main.ts` | Gắn sự kiện và đồng bộ các trường thời gian ngẫu nhiên cùng `showLocation` qua `/api/settings` + SSE |
| `tv-app/public/index.html` | Thêm `#floating-controls` (`⚙ Cài đặt`, `☰ Điều khiển`) |
| `tv-app/public/styles.css` | Định kiểu `#floating-controls` tương thích Chromium 68 (mờ ẩn mượt) |
| `tv-app/src/overlay.ts` | Hiển thị ngày giờ `DD/MM/YYYY HH:mm` và gộp gọn `location` theo `showDate`/`showLocation` |
| `tv-app/src/main.ts` | Nối sự kiện di chuyển/nhấp con trỏ, gợi ý khởi động và tính thời lượng bằng `resolveSlideDurationSec` cho từng khung |
| `tests/shared/settings-schema.test.ts` | Kiểm thử chuẩn hoá, hoán đổi `min > max`, `resolveSlideDurationSec` và fallback cấu hình cũ |
| `tests/server/exif.test.ts` | Kiểm thử đọc EXIF GPS (N/S/E/W DMS hợp lệ và từ chối toạ độ lỗi) |
| `tests/server/geocoder.test.ts` | Kiểm thử tra cứu offline VN/thế giới, lưu cache đĩa `DATA_DIR` và tra cứu nền Nominatim giả lập |
| `tests/server/api-sync.test.ts` | Kiểm thử `/api/settings` đồng bộ thời gian/địa điểm, `/config` có các ô điều khiển mới và `/api/slides` trả `location` |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `formatOverlayData` ngày giờ + gộp địa điểm + cờ `showLocation` và nhãn TV |

### Risks & Trade-offs

- **Giới hạn tần suất Nominatim công khai (1 req/s)**: giảm thiểu bằng giới hạn tốc độ `≥1100ms`, làm tròn lưới `0.01°` (~1,1km), lưu cache vĩnh viễn trên đĩa và luôn có địa danh offline dự phòng tức thì.
- **Ảnh bị xoá EXIF (ảnh tải từ mạng xã hội/chat)**: tự động bỏ qua ngày giờ và địa điểm gọn gàng, không hiển thị chuỗi rỗng.

### Migration

- Tệp `settings.json` cũ tự động giữ nguyên `slideDurationSec`, mặc định `slideDurationMode: 'fixed'`, `slideDurationMinSec: 10`, `slideDurationMaxSec: 30` và `overlay.showLocation: true`.

### Open Questions

- Không có.

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
