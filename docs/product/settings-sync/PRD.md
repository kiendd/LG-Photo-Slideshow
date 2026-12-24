---
id: product.settings-sync
title: Settings & Sync
type: domain
domain: settings-sync
parent: product
status: draft
updated: 2026-12-24
---

# Settings & Sync

## Summary

Settings & Sync quản lý toàn bộ cấu hình trình chiếu, lưu trữ bền vững và đồng bộ hai chiều tức thì giữa ứng dụng trên TV LG và trang web cấu hình trên điện thoại. Người dùng có thể chỉnh trực tiếp bằng remote TV hoặc quét mã QR để thao tác nhanh hơn trên điện thoại.

## Problem & Goals

Nhập và chọn nhiều thư mục ảnh bằng phím mũi tên trên remote TV tốn thời gian và bất tiện. Hệ thống cần giữ khả năng thao tác đầy đủ trên TV đồng thời cung cấp trải nghiệm cấu hình nhanh trên điện thoại qua mạng LAN.

- **Lưu trữ bền vững**: giữ nguyên mọi thiết lập sau khi tắt/mở lại TV hoặc khởi động lại server.
- **Đồng bộ hai chiều**: thay đổi từ điện thoại hoặc remote TV được phản ánh ngay ở phía còn lại mà không cần tải lại ứng dụng.
- **Thiết lập tối giản**: không yêu cầu tạo tài khoản hay đăng nhập trong mạng LAN gia đình.

## Users & Use Cases

- **Người ngồi xem TV**: mở bảng cài đặt bằng remote để đổi nhanh hiệu ứng, thời gian chuyển khung hoặc bố cục ghép ảnh.
- **Người muốn chọn nhiều album**: quét mã QR hiển thị trên TV bằng điện thoại để duyệt danh sách thư mục, bật/tắt quét thư mục con và chỉnh toàn bộ tuỳ chọn trình chiếu.

## Requirements

## Behavior Details

Các yêu cầu chi tiết được đặc tả trong delta `initial-slideshow-system` và sẽ được hợp nhất khi đóng thay đổi.

## Interfaces & Data

- **Nhóm cấu hình**: nguồn & album, trình chiếu, bố cục & viền khung, hiệu ứng chuyển cảnh, lớp phủ thông tin và độ phân giải ảnh tối đa.
- **Truy cập từ điện thoại**: qua mã QR do TV hiển thị, trỏ tới trang cấu hình do Media Server phục vụ trong mạng LAN.

## Out of Scope

- Không có tài khoản, đăng nhập hoặc phân quyền người dùng.
- Không đồng bộ cấu hình qua Internet hoặc dịch vụ đám mây.

## Implementation Map

| Requirement | Code | Tests |
|---|---|---|

## Open Questions

- Không có.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo khung PRD domain Settings & Sync (draft) |
