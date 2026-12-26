---
id: random-effects-options
title: Tuỳ chọn ngẫu nhiên cho hiệu ứng chuyển cảnh, Ken Burns, thời lượng và đổi từng ô khung ghép
status: draft
classification: architectural
created: 2026-12-26
domains: [tv-slideshow, settings-sync]
---

# Tuỳ chọn ngẫu nhiên cho hiệu ứng chuyển cảnh, Ken Burns, thời lượng và đổi từng ô khung ghép

## Why

Hiện tại, kiểu chuyển cảnh đã có lựa chọn *Ngẫu nhiên* nhưng nằm ở cuối danh sách và trộn lẫn cả 14 hiệu ứng (từ mờ nhẹ tới xoay 3D mạnh), chuyển động Ken Burns chỉ là công tắc bật/tắt với một kiểu phóng lặp lại đơn điệu, thời lượng chuyển cảnh chỉ cho chọn số cố định, và người dùng đang bật chế độ hiệu năng *Siêu mượt* dễ nhầm rằng tính năng ngẫu nhiên không hoạt động vì các hiệu ứng bị khoá về dạng mờ nhẹ. Bổ sung tuỳ chọn ngẫu nhiên rõ ràng, đa hướng và êm dịu hơn giúp slideshow sinh động, tự nhiên hơn trên màn hình TV gia đình mà vẫn thao tác gọn gàng bằng Remote TV.

## What Changes

- Nâng cấp lựa chọn kiểu chuyển cảnh: đưa *Ngẫu nhiên (14 hiệu ứng)* lên vị trí nổi bật đầu danh sách, bổ sung nhóm *Ngẫu nhiên êm dịu* (chỉ quay vòng 5 hiệu ứng mượt: *Fade*, *Fade qua đen*, *Cross-Zoom*, *Mở rèm hai bên*, *Mờ chuyển tiếp*, không lặp liên tiếp cùng một hiệu ứng), và hiển thị ghi chú rõ ràng trên màn hình Cài đặt khi chế độ hiệu năng *Siêu mượt* đang khoá chuyển cảnh và Ken Burns.
- Mở rộng tuỳ chọn chuyển động Ken Burns từ công tắc bật/tắt thành 6 lựa chọn: *Tắt*, *Ngẫu nhiên* (6 kiểu phóng và lia đa hướng không lặp hướng liên tiếp), *Zoom vào*, *Zoom ra*, *Lia ngang* và *Lia dọc*, đảm bảo không hở viền đen khi hiển thị ở chế độ *Lấp đầy*.
- Bổ sung chế độ *Ngẫu nhiên* cho thời lượng chuyển cảnh (tự biến thiên trong khoảng `0,7`–`1,5` giây cho từng lần chuyển khung) bên cạnh các mức cố định `0,5`–`2,0` giây.
- Bổ sung tuỳ chọn *Kiểu đổi ảnh khung ghép* (*Đổi cả khung*, *Đổi từng ô*, *Ngẫu nhiên*): khi màn hình đang chia từ 2 ảnh trở lên (`pair`, `trio`, `trio-cols`, `grid4`), cho phép thay ảnh mới riêng vào 1 ô với hiệu ứng ngay trong ô đó trong khi các ô còn lại giữ nguyên; ở chế độ *Ngẫu nhiên*, xen kẽ ngẫu nhiên giữa đổi từng ô và đổi cả khung; trong bố cục hỗn hợp (*Smart Auto* / *Mix*), sau một chuỗi ngắn đổi từng ô vẫn tự chuyển sang bố cục mới để không kẹt mãi ở một lưới.
- Mở rộng lược đồ lưu trữ và đồng bộ hai chiều theo từng thiết bị giữa Media Server, TV gốc, TV Web và trang `/config` với khả năng tương thích ngược đầy đủ cho tệp cấu hình cũ.

## Scope

### In scope

- Nhóm chuyển cảnh *Ngẫu nhiên êm dịu*, đưa *Ngẫu nhiên* lên đầu danh sách và tránh lặp lại cùng một hiệu ứng ở hai khung liên tiếp.
- Chế độ chuyển động Ken Burns đa hướng (*Tắt*, *Ngẫu nhiên*, *Zoom vào*, *Zoom ra*, *Lia ngang*, *Lia dọc*) kèm bảo đảm tràn khung không viền đen trên cả TV gốc và TV Web.
- Chế độ thời lượng chuyển cảnh *Ngẫu nhiên* (`0,7`–`1,5` giây) song song với mức cố định (`0,5`–`2,0` giây).
- Tuỳ chọn *Kiểu đổi ảnh khung ghép* (*Đổi cả khung*, *Đổi từng ô*, *Ngẫu nhiên*) trên khung ghép từ 2 ảnh trở lên, kèm chống trùng ảnh giữa các ô đang hiện, tránh lặp cùng một ô ở hai lượt liên tiếp, giữ đúng lịch sử khi bấm `Back`, và tự chuyển bố cục mới sau vài lượt đổi ô khi dùng *Smart Auto* / *Mix*.
- Ghi chú/cảnh báo trực quan trên giao diện Cài đặt TV và `/config` khi chế độ hiệu năng *Siêu mượt* đang giới hạn hiệu ứng chuyển cảnh và Ken Burns.
- Lưu trữ theo từng thiết bị, đồng bộ hai chiều thời gian thực và tương thích ngược với tệp cấu hình cũ.

### Out of scope

- Không thêm chế độ ngẫu nhiên cho *Tỷ lệ hiển thị ảnh* (`fitMode`) hoặc *Khoảng cách viền ngăn cách* (`gapSize`) để tránh gây giật mắt khi xem.
- Không xây dựng màn hình tích chọn bật/tắt từng hiệu ứng riêng lẻ trong danh sách quay vòng (Custom Pool).
- Không bao gồm tính năng phân tích khuôn mặt/bố cục ảnh dọc để tự chọn vùng crop thông minh (Smart Focal Crop — sẽ đề xuất riêng).

## Impact

- Lược đồ cấu hình dùng chung (`shared/`) và lưu trữ/đồng bộ theo từng thiết bị trên Media Server (`server/`).
- Hiển thị, logic chọn hiệu ứng ngẫu nhiên không lặp, chuyển động Ken Burns đa hướng, thay ảnh riêng từng ô trong khung ghép (`>= 2` ô) và giao diện Cài đặt trên ứng dụng TV gốc (`tv-native/`) và TV Web (`tv-app/`).
- Giao diện cấu hình điện thoại `/config` (`mobile-ui/`).
- Bộ kiểm thử đơn vị và tích hợp cho schema, đồng bộ, bộ chọn hiệu ứng và hiển thị trên TV.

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
