---
change: fix-hide-root-placeholder-album
---

# Tasks

## 1. Fix

- [x] 1.1 Bỏ gán tên album giữ chỗ `Root` trên Media Server và ẩn nhãn `Root`/`root` khỏi lớp phủ thông tin trên cả ứng dụng TV gốc lẫn TV Web — verify: `npx vitest run tests/server/scanner.test.ts tests/tv/remote-overlay.test.ts && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-054
  - Files: modify `server/src/scanner.ts`, modify `tv-app/src/overlay.ts`, modify `tv-native/src/models.cpp`, modify `tests/server/scanner.test.ts`, modify `tests/tv/remote-overlay.test.ts`, modify `tv-native/tests/core_tests.cpp`
  - Steps: test đỏ → sửa tối thiểu → xanh → full suite xanh → commit 05259a7
