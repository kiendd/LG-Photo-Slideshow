---
id: product.media-server
title: Media Server
type: domain
domain: media-server
parent: product
status: draft
updated: 2026-12-24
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

## Open Questions

- **Chính sách dung lượng cache**: mức giới hạn bộ nhớ đệm đĩa mặc định phù hợp với thẻ SD phổ biến trên Raspberry Pi 2 sẽ được chốt trong bước thiết kế kỹ thuật.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo khung PRD domain Media Server (draft) |
