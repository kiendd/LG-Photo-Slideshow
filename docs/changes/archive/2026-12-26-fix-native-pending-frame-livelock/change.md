---
id: fix-native-pending-frame-livelock
title: Fix native pending frame livelock
status: archived
classification: bounded
created: 2026-12-26
archived: 2026-12-26
domains: [tv-slideshow]
---

# Fix native pending frame livelock

## Why

Trên ứng dụng TV gốc (và Simulator), khi khung tiếp theo tải chậm hơn thời lượng slide hoặc gặp lỗi tải/giải mã ảnh, nhãn *"Đang tải khung tiếp theo..."* bị treo mà không chuyển cảnh trong khi thanh tiến trình tự chạy lại từ đầu và liên tục gọi lại chuyển khung. Hành vi này phá vỡ trải nghiệm trình chiếu và chưa có yêu cầu nào quy định cụ thể việc giữ bộ đếm thời gian cũng như tự phục hồi khi tải khung chậm/lỗi.

## What Changes

Code now matches `REQ-TV-SLIDESHOW-050`; docs gain the requirement and scenario that proves it.

## Scope

### In scope

- Giữ nguyên bộ đếm thời gian ở cuối khung (không chạy lại từ 0 và không tự gọi chuyển khung lặp lại) trong khi đang chờ tải/giải mã khung hoặc ô ảnh kế tiếp.
- Ưu tiên giữ lại khung chờ hiển thị trong hàng đợi tải nền để không bị đẩy mất khi bộ đệm đầy, đồng thời tự thử lại hoặc bỏ qua khung lỗi kèm thông báo ngắn không chặn màn hình.

### Out of scope

- Thay đổi vòng đời nhạc nền khi thoát/ẩn ứng dụng, phím `Back` cấp hệ điều hành webOS, quyền ghi cấu hình trên jailer và nút khôi phục mặc định (đang chờ duyệt ở proposal riêng).

## Impact

- Code: `tv-native/CMakeLists.txt`, `tv-native/src/models.hpp`, `tv-native/src/models.cpp`, `tv-native/src/image_loader.hpp`, `tv-native/src/image_loader.cpp`, `tv-native/src/main.cpp`
- Tests: `tv-native/tests/core_tests.cpp`

## Design

### Context

### Decisions

### Risks & Trade-offs

### Migration

### Open Questions

## Outcome

### Shipped

Ứng dụng TV gốc (và Simulator) giữ yên bộ đếm ở cuối khung khi đang chờ tải khung hoặc ô ảnh tiếp theo thay vì lặp vô hạn trên cùng slide, giữ ưu tiên khung đang chờ trong bộ đệm tải nền và tự thử lại/bỏ qua khung lỗi kèm thông báo ngắn.

### Requirements merged

- `REQ-TV-SLIDESHOW-050` → `product.tv-slideshow`

### Deviations from plan

Không có.

### Commits

- `5b1cd28`
- `2e0a2d3`

### Follow-ups

- Proposal riêng về tắt nhạc khi thoát/ẩn app, bắt phím `Back` cấp webOS, quyền ghi cấu hình trên `jailer` và nút khôi phục mặc định (unassigned).
