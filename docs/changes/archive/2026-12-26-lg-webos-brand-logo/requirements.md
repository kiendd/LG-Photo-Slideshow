---
change: lg-webos-brand-logo
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-057: Bộ nhận diện logo, biểu tượng trong suốt và màn hình chờ chuẩn phong cách LG webOS TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI đóng gói và hiển thị thống nhất biểu tượng ứng dụng dạng vector màu trắng trên nền trong suốt (hình khung ảnh ghép xếp lớp kết hợp nút phát) ở kích thước `80×80` và `130×130` trên nền màu đỏ rượu đặc trưng LG (`#A50034`), kèm màn hình chờ khởi động `1920×1080` mang logo tối giản trên cả gói ứng dụng TV gốc lẫn TV Web, đồng thời hiển thị đồng bộ favicon và biểu tượng ứng dụng trên trang cấu hình điện thoại `/config`.

#### Scenario: Hiển thị biểu tượng trên thanh Home Launcher của TV LG webOS
- **WHEN** người dùng cài đặt gói ứng dụng TV gốc hoặc TV Web lên TV LG webOS và xem biểu tượng trên thanh Home Launcher
- **THEN** thẻ ứng dụng hiển thị màu nền đỏ rượu `#A50034` với biểu tượng khung ảnh ghép + nút phát màu trắng trên nền trong suốt sắc nét ở cả cỡ `80×80` lẫn `130×130`, không lộ viền hộp vuông lệch màu

#### Scenario: Khởi chạy ứng dụng trên TV và mở trang cấu hình điện thoại
- **WHEN** người dùng mở ứng dụng trên TV LG hoặc mở trang cấu hình điện thoại `/config`
- **THEN** TV hiển thị màn hình chờ `1920×1080` có logo tối giản thay cho màn đen trống, và trang `/config` hiển thị đồng bộ biểu tượng ứng dụng cùng favicon trên tab trình duyệt

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
