---
id: tv-lifecycle-back-config-reset
title: Hoàn thiện vòng đời thoát app tắt nhạc, phím Back webOS, lưu bền vững cấu hình và nút Khôi phục mặc định
status: draft
classification: architectural
created: 2026-12-26
domains: [tv-slideshow, settings-sync]
---

# Hoàn thiện vòng đời thoát app tắt nhạc, phím Back webOS, lưu bền vững cấu hình và nút Khôi phục mặc định

## Why

Khi sử dụng thực tế trên TV LG webOS 5.0 (và Simulator macOS), 4 vấn đề liên quan trực tiếp tới vòng đời ứng dụng và quản lý cấu hình xảy ra đồng thời:

1. Khi thoát ứng dụng hoặc bấm nút `Home` / chuyển sang ứng dụng khác, nhạc nền MP3 vẫn tiếp tục phát hoặc kéo dài do luồng âm thanh chưa được ngắt ngay khi ẩn/đóng.
2. Khi bấm phím `Back` trên Magic Remote ở màn hình Cài đặt, hệ điều hành chặn phím trước và thoát thẳng ứng dụng thay vì đóng tầng Cài đặt hiện tại.
3. Cấu hình và mã định danh thiết bị trên ứng dụng TV gốc có nguy cơ mất sạch sau mỗi lần mở lại trong môi trường sandbox của TV, đồng thời cấu hình nhạc nền đã lưu chưa được áp dụng ngay khi khởi động.
4. Người dùng chưa có nút *Khôi phục mặc định* để đưa toàn bộ tuỳ chọn trình chiếu về trạng thái gốc nhanh chóng mà không phải nhập lại địa chỉ máy chủ.

## What Changes

- Bổ sung vòng đời tạm dừng trình chiếu và ngắt tiếng tức thì khi ứng dụng bị đưa xuống nền/ẩn (tự phát lại khi quay về), cũng như tắt nhạc nền tức thì (`<= 100ms`) và kết thúc tiến trình sạch sẽ khi chọn thoát hoặc đóng cửa sổ.
- Bổ sung tiếp nhận trực tiếp phím `Back` của Remote LG để lùi đúng 2 tầng trong màn hình Cài đặt (*Tuỳ chỉnh chi tiết* → *Chọn chế độ* → đóng về trình chiếu) và đóng các hộp thoại/màn cài đặt máy chủ thay vì thoát ứng dụng.
- Bổ sung cơ chế chọn vị trí lưu trữ cục bộ có quyền ghi bền vững trên TV để nhớ địa chỉ máy chủ, mã thiết bị và mọi cấu hình qua các lần mở lại, đồng thời áp dụng đầy đủ cấu hình đã lưu (gồm nhạc nền) ngay khi khởi động.
- Bổ sung nút *Khôi phục mặc định* kèm xác nhận 1 bước trên TV gốc, TV Web và trang `/config` để đưa toàn bộ tuỳ chọn về cấu hình gốc (*Slideshow gia đình*) và đồng bộ cho đúng thiết bị đang chọn, giữ nguyên địa chỉ Media Server và mã thiết bị.

## Scope

### In scope

- Ứng dụng TV gốc (và Simulator macOS), ứng dụng TV Web dự phòng, trang cấu hình điện thoại `/config` và Media Server.
- Tắt nhạc nền khi ẩn/chuyển ứng dụng (`Home`) và khi thoát hoàn toàn.
- Xử lý phím `Back` cấp hệ điều hành cho ứng dụng TV gốc và nhất quán phím `Back` trên mọi màn hình/hộp thoại phụ.
- Lưu trữ cục bộ bền vững và nạp áp dụng đầy đủ cấu hình lúc khởi động.
- Nút *Khôi phục mặc định* kèm xác nhận 1 bước (giữ nguyên địa chỉ máy chủ và mã thiết bị).

### Out of scope

- Không tự động kết thúc hẳn tiến trình khi người dùng chỉ bấm nút `Home` hoặc chuyển tạm sang ứng dụng khác (chỉ tạm dừng & ngắt âm thanh, quay lại sẽ phát tiếp).
- Không xoá địa chỉ Media Server hay mã định danh thiết bị khi bấm *Khôi phục mặc định*.
- Không thay đổi thuật toán ghép ảnh, cắt khung khuôn mặt hay định dạng âm thanh/video đang hỗ trợ.

## Impact

- Code dự kiến chạm tới: `tv-native/`, `tv-app/`, `mobile-ui/`, `server/`, `shared/`.
- Kiểm thử dự kiến: `tv-native/tests/core_tests.cpp`, `tests/server/`, `tests/tv/`, `tests/shared/`.
- Tài liệu: cập nhật đồng bộ yêu cầu ở hai miền `product.tv-slideshow` và `product.settings-sync`.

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
