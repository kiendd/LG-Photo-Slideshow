---
id: lg-webos-brand-logo
title: Thiết kế bộ nhận diện logo, biểu tượng và màn hình chờ chuẩn phong cách LG webOS TV
status: implemented
classification: bounded
created: 2026-12-26
domains: [tv-slideshow]
---

# Thiết kế bộ nhận diện logo, biểu tượng và màn hình chờ chuẩn phong cách LG webOS TV

## Why

Biểu tượng ứng dụng hiện tại được sinh bằng nét vẽ pixel đơn giản (khung núi xanh/vàng thô) và chưa có màn hình chờ khởi động (`splash`) cũng như favicon/logo đồng bộ trên trang cấu hình điện thoại. Khi đặt cạnh các ứng dụng gốc trên thanh Home Ribbon của TV LG webOS 5.0, biểu tượng thiếu sự tinh gọn và lệch phong cách.

## What Changes

- Thiết kế biểu tượng vector màu trắng tinh gọn trên nền trong suốt (hình khung ảnh ghép xếp lớp kết hợp nút Play) đặt trên màu thẻ đỏ rượu đặc trưng của LG (`#A50034`) ở cả hai kích thước `80×80` và `130×130` cho cả gói ứng dụng TV gốc lẫn TV Web.
- Bổ sung màn hình chờ khởi động `1920×1080` mang logo tối giản trên nền tối chuyển sắc nhẹ cho trải nghiệm mở ứng dụng mượt mà thay cho màn đen trống.
- Bổ sung favicon và biểu tượng đồng bộ trên trang cấu hình điện thoại `/config`.

## Scope

### In scope

- Bộ biểu tượng `80×80` và `130×130` nền trong suốt nét trắng chuẩn LG webOS Home Ribbon cùng màu thẻ `iconColor: "#A50034"`.
- Màn hình chờ khởi động `1920×1080` (`splashBackground`) đóng gói trong cả Native IPK lẫn Web IPK.
- Favicon và biểu tượng nhỏ đồng bộ trên trang `/config`.
- Kiểm thử tự động xác nhận kích thước, kênh trong suốt PNG và khai báo `appinfo.json` trong cả 2 gói `.ipk`.

### Out of scope

- Không thay đổi API, luồng đồng bộ hay logic trình chiếu ảnh/nhạc.
- Không thiết kế lại giao diện Cài đặt hay lớp phủ bên trong slideshow.

## Impact

- Code/Assets: `assets/brand/`, `scripts/package-ipk.mjs`, `scripts/package-native-ipk.mjs`, `tv-native/webos/appinfo.json`, `tv-app/webos/appinfo.json`, `mobile-ui/public/`.
- Tests: `tests/packaging/ipk-chrome68.test.ts`, `tests/packaging/native-ipk.test.ts`.
- Tài liệu: bổ sung `REQ-TV-SLIDESHOW-057` vào miền `product.tv-slideshow`.

## Design

### Context

### Decisions

### Risks & Trade-offs

### Migration

### Open Questions

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
