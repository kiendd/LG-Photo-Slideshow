---
id: fix-hide-root-placeholder-album
title: Fix hide root placeholder album
status: implemented
classification: bounded
created: 2026-12-26
domains: [tv-slideshow]
---

# Fix hide root placeholder album

## Why

Media Server từng gán cứng tên album `"Root"` cho các ảnh đặt trực tiếp ở gốc USB hoặc trực tiếp trong thư mục `photo/` không có thư mục con, khiến chữ `"Root"` vô nghĩa xuất hiện trên thanh thông tin của mọi ảnh trên TV. Chưa có yêu cầu nào quy định rõ việc ẩn tên album giữ chỗ này trên lớp phủ thông tin.

## What Changes

Code now matches `REQ-TV-SLIDESHOW-054`; docs gain the requirement and scenario that proves it.

## Scope

### In scope

- Bỏ gán tên album giữ chỗ `"Root"` trên Media Server và ẩn `"Root"` / `"root"` khỏi lớp phủ thông tin trên cả ứng dụng TV gốc lẫn TV Web (giữ nguyên tên album thật đối với ảnh trong thư mục con).

### Out of scope

- Thay đổi logic nhóm album trong `layout-planner.ts` (vẫn dùng khoá nội bộ khi gom nhóm).

## Impact

- Code: `server/src/scanner.ts`, `tv-app/src/overlay.ts`, `tv-native/src/models.cpp`
- Tests: `tests/server/scanner.test.ts`, `tests/tv/remote-overlay.test.ts`, `tv-native/tests/core_tests.cpp`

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
