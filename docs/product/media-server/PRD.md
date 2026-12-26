---
id: product.media-server
title: Media Server
type: domain
domain: media-server
parent: product
status: draft
updated: 2026-12-26
source_changes: [2026-12-26-instant-background-preload]
---

# Media Server

## Summary

Media Server là dịch vụ đồng hành siêu nhẹ chạy trên Raspberry Pi 2 (ARMv7, 1GB RAM) nơi gắn ổ USB chứa ảnh gia đình. Dịch vụ phục vụ ảnh ở chế độ chỉ đọc qua mạng LAN, tự phát hiện thay đổi nguồn, xoay ảnh theo EXIF và tối ưu kích thước ảnh trước khi gửi tới TV.

## Problem & Goals

TV LG chưa root không thể đọc trực tiếp USB vật lý, đồng thời trình duyệt trên TV dễ tràn bộ nhớ khi giải mã ảnh gốc độ phân giải cao. Raspberry Pi 2 có RAM hạn chế (1GB), CPU 32-bit và lưu trữ trên thẻ SD nên cần xử lý ảnh có kiểm soát.

- **An toàn dữ liệu**: chỉ đọc tệp ảnh trên USB, không bao giờ ghi hay xoá dữ liệu gốc.
- **Ổn định phần cứng**: giữ mức sử dụng RAM và dung lượng bộ nhớ đệm đĩa trong ngưỡng an toàn của Raspberry Pi 2.
- **Cập nhật tự động**: phản ánh kịp thời khi thêm/xoá ảnh hoặc rút/cắm nóng USB.

## Users & Use Cases

- **Chủ nhà cắm USB vào Raspberry Pi 2**: khởi chạy server để lấy địa chỉ `IP:port`, sau đó rút/cắm USB hoặc chép thêm ảnh mới mà không cần khởi động lại ứng dụng trên TV.
- **Ứng dụng TV Slideshow**: truy vấn danh sách thư mục, siêu dữ liệu ảnh, trạng thái USB và tải ảnh đã tối ưu độ phân giải.

## Requirements

### REQ-MEDIA-SERVER-023: Làm nóng bộ đệm ưu tiên đúng thứ tự khung sắp chiếu của các thiết bị đang hoạt động
**Status**: active
**Statement**: Hệ thống PHẢI ưu tiên làm nóng bộ đệm đĩa cho ít nhất `10` khung sắp chiếu kế tiếp theo đúng danh sách khung và đúng kích thước ô thực tế của từng thiết bị TV đang hoạt động (trước khi quét phần còn lại của thư viện), đồng thời vẫn giữ giới hạn xử lý tài nguyên an toàn cho Raspberry Pi 2 và luôn nhường ưu tiên tức thời cho yêu cầu tải khung trực tiếp từ TV.

#### Scenario: Thiết bị TV đang xem danh sách khung ở chế độ Smart Auto
- **WHEN** một thiết bị TV hoặc Simulator đang kết nối với cấu hình bố cục riêng (ví dụ *Smart Auto* có các ô ghép 2–3 ảnh)
- **THEN** Media Server ưu tiên làm nóng trước tối thiểu `10` khung sắp chiếu kế tiếp của đúng thiết bị đó ở đúng độ phân giải ô (kèm nền mờ nếu thiết bị bật *Fit nền mờ*) thay vì chỉ làm nóng hồ sơ mặc định

#### Scenario: Có yêu cầu tải tức thời khi đang làm nóng nền
- **WHEN** người dùng bấm chuyển khung trên TV đúng lúc bộ đệm đang làm nóng nền
- **THEN** yêu cầu tải khung trực tiếp được xử lý trước tác vụ làm nóng nền mà không gây treo hay vượt giới hạn tài nguyên của máy chủ

## Behavior Details

Các yêu cầu chi tiết được đặc tả trong delta `initial-slideshow-system` và sẽ được hợp nhất khi đóng thay đổi.

## Interfaces & Data

- **Định dạng ảnh hỗ trợ**: `JPG`, `JPEG`, `PNG`, `WebP`.
- **Siêu dữ liệu trả về**: danh sách thư mục/album, định danh ảnh, hướng ảnh (ngang/dọc), ngày chụp và trạng thái kết nối USB.
- **Mức độ phân giải đầu ra**: `1920px` (mặc định) hoặc `3840px` (tuỳ chọn theo cấu hình).

## Out of Scope

- Không chỉnh sửa, đổi tên, di chuyển hoặc xoá tệp ảnh gốc trên USB.
- Không xử lý video, ảnh GIF động hoặc tệp âm thanh.
- Không xác thực tài khoản và không phơi dịch vụ ra ngoài mạng LAN.

## Implementation Map

| Requirement | Code | Tests |
|---|---|---|
| REQ-MEDIA-SERVER-023 | server/src/prewarmer.ts, server/src/app.ts | tests/server/cache-resizer.test.ts |

## Open Questions

- **Chính sách dung lượng cache**: mức giới hạn bộ nhớ đệm đĩa mặc định phù hợp với thẻ SD phổ biến trên Raspberry Pi 2 sẽ được chốt trong bước thiết kế kỹ thuật.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo khung PRD domain Media Server (draft) |
| 2026-12-26 | instant-background-preload | Làm nóng bộ đệm ưu tiên đúng thứ tự khung sắp chiếu và cỡ ô của các thiết bị đang hoạt động (REQ-MEDIA-SERVER-023) |
