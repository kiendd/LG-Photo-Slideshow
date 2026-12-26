---
id: product.settings-sync
title: Settings & Sync
type: domain
domain: settings-sync
parent: product
status: draft
updated: 2026-12-26
source_changes: [2026-12-26-tv-lifecycle-back-config-reset]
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

### REQ-SETTINGS-SYNC-015: Khôi phục cấu hình mặc định có xác nhận trên TV và trang /config
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp nút *Khôi phục mặc định* kèm bước xác nhận trên cả ứng dụng TV gốc, ứng dụng TV Web và trang cấu hình điện thoại `/config` để đưa toàn bộ tuỳ chọn trình chiếu, bố cục, hiệu ứng, nhạc nền, lớp phủ và bộ lọc thư mục về bộ mặc định gốc (*Slideshow gia đình*), lưu bền vững và đồng bộ hai chiều trong vòng `2` giây cho đúng thiết bị đang chọn, đồng thời giữ nguyên địa chỉ Media Server và mã định danh thiết bị.

#### Scenario: Xác nhận khôi phục mặc định trên TV hoặc /config
- **WHEN** người dùng bấm *Khôi phục mặc định* trên TV hoặc trang `/config` và xác nhận thực hiện
- **THEN** toàn bộ cấu hình của thiết bị đang chọn trở về mặc định gốc (*Slideshow gia đình*), áp dụng ngay lập tức và đồng bộ sang bên còn lại trong vòng `2` giây, nhưng địa chỉ máy chủ và mã thiết bị vẫn được giữ nguyên (không phải nhập lại IP)

#### Scenario: Hủy bỏ xác nhận hoặc khôi phục trên một thiết bị cụ thể
- **WHEN** người dùng bấm *Hủy* ở bước xác nhận khôi phục mặc định, hoặc xác nhận khôi phục chỉ cho một thiết bị trong khi có thiết bị thứ hai đang kết nối
- **THEN** khi hủy thì cấu hình hiện tại không thay đổi; khi xác nhận cho một thiết bị thì chỉ thiết bị đó trở về mặc định gốc còn thiết bị kia giữ nguyên cấu hình riêng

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
| REQ-SETTINGS-SYNC-015 | server/src/settings-store.ts, server/src/app.ts, tv-app/src/api.ts, tv-app/src/ui-controls.ts, tv-app/src/main.ts, mobile-ui/public/index.html, mobile-ui/public/styles.css, mobile-ui/src/main.ts, tv-native/src/settings_panel.hpp, tv-native/src/settings_panel.cpp, tv-native/src/text_renderer.hpp, tv-native/src/text_renderer.cpp, tv-native/src/main.cpp | tests/server/api-sync.test.ts, tests/tv/remote-overlay.test.ts, tv-native/tests/core_tests.cpp |

## Open Questions

- Không có.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo khung PRD domain Settings & Sync (draft) |
| 2026-12-26 | tv-lifecycle-back-config-reset | Thêm nút Khôi phục mặc định có xác nhận trên TV gốc, TV Web và /config cùng API đặt lại theo thiết bị (REQ-SETTINGS-SYNC-015) |
