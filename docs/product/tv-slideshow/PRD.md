---
id: product.tv-slideshow
title: TV Slideshow
type: domain
domain: tv-slideshow
parent: product
status: draft
updated: 2026-12-24
---

# TV Slideshow

## Summary

TV Slideshow là ứng dụng trình chiếu ảnh chạy trên TV LG UN7350PTD (webOS 5.0 / Chromium 68, màn hình 4K UHD LCD). Ứng dụng tự phát slideshow khi mở, hỗ trợ ghép nhiều ảnh thông minh, chuyển cảnh mượt, điều khiển bằng remote TV và tự phục hồi khi gián đoạn mạng hoặc nguồn USB.

## Problem & Goals

Ứng dụng phát ảnh mặc định trên webOS thiếu cơ chế ghép nhiều ảnh dọc cho khung màn hình 16:9 và có ít lựa chọn hiệu ứng hoặc điều khiển linh hoạt. Ứng dụng cần chạy ổn định trên engine Chromium 68 của TV mà không đòi hỏi quyền root.

- **Khởi động nhanh**: tự động phát slideshow theo cấu hình gần nhất ngay khi mở ứng dụng.
- **Bố cục hợp khung 16:9**: tự ghép 2–3 ảnh dọc cạnh nhau hoặc chọn bố cục thủ công để giảm viền đen.
- **Chịu lỗi êm ái**: không văng ứng dụng khi mất mạng LAN hoặc rút USB tạm thời.

## Users & Use Cases

- **Người xem trong gia đình**: mở ứng dụng từ TV để xem ảnh ngay; dùng phím điều hướng D-pad hoặc Magic Remote để lùi/tới khung, tạm dừng, mở cài đặt và ẩn/hiện thông tin ảnh.
- **Người dùng dự phòng**: mở trực tiếp URL của Media Server bằng trình duyệt web tích hợp trên TV khi không dùng gói `.ipk`.

## Requirements

## Behavior Details

Các yêu cầu chi tiết được đặc tả trong delta `initial-slideshow-system` và sẽ được hợp nhất khi đóng thay đổi.

## Interfaces & Data

- **Thiết bị mục tiêu**: LG UN7350PTD, firmware `04.64`, webOS 5.0, Chromium 68, độ phân giải 4K UHD (`3840×2160`).
- **Hình thức phân phối**: gói `.ipk` cài qua Developer Mode và giao diện web tương thích trình duyệt tích hợp trên TV.
- **Đầu vào điều khiển**: D-pad (Trái/Phải/Lên/Xuống/OK/Back), phím Play/Pause, Info và con trỏ Magic Remote.

## Out of Scope

- Không hỗ trợ phát video, ảnh GIF động hoặc nhạc nền.
- Không đọc trực tiếp cổng USB gắn trên TV.
- Không phát hành công khai lên LG Content Store.

## Implementation Map

| Requirement | Code | Tests |
|---|---|---|

## Open Questions

- **Hiệu quả chống screensaver**: cần kiểm thử thực tế trên LG UN7350PTD firmware `04.64` trong phiên trình chiếu kéo dài.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo khung PRD domain TV Slideshow (draft) |
