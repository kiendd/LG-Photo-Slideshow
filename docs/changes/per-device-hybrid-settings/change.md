---
id: per-device-hybrid-settings
title: Lưu cấu hình độc lập theo từng thiết bị (Hybrid: lưu cục bộ trên TV + đồng bộ theo mã thiết bị trên Pi)
status: implemented
classification: architectural
created: 2026-12-26
domains: [media-server, tv-slideshow, settings-sync]
---

# Lưu cấu hình độc lập theo từng thiết bị (Hybrid: lưu cục bộ trên TV + đồng bộ theo mã thiết bị trên Pi)

## Why

Hiện tại toàn bộ thiết bị (TV LG phòng khách, TV phụ, trình giả lập trên macOS, Web TV) đều dùng chung một tệp cấu hình duy nhất trên Raspberry Pi. Điều này gây ra 2 vấn đề rõ rệt trong thực tế:

1. **Xung đột giữa nhiều thiết bị**: chỉnh chế độ hoặc bố cục trên Simulator macOS lập tức làm thay đổi luôn TV phòng khách đang trình chiếu.
2. **Dễ mất tuỳ chọn mới khi lệch phiên bản**: nếu ứng dụng TV đã cập nhật có thêm tuỳ chọn hiển thị mới mà server trên Pi chưa kịp cập nhật, server có thể gạt bỏ trường mới và làm sai trạng thái chế độ.

Trong khi đó, nếu bỏ hẳn lưu cấu hình trên Pi và chỉ lưu cục bộ trên TV thì sẽ mất khả năng chỉnh bằng điện thoại qua mã QR (`/config`) và làm suy yếu khả năng lập bố cục *Smart Auto* trên Pi. Kiến trúc **Hybrid theo từng thiết bị** giữ trọn ưu điểm của cả hai hướng.

## What Changes

Bổ sung 5 yêu cầu mới trên 3 miền sản phẩm:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-020` về lập danh sách khung trình chiếu độc lập theo cấu hình của từng thiết bị.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-040` về lưu cục bộ cấu hình kèm định danh thiết bị trên ứng dụng TV và Simulator, và `REQ-TV-SLIDESHOW-041` về cô lập đồng bộ cấu hình theo thiết bị và tạo mã QR riêng cho từng TV.
- **Settings & Sync (`product.settings-sync`)**: thêm `REQ-SETTINGS-SYNC-011` về lưu trữ bền vững cấu hình riêng từng thiết bị kèm bảo toàn trường mở rộng và tương thích ngược, và `REQ-SETTINGS-SYNC-012` về chọn thiết bị mục tiêu trên trang `/config` và đồng bộ hai chiều độc lập trong 2 giây.

## Scope

### In scope

- Mỗi thiết bị (TV LG Native, Web TV, Simulator macOS) tự tạo và lưu bền vững mã định danh thiết bị duy nhất cùng tên thân thiện (ví dụ *LG TV*, *macOS Simulator*, *Web TV*), kèm bản sao cấu hình cục bộ và dấu thời gian chỉnh sửa gần nhất.
- Media Server lưu trữ bền vững bộ cấu hình riêng cho từng thiết bị (giữ hồ sơ mặc định cho thiết bị cũ chưa gửi mã định danh), bảo toàn nguyên vẹn các trường mở rộng chưa nhận biết (pass-through) và hoà giải giữa bản cục bộ với bản trên server theo dấu thời gian mới nhất khi kết nối lại.
- Media Server lập danh sách khung trình chiếu (`/api/slides`) riêng theo thư mục nguồn, quét thư mục con, thứ tự phát, chế độ bố cục và độ phân giải tối đa của từng thiết bị.
- Các sự kiện cập nhật cấu hình thời gian thực (SSE) được gắn phạm vi theo mã thiết bị để thao tác trên một thiết bị (như Simulator macOS) không bao giờ tác động sang thiết bị khác (như TV phòng khách).
- Mã QR hiển thị trên mỗi TV trỏ thẳng tới `/config` đã chọn sẵn đúng thiết bị đó; trang `/config` có bộ chọn thiết bị ở đầu trang để điện thoại chuyển đổi cấu hình cho từng TV độc lập trong vòng 2 giây.

### Out of scope

- Không bổ sung tài khoản người dùng, đăng nhập mật khẩu hay đồng bộ đám mây giữa các mạng LAN khác nhau.
- Không xoá hay đổi tên tệp ảnh/nhạc trên USB và không tách riêng bộ nhớ đệm ảnh đã nén theo từng thiết bị (dùng chung cache ảnh để tiết kiệm dung lượng cho Raspberry Pi 2).
- Không tự động sao chép cấu hình từ thiết bị này sang thiết bị khác.

## Impact

- **Media Server (`product.media-server`)**: lưu trữ và lập bố cục khung trình chiếu tách biệt theo mã thiết bị, giữ tương thích với ứng dụng cũ không gửi mã.
- **TV Slideshow (`product.tv-slideshow`)**: ứng dụng TV gốc, Simulator macOS và TV Web tự lưu cục bộ cấu hình + mã thiết bị, hoà giải theo dấu thời gian mới nhất, lọc đúng sự kiện đồng bộ của mình và sinh mã QR gắn đúng thiết bị.
- **Settings & Sync (`product.settings-sync`)**: lưu trữ cấu hình theo thiết bị kèm bảo toàn trường mở rộng và bổ sung bộ chọn thiết bị trên trang `/config`.

## Design

### Context

Hệ thống **LG Slideshow** hiện lưu một tệp `data/settings.json` duy nhất trên Raspberry Pi, dẫn đến xung đột khi vừa chạy TV LG phòng khách vừa thử nghiệm trên Simulator macOS (hoặc nhiều TV), đồng thời dễ mất trường cấu hình mới khi server cũ hơn client. Mô hình **Hybrid theo từng thiết bị** giữ lại toàn bộ ưu điểm của `/config` QR và lập bố cục *Smart Auto* trên Pi, nhưng tách riêng hồ sơ theo `deviceId`, lưu bản cục bộ trên mỗi TV và bảo toàn các trường mở rộng.

### Decisions

1. **Tách `data/devices.json` song song với `data/settings.json` truyền thống**
   - **Chọn**: Giữ nguyên `data/settings.json` cho hồ sơ `'default'` (tương thích 100% client cũ không gửi `deviceId`), lưu các thiết bị định danh trong `data/devices.json` gồm `{ settings, extras, deviceId, deviceName, updatedAt, lastSeenAt }`. Mọi khoá lạ chưa thuộc schema chuẩn được lưu vào `extras` và trả nguyên vẹn khi đọc/ghi/phát SSE (pass-through).
   - **Từ chối**: Xoá bỏ `data/settings.json` vì làm gãy tương thích với bản app cũ đang cài trên TV.

2. **Lưu cục bộ trên TV/Simulator và hoà giải theo dấu thời gian `updatedAt`**
   - **Chọn**: TV Native/Simulator lưu `deviceId`, `deviceName`, `settings`, `settingsUpdatedAt` ngay trong `~/.lg-slideshow-native.json` (`ConfigStore`); Web TV lưu trong `localStorage`. Khi mở app, TV dùng ngay cấu hình cục bộ; khi kết nối Pi, so sánh `updatedAt` (nếu `!hasLocal` hoặc `remoteUpdatedAt > localUpdatedAt` thì nhận từ server và lưu cục bộ; nếu `localUpdatedAt > remoteUpdatedAt` thì đẩy bản cục bộ lên server).
   - **Từ chối**: Luôn ghi đè bằng bản server khi kết nối vì sẽ làm mất chỉnh sửa ngoại tuyến hoặc trường mới khi server đang ở phiên bản cũ.

3. **Cô lập cache `/api/slides`, sự kiện SSE và mã QR theo `deviceId`**
   - **Chọn**: `app.ts` đọc `deviceId` từ `?deviceId=` / `?device=` / header `X-Device-Id` (hoặc body `PUT`/`POST`), memoize `getPlannedSlides` theo từng `deviceId` (giới hạn 16 mục để tiết kiệm RAM Pi 2), gắn `deviceId`/`deviceName`/`updatedAt` vào sự kiện SSE `settings:updated` và `music:command`, thêm `GET /api/devices` cùng SSE `devices:updated`, và sinh mã QR `/api/qr.svg?deviceId=<id>` trỏ tới `/config?device=<id>`.
   - **Từ chối**: Tách riêng cache ảnh JPEG đã nén theo thiết bị vì sẽ lãng phí dung lượng đĩa trên Raspberry Pi 2.

4. **Bộ chọn thiết bị ngay đầu trang `/config`**
   - **Chọn**: Thêm thẻ chọn thiết bị (`#deviceSelect`) ngay dưới header `/config`; tự chọn `?device=` từ mã QR (hoặc thiết bị hoạt động gần nhất); mọi thao tác `GET`/`PUT /api/settings`, lắng nghe SSE `settings:updated` và `POST /api/music/command` đều gắn đúng `selectedDeviceId`.
   - **Từ chối**: Buộc người dùng gõ tay mã thiết bị.

5. **Bảng ánh xạ tệp (File Map)**

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `DeviceSummary`, sự kiện SSE `'devices:updated'` |
| `server/src/settings-store.ts` | Quản lý `data/devices.json` + pass-through `extras` + `listDevices` / `touchDevice` / `updateForDevice` |
| `server/src/app.ts` | API `/api/devices`, phạm vi `deviceId` cho `/api/settings`, `/api/slides`, `/api/photos`, `/api/events`, `/api/qr.svg`, `/api/music/command` |
| `tests/server/api-sync.test.ts` | Kiểm thử cô lập 2 thiết bị, pass-through trường lạ, `/api/slides` độc lập, QR theo thiết bị, `/api/devices` |
| `tv-app/src/api.ts` | Lưu cục bộ `deviceId` + `settings` + `updatedAt`, `reconcileSettings`, gắn `deviceId` và lọc SSE |
| `tv-app/src/main.ts` | Nạp cấu hình cục bộ ngay khi mở, hoà giải khi kết nối và lưu cục bộ mỗi lần đổi |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `deviceId`, URL QR theo thiết bị, lọc SSE và `reconcileSettings` |
| `mobile-ui/public/index.html` | Thêm `#deviceSelect` đầu trang `/config` |
| `mobile-ui/public/styles.css` | Style gọn gàng cho bộ chọn thiết bị |
| `mobile-ui/src/main.ts` | Tải `/api/devices`, tự chọn `?device=`, chuyển thiết bị & phạm vi hoá lưu/SSE/nhạc |
| `tv-native/src/config_store.hpp` | Mở rộng `ConfigStore` lưu `deviceId`, `deviceName`, `settings`, `settingsUpdatedAt` |
| `tv-native/src/config_store.cpp` | Đọc/ghi nguyên tử tương thích ngược `~/.lg-slideshow-native.json` |
| `tv-native/src/models.hpp` | Khai báo `SyncDecision`, `SettingsSyncEnvelope`, `reconcileDeviceSettings`, `isEventForDevice`, `urlEncode` |
| `tv-native/src/models.cpp` | Cài đặt các hàm hoà giải, parse envelope, lọc thiết bị, encode URL |
| `tv-native/src/main.cpp` | Áp dụng lưu cục bộ, hoà giải khi kết nối, gắn `deviceId` vào API/SSE/QR |
| `tv-native/tests/core_tests.cpp` | Kiểm thử `ConfigStore` mở rộng, `reconcileDeviceSettings`, `parseSettingsEnvelope`, `isEventForDevice` |

### Risks & Trade-offs

- **Lệch đồng hồ giữa Pi và TV**: giảm thiểu bằng cách cập nhật lại `localUpdatedAt` theo `updatedAt` do server trả về sau mỗi `PUT` thành công.
- **Tăng RAM do memo `/api/slides` nhiều thiết bị**: giới hạn tối đa 16 hồ sơ trong `Map` (FIFO eviction).

### Migration

Không phá vỡ tương thích ngược: `data/settings.json` tiếp tục phục vụ client cũ (`'default'`); thiết bị mới tự đăng ký vào `data/devices.json` khi kết nối lần đầu; `~/.lg-slideshow-native.json` cũ tự được bổ sung `deviceId`, `deviceName`, `settings`.

### Open Questions

Không có.

## Outcome

<!-- productflow:archive điền mục này khi đóng thay đổi. -->

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
