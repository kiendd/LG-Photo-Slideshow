---
change: fix-native-pending-frame-livelock
---

# Tasks

## 1. Fix

- [x] 1.1 Ngăn vòng lặp bộ đếm thời gian khi chờ tải khung tiếp theo, giữ ưu tiên khung đang chờ trong bộ đệm tải nền và tự phục hồi khi tải/giải mã lỗi trên ứng dụng TV gốc — verify: `ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-050
  - Files: modify `tv-native/CMakeLists.txt`, modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/src/image_loader.hpp`, modify `tv-native/src/image_loader.cpp`, modify `tv-native/src/main.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: test đỏ → sửa tối thiểu → xanh → full suite xanh → commit 5b1cd28
