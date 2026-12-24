---
id: compact-split-overlay
title: Tách riêng đồng hồ và dòng thông tin ảnh sát hai góc dưới màn hình TV
status: implemented
classification: bounded
created: 2026-12-24
domains: [tv-slideshow]
---

# Tách riêng đồng hồ và dòng thông tin ảnh sát hai góc dưới màn hình TV

## Why

Hiện tại đồng hồ hiện tại và dòng thông tin ảnh (ngày giờ chụp, địa điểm, album, đếm ngược) được đặt chung trong một khung nền đen duy nhất. Điều này khiến viền nền đen phía sau đồng hồ bị kéo dài theo chiều rộng của dòng thông tin dài bên dưới, đồng thời vị trí hiển thị hiện còn cách mép màn hình khá xa, làm che mất phần nội dung ảnh khi xem trên TV.

## What Changes

Bổ sung 1 yêu cầu mới trên domain `product.tv-slideshow`:

- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-023` về tách riêng đồng hồ hiện tại và dòng thông tin ảnh thành hai khối độc lập, nền tối bán trong suốt mỏng gọn vừa khít nội dung từng khối và căn sát mép hai góc dưới đối diện màn hình.

## Scope

### In scope

- Tách riêng khối đồng hồ hiện tại và khối dòng thông tin ảnh (ngày giờ chụp, địa điểm, album, đếm ngược) thành hai khối độc lập đặt ở hai góc dưới đối diện màn hình (trái và phải).
- Mỗi khối dùng nền đen bán trong suốt mỏng gọn vừa khít đúng nội dung chữ của riêng nó, căn sát mép màn hình (~14px) để giảm tối đa diện tích che ảnh.
- Giữ cơ chế dịch chuyển chống lưu ảnh theo chu kỳ (tự hoán đổi vị trí trái↔phải và dịch nhẹ pixel sát mép) và giữ nguyên nút ẩn/hiện lớp phủ cùng tuỳ chọn bật/tắt từng mục độc lập.

### Out of scope

- Không thay đổi API, cấu hình đồng bộ hay Media Server.
- Không thêm nhãn chữ đè lên từng ô ảnh con trong khung ghép.

## Impact

- **Domain bị ảnh hưởng**: `product.tv-slideshow`.
- **Liên kết yêu cầu hiện có**: mở rộng trải nghiệm trình bày cho `REQ-TV-SLIDESHOW-008`, `REQ-TV-SLIDESHOW-013` và `REQ-TV-SLIDESHOW-022`. Không phá vỡ tương thích ngược.

## Design

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
