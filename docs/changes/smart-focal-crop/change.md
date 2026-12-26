---
id: smart-focal-crop
title: Căn khung thông minh theo khuôn mặt và trọng tâm chủ thể (Smart Focal Crop)
status: draft
classification: architectural
created: 2026-12-26
domains: [tv-slideshow, media-server]
---

# Căn khung thông minh theo khuôn mặt và trọng tâm chủ thể (Smart Focal Crop)

## Why

Ở chế độ *Lấp đầy* (`fill`), ứng dụng hiện đang cắt cứng chính giữa (`50%, 50%`). Với ảnh dọc (`3:4`, `9:16`) hiển thị trên khung ngang `16:9` (hoặc ô ghép có tỷ lệ lệch nhiều với ảnh gốc), phần lớn chiều cao bị cắt bỏ nên khuôn mặt/người ở nửa dưới ảnh bị tụt sát mép hoặc cắt cụt trong khi phần trời trống chiếm quá nhiều diện tích. Bổ sung phân tích bố cục và khuôn mặt tự động giúp khung crop luôn cân đối, giữ khuôn mặt quanh đường 1/3 trên cùng khoảng thoáng đỉnh đầu hợp lý mà không phải cắt sửa thủ công từng ảnh.

## What Changes

- Trên ứng dụng TV gốc (`tv-native/`), tích hợp mô hình nhận diện khuôn mặt và thuật toán vùng nổi bật chạy native trên luồng giải mã nền (không phát sinh thư viện động mới, không đòi hỏi nâng cấp máy chủ) để tự động tính vùng trọng tâm cho mọi ô ảnh ở chế độ *Lấp đầy* — cả khung đơn lẫn khung ghép nhiều ảnh (`pair`, `trio`, `trio-cols`, `grid4`).
- Điều chỉnh logic phóng và lia Ken Burns bám quanh vùng trọng tâm đã tính và kẹp biên an toàn để không bao giờ lộ viền đen hay đẩy khuôn mặt ra ngoài khung nhìn.
- Trên Media Server (`server/`), bổ sung bước phân tích nền chỉ đọc và lưu đệm bền vững toạ độ trọng tâm ảnh (`focal: { x, y }`) để ứng dụng TV Web (`tv-app/`) cũng căn khung thông minh tương ứng thông qua `object-position`.

## Scope

### In scope

- Nhận diện khuôn mặt và fallback vùng nổi bật chạy native trên luồng nền trong ứng dụng TV gốc (`tv-native/`), áp dụng cho mọi ô ảnh ở chế độ *Lấp đầy* (khung đơn và khung ghép).
- Phân tích nền và lưu đệm bền vững toạ độ trọng tâm ảnh theo định danh + thời điểm sửa đổi trên Media Server (`server/`), trả kèm trong dữ liệu khung trình chiếu cho TV Web (`tv-app/`).
- Kẹp biên an toàn cho chuyển động Ken Burns quanh vùng trọng tâm, giữ kín `100%` diện tích ô hiển thị mà không hở viền đen hay cắt mặt người.

### Out of scope

- Không tự động chuyển riêng ảnh dọc nhiều người sang chế độ *Fit nền mờ* (giữ nguyên lựa chọn *Smart Focal Fill* tràn khung `100%`).
- Không cung cấp giao diện chỉnh tay vùng crop cho từng ảnh riêng lẻ.
- Không nhận diện danh tính khuôn mặt và không chỉnh sửa/ghi đè ảnh gốc trên ổ USB.

## Impact

- Ứng dụng TV gốc (`tv-native/`): nhúng mô hình nhận diện khuôn mặt nhẹ, bổ sung tính toán vùng trọng tâm trong luồng tải nền, căn toạ độ UV khi vẽ ảnh và kẹp biên Ken Burns.
- Media Server (`server/`) & lược đồ dùng chung (`shared/`): bổ sung trường trọng tâm ảnh tuỳ chọn, cache bền vững trên đĩa và tác vụ phân tích nền chỉ đọc.
- Ứng dụng TV Web (`tv-app/`): áp dụng `object-position` theo toạ độ trọng tâm từ máy chủ ở chế độ *Lấp đầy*.
- Bộ kiểm thử đơn vị và tích hợp cho nhận diện trọng tâm, UV crop, cache máy chủ và hiển thị.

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
