---
id: product
title: LG Slideshow
type: product
domain: product
status: draft
owner: unassigned
updated: 2026-12-24
source_changes: []
implements: []
---

# LG Slideshow

## Summary

LG Slideshow biến TV LG UN7350PTD (webOS 5.0, chưa root) thành khung ảnh gia đình bằng cách đọc kho ảnh từ ổ USB gắn trên Raspberry Pi 2 qua mạng LAN. Hệ thống hỗ trợ ghép nhiều ảnh trong một khung hình, hiệu ứng chuyển cảnh mượt và cấu hình trực tiếp bằng remote TV lẫn trang web trên điện thoại.

## Problem & Goals

TV LG gia dụng chưa root chặn ứng dụng bên thứ ba đọc trực tiếp cổng USB vật lý. Ứng dụng phát ảnh mặc định của TV thiếu chế độ ghép ảnh thông minh và tùy biến trình chiếu linh hoạt.

- **Mục tiêu không can thiệp TV**: vận hành hoàn toàn không cần root, cài đặt qua Developer Mode hoặc chạy trên trình duyệt tích hợp của TV.
- **Mục tiêu bảo vệ ảnh gốc**: truy cập USB ở chế độ chỉ đọc 100%, không sửa hoặc xoá tệp ảnh.
- **Mục tiêu vận hành bền vững**: chạy ổn định trên Raspberry Pi 2 (ARMv7, 1GB RAM) và LG UN7350PTD (webOS 5.0 / Chromium 68, màn hình 4K UHD LCD).

## Users & Use Cases

- **Người dùng gia đình**: mở ứng dụng trên TV để xem ngay ảnh du lịch, kỷ niệm lưu trên USB; điều khiển chuyển khung, tạm dừng và lớp phủ thông tin bằng remote TV.
- **Người cấu hình**: quét mã QR trên màn hình TV bằng điện thoại để chọn nhiều thư mục ảnh, đổi bố cục ghép ảnh, hiệu ứng chuyển cảnh và thời gian hiển thị nhanh hơn.

## Requirements

## Behavior Details

Hệ thống gồm ba miền chức năng phối hợp qua mạng LAN:

- **Media Server** (`product.media-server`): chạy trên Raspberry Pi 2 nơi gắn USB; quét ảnh chỉ đọc, xoay đúng chiều theo EXIF, phát hiện cắm/rút USB, giảm kích thước và lưu bộ nhớ đệm ảnh có giới hạn dung lượng.
- **TV Slideshow** (`product.tv-slideshow`): chạy trên LG UN7350PTD; kết nối server, tự phát slideshow, ghép ảnh thông minh, trình diễn hiệu ứng chuyển cảnh, giữ màn hình sáng và tự phục hồi khi gián đoạn kết nối.
- **Settings & Sync** (`product.settings-sync`): lưu bền vững cấu hình và đồng bộ hai chiều tức thì giữa giao diện remote TV và trang cấu hình trên điện thoại.

## Interfaces & Data

- **Kênh giao tiếp**: HTTP nội bộ trong mạng LAN giữa ứng dụng TV, trang web cấu hình trên điện thoại và Companion Server trên Raspberry Pi 2.
- **Dữ liệu nguồn**: tệp ảnh tĩnh `JPG`, `JPEG`, `PNG`, `WebP` trên ổ USB gắn ngoài.

## Out of Scope

- Không root TV, không phụ thuộc Homebrew Channel và không đọc trực tiếp cổng USB vật lý trên TV.
- Không hỗ trợ video, ảnh GIF động hoặc nhạc nền.
- Không có tài khoản, đăng nhập, phân quyền hoặc đồng bộ đám mây (Google Photos, iCloud).
- Không sửa, xoá hoặc ghi đè bất kỳ tệp nào trên ổ USB.
- Không phát hành công khai lên LG Content Store.

## Implementation Map

| Requirement | Code | Tests |
|---|---|---|

## Open Questions

- **Hành vi screensaver thực tế**: cần kiểm chứng cơ chế giữ màn hình sáng trên firmware `04.64` của LG UN7350PTD trong phiên chiếu dài.
- **Thời hạn Developer Mode**: cần ghi nhận quy trình gia hạn phiên trên TV khi triển khai gói ứng dụng `.ipk`.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo tài liệu tổng quan sản phẩm (draft) |
