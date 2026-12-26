---
change: fix-hide-root-placeholder-album
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-054: Ẩn tên album giữ chỗ Root đối với ảnh không nằm trong thư mục con
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI không gán và không hiển thị tên album giữ chỗ kỹ thuật (*Root* / *root*) trên thanh thông tin ảnh đối với các ảnh đặt trực tiếp ở thư mục gốc USB hoặc trực tiếp trong `photo/`, trong khi vẫn hiển thị đầy đủ tên album thật của các ảnh nằm trong thư mục con khi tuỳ chọn *Hiện tên album* đang bật.

#### Scenario: Ảnh ở thư mục gốc không hiện chữ Root khi bật Hiện tên album
- **WHEN** người dùng bật tuỳ chọn *Hiện tên album* và ảnh đang chiếu nằm trực tiếp ở gốc USB hoặc trực tiếp trong `photo/` (hoặc nhận dữ liệu cũ có nhãn `Root`)
- **THEN** lớp phủ thông tin trên TV (cả bản gốc lẫn bản Web) bỏ qua nhãn giữ chỗ `Root` và chỉ hiển thị tên album thật khi ảnh nằm trong thư mục con

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
