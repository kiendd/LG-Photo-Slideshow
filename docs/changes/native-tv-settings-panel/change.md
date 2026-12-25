---
id: native-tv-settings-panel
title: Bảng Cài đặt đầy đủ 4 thẻ ngay trên ứng dụng TV LG Native
status: in-progress
classification: architectural
created: 2026-12-25
domains: [tv-slideshow, settings-sync]
---

# Bảng Cài đặt đầy đủ 4 thẻ ngay trên ứng dụng TV LG Native

## Why

Ứng dụng TV Native hiện mới có thanh điều khiển nhanh xoay vòng một vài tuỳ chọn cơ bản. Khi hệ thống đã hỗ trợ tới 16 chế độ chuyển cảnh, ảnh động Apple Live Photo, nhạc nền MP3 và nhiều thư mục ảnh trên USB, người dùng ngồi xem TV cần một bảng Cài đặt đầy đủ ngay trên màn hình để chỉnh trực tiếp bằng Remote TV mà không bắt buộc phải cầm điện thoại quét mã QR.

## What Changes

Bổ sung 3 yêu cầu mới trên 2 miền sản phẩm:

- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-032` về màn hình Cài đặt đầy đủ 4 thẻ điều khiển bằng Remote TV kèm lưới chọn trực tiếp 16 hiệu ứng chuyển cảnh, và `REQ-TV-SLIDESHOW-033` về duyệt và chọn nhiều thư mục ảnh có cuộn trực tiếp trên TV.
- **Settings & Sync (`product.settings-sync`)**: thêm `REQ-SETTINGS-SYNC-008` về đồng bộ hai chiều đầy đủ toàn bộ trường cấu hình giữa màn hình Cài đặt TV gốc và trang `/config`.

## Scope

### In scope

- Màn hình Cài đặt đầy đủ 4 thẻ ngay trên ứng dụng TV gốc:
  - *Trình chiếu*: chế độ thời gian (cố định / ngẫu nhiên `min–max` kèm mức gợi ý nhanh), thứ tự phát ảnh, bật/tắt Apple Live Photo.
  - *Bố cục & Hiệu ứng*: bố cục ghép ảnh, chế độ xử lý viền, khoảng cách viền, lưới chọn trực tiếp 16 chế độ chuyển cảnh, tốc độ chuyển cảnh, bật/tắt Ken Burns, chế độ hiệu năng.
  - *Nhạc & Lớp phủ*: bật/tắt nhạc nền, âm lượng `0–100%`, thứ tự phát nhạc, nút bài trước/bài tiếp, bật/tắt đồng hồ, ngày chụp, địa điểm và tên album.
  - *Thư mục & Hệ thống*: bật/tắt quét thư mục con, danh sách cuộn chọn nhiều thư mục hoặc *Tất cả thư mục*, độ phân giải `1080p`/`4K`, mở mã QR `/config` và đổi địa chỉ Server.
- Điều khiển đầy đủ bằng D-pad (Lên/Xuống/Trái/Phải/OK/Back) và con trỏ Magic Remote; chỉnh trực tiếp bằng phím Trái/Phải hoặc bấm OK để đổi giá trị và tự lưu tức thì lên Media Server.
- Đồng bộ hai chiều toàn bộ trường cấu hình trong vòng 2 giây với `/config` và giữ nguyên thanh điều khiển nhanh cùng mã QR.

### Out of scope

- Không thay đổi giao diện `/config` trên điện thoại hoặc bản Web TV dự phòng (đã có bảng cài đặt riêng).
- Không thêm tính năng quản lý hay xoá tệp trên USB hoặc quản lý danh sách phát từng bài nhạc thủ công.
- Không yêu cầu bổ sung API mới trên Media Server (tái sử dụng toàn bộ điểm truy vấn cấu hình, thư mục, lệnh nhạc và kênh đồng bộ hiện có).

## Impact

- **TV Slideshow (`product.tv-slideshow`)**: mở rộng ứng dụng TV gốc với trạng thái màn hình Cài đặt 4 thẻ, lưới chọn trực tiếp 16 hiệu ứng, danh sách thư mục cuộn và nút mở Cài đặt từ thanh điều khiển nhanh cùng nút nổi.
- **Settings & Sync (`product.settings-sync`)**: mở rộng đồng bộ hai chiều đầy đủ tất cả trường cấu hình từ ứng dụng TV gốc lên Media Server.

## Design

### Context

Ứng dụng TV Native C++17 / SDL2 / OpenGL ES 2.0 (`tv-native/`) chạy 60fps trên **LG UN7350PTD** (webOS 5.0, ARMv7, chưa root) hiện mới có Quick Control Bar xoay vòng các tuỳ chọn cơ bản. Cần bổ sung màn hình **Cài đặt đầy đủ 4 thẻ** điều khiển bằng cả D-pad lẫn con trỏ Magic Remote, tái sử dụng 100% API hiện có trên Media Server (`/api/settings`, `/api/folders`, `/api/music/command`, `/api/events`) và không phát sinh phụ thuộc `.so` mới.

### Decisions

1. **Tách máy trạng thái điều hướng khỏi lớp vẽ OpenGL (`tv-native/src/settings_panel.{hpp,cpp}`)**
   - **Chọn**: Đặt `SettingsPanelState` trong thư viện tĩnh `slideshow_core` (thuần C++17, không phụ thuộc SDL2/OpenGL) để kiểm thử đầy đủ trên host `ctest` toàn bộ 4 thẻ, thao tác Trái/Phải/OK, lưới `4×4` chọn 16 hiệu ứng, cuộn danh sách thư mục >10 mục và bảo toàn vị trí focus khi nhận đồng bộ SSE.
   - **Từ chối**: Viết toàn bộ logic điều hướng lẫn vào `main.cpp` vì khó kiểm thử tự động và dễ sai lệch biên focus.

2. **Đồng bộ đầy đủ 100% trường `Settings` và `/api/folders` trong `models.{hpp,cpp}`**
   - **Chọn**: Bổ sung `folders`, `includeSubfolders`, `FolderInfo`, `parseFoldersJson`, `toggleFolderSelection` và mở rộng `serializeSettingsPatch` gửi trọn vẹn bộ cấu hình (thư mục, quét thư mục con, thời gian cố định/ngẫu nhiên, thứ tự ảnh, Live Photo, bố cục, viền, khoảng cách viền, hiệu ứng & tốc độ chuyển cảnh, Ken Burns, hiệu năng, nhạc nền, lớp phủ thông tin, độ phân giải tối đa) để mọi thay đổi trên TV lưu tức thì và đồng bộ 2 chiều với `/config`.
   - **Từ chối**: Gửi từng trường rời rạc theo từng nút bấm vì dễ lệch trạng thái giữa TV và `/config`.

3. **Bố cục giao diện TV 1920×1080 trong `text_renderer.{hpp,cpp}`**
   - **Chọn**: Modal trung tâm `1340×860px` gồm thanh 4 thẻ ở trên, tối đa `8` dòng hiển thị mỗi trang kèm chỉ báo cuộn `▲/▼`, ký hiệu `◀ Giá trị ▶` cho dòng chỉnh trực tiếp, badge trạng thái cho công tắc/thư mục, và lớp phủ lưới `4×4` khi chọn trong 16 kiểu chuyển cảnh. Đổi nút nổi đầu tiên góc trên phải thành `Cài đặt` (mở thẳng bảng 4 thẻ) và bổ sung nút `Cài đặt` vào thanh điều khiển nhanh (12 nút tự xếp gọn 2 hàng `6+6`).
   - **Từ chối**: Xếp 16 hiệu ứng thành một dòng xoay vòng duy nhất vì bấm rất mất thời gian.

4. **Bảng ánh xạ tệp (File Map)**

| File | Responsibility |
|---|---|
| `tv-native/src/models.hpp` | Khai báo `folders`, `includeSubfolders`, `FolderInfo`, `parseFoldersJson`, `toggleFolderSelection` và helper nhãn tiếng Việt |
| `tv-native/src/models.cpp` | Parse/serialize đầy đủ toàn bộ trường `Settings`, parse `/api/folders` và ánh xạ nhãn/step cho mọi tuỳ chọn |
| `tv-native/src/settings_panel.hpp` | Khai báo `SettingsPanelState`, `SettingsRow`, `SettingsAction`, `NavKey` thuần C++17 |
| `tv-native/src/settings_panel.cpp` | Cài đặt logic 4 thẻ, chỉnh trực tiếp Trái/Phải/OK, lưới `4×4` 16 hiệu ứng, cuộn danh sách thư mục và bảo toàn focus khi đồng bộ SSE |
| `tv-native/CMakeLists.txt` | Đưa `src/settings_panel.cpp` vào thư viện `slideshow_core` |
| `tv-native/tests/core_tests.cpp` | Kiểm thử host (`ctest`) cho toàn bộ `models` mở rộng và `SettingsPanelState` |
| `tv-native/src/text_renderer.hpp` | Khai báo `SettingsHitTargets` và `drawSettingsModal` |
| `tv-native/src/text_renderer.cpp` | Vẽ bảng Cài đặt 4 thẻ tiếng Việt, chỉ báo cuộn, lưới `4×4` 16 hiệu ứng và cập nhật nút nổi |
| `tv-native/src/main.cpp` | Tích hợp `AppMode::SettingsPanel`, nạp `/api/folders`, điều khiển D-pad + Magic Remote, gửi `PUT /api/settings` và đồng bộ SSE không mất focus |

### Risks & Trade-offs

- **Tên thư mục quá dài**: có thể tràn cột nhãn trên màn hình 1920×1080 → cắt gọn hiển thị kèm `...` dựa trên chiều rộng đo từ `measureText`.
- **Bấm chỉnh nhanh liên tiếp** (ví dụ tăng/giảm âm lượng): cập nhật lạc quan ngay trên `settings` cục bộ và gửi `PUT /api/settings` bất đồng bộ với bộ đếm thứ tự để phản hồi tức thì không khựng.

### Migration

Không thay đổi lược đồ dữ liệu trên Media Server hay định dạng `settings.json`; cài đè file `.ipk` mới lên bản `2.0.0` hiện tại là sử dụng ngay.

### Open Questions

Không có.

## Outcome
