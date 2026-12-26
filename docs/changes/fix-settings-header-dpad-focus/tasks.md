---
change: fix-settings-header-dpad-focus
---

# Tasks

## 1. Fix

- [x] 1.1 Cho phép di chuyển tiêu điểm bằng D-pad tới nút *Đóng* và *← Chế độ* trong màn hình Cài đặt TV gốc — verify: `ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-042
  - Files: modify `tv-native/src/settings_panel.hpp`, modify `tv-native/src/settings_panel.cpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/tests/core_tests.cpp`
  - Steps: test đỏ → sửa tối thiểu → xanh → full suite xanh → commit fa8b03b
