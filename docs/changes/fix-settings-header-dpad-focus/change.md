---
id: fix-settings-header-dpad-focus
title: Fix settings header dpad focus
status: implemented
classification: bounded
created: 2026-12-26
domains: [tv-slideshow]
---

# Fix settings header dpad focus

## Why

Trong màn hình Cài đặt trên ứng dụng TV gốc (cả tầng Chọn chế độ lẫn tầng Tuỳ chỉnh chi tiết), người dùng không thể bấm phím mũi tên lên (`Up`) để di chuyển tiêu điểm lên nút *Đóng* hoặc nút *← Chế độ* ở phần đầu hộp thoại mà chỉ bấm được bằng con trỏ chuột / Magic Remote. Chưa có yêu cầu nào đặc tả rõ việc điều hướng D-pad tới các nút tiêu đề này.

## What Changes

Code now matches `REQ-TV-SLIDESHOW-042`; docs gain the requirement and scenario that proves it.

## Scope

### In scope

- Điều hướng phím mũi tên D-pad lên/xuống/trái/phải và nhấn `OK` tới nút *Đóng* (trong `ModeHub` và `DetailedTabs`) và nút *← Chế độ* (trong `DetailedTabs`) trên ứng dụng TV gốc, kèm viền nhận biết tiêu điểm rõ ràng.

### Out of scope

- Cập nhật tài liệu `README.md` cho macOS Simulator.

## Impact

- Code: `tv-native/src/settings_panel.hpp`, `tv-native/src/settings_panel.cpp`, `tv-native/src/text_renderer.cpp`
- Tests: `tv-native/tests/core_tests.cpp`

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
