---
id: instant-background-preload
title: Tải nền đón đầu đa tầng cho Media Server và ứng dụng TV giúp chuyển cảnh tức thì
status: draft
classification: architectural
created: 2026-12-26
domains: [media-server, tv-slideshow]
---

# Tải nền đón đầu đa tầng cho Media Server và ứng dụng TV giúp chuyển cảnh tức thì

## Why

Trong quá trình trình chiếu thực tế từ Raspberry Pi 2 (`1GB RAM`, `USB 2.0`), người dùng vẫn gặp tình trạng phải chờ nhãn *"Đang tải khung tiếp theo..."* dù thời lượng mỗi slide dài hơn thời gian tải. Nguyên nhân do 4 nút thắt:

1. Bộ làm nóng bộ đệm trên Media Server chỉ xử lý theo hồ sơ mặc định và thứ tự riêng, không đón đầu đúng danh sách khung sắp chiếu cùng kích thước ô thực tế của từng thiết bị TV đang kết nối.
2. Ứng dụng TV gốc chỉ tải trước đúng `1` khung toàn màn hình, chưa dự báo tải trước ô ảnh kế tiếp khi bật chế độ đổi từng ô, và chưa gắn mức ưu tiên thấp cho yêu cầu tải nền.
3. Trên TV gốc chưa có bộ đệm nhớ tạm cho các khung vừa xem (bấm lùi phải tải và giải mã lại) và các ô trong cùng khung ghép tải tuần tự.
4. Ứng dụng TV Web mới chuẩn bị trước `1` khung kế tiếp.

## What Changes

- Cải thiện bộ làm nóng bộ đệm trên Media Server để ưu tiên xử lý đúng danh sách khung sắp chiếu (ít nhất `10` khung kế tiếp) cùng đúng độ phân giải ô thực tế của từng thiết bị TV đang hoạt động, vẫn giữ giới hạn tài nguyên cho Raspberry Pi 2 và nhường ưu tiên cao cho yêu cầu bấm tay.
- Mở rộng tải nền trên ứng dụng TV gốc (và Simulator macOS) lên `2–3` khung kế tiếp ở mức ưu tiên thấp, dự báo tải trước ô ảnh kế tiếp cho chế độ đổi từng ô, và giữ bộ đệm nhớ tạm có giới hạn an toàn cho các khung sắp tới cùng `1–2` khung vừa xem.
- Mở rộng tải nền nhẹ trên ứng dụng TV Web lên `2–3` khung sắp tới để làm nóng bộ đệm trình duyệt và bộ đệm đĩa máy chủ mà vẫn giữ tối đa `2` tầng khung giải mã trong cây hiển thị.

## Scope

### In scope

- Chiến lược tải nền đón đầu đa tầng tự động hoàn toàn trên Media Server, ứng dụng TV gốc (kèm Simulator macOS) và ứng dụng TV Web dự phòng.
- Dự báo tải trước cho cả chế độ đổi cả khung lẫn đổi từng ô khung ghép.
- Bộ đệm nhớ tạm có giới hạn cứng an toàn cho TV LG webOS 5.0.

### Out of scope

- Không bổ sung thêm tuỳ chọn cấu hình mức độ tải trước trong giao diện người dùng (hệ thống tự động cân bằng ở mức an toàn).
- Không tải trước hàng loạt đoạn video chuyển động Live Photo vào bộ nhớ TV.
- Không tăng mức xử lý đồng thời resize ảnh trên Raspberry Pi 2 vượt quá giới hạn an toàn hiện hành (`1` tác vụ tại một thời điểm).

## Impact

- Code dự kiến chạm tới: `server/`, `tv-native/`, `tv-app/`.
- Kiểm thử dự kiến: `tests/server/`, `tests/tv/`, `tv-native/tests/core_tests.cpp`.
- Tài liệu: cập nhật đồng bộ yêu cầu trên hai miền `product.media-server` và `product.tv-slideshow`.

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
