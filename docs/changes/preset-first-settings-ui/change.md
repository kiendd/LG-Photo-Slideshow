---
id: preset-first-settings-ui
title: Giao diện Cài đặt ưu tiên Chế độ (Mode-First) trên TV và điện thoại
status: in-progress
classification: architectural
created: 2026-12-26
domains: [tv-slideshow]
---

# Giao diện Cài đặt ưu tiên Chế độ (Mode-First) trên TV và điện thoại

## Why

Sau khi bổ sung 3 chế độ trình chiếu có sẵn (`REQ-TV-SLIDESHOW-037`), người dùng mở bảng Cài đặt trên TV hoặc trang `/config` vẫn phải đối diện ngay với hàng chục mục thông số chi tiết. Việc làm nổi bật 3 chế độ có sẵn cùng nút *Tuỳ chỉnh chi tiết…* ngay màn hình đầu tiên giúp chuyển nhanh giữa xem gia đình, khung tranh treo tường và tiệc/trưng bày chỉ bằng một lần bấm, đồng thời chỉ mở sâu vào phần cấu hình chi tiết khi thực sự cần chỉnh lẻ.

## What Changes

Bổ sung 2 yêu cầu mới trên miền sản phẩm `product.tv-slideshow`:

- `REQ-TV-SLIDESHOW-038`: Màn hình Cài đặt ưu tiên Chế độ trên TV (TV gốc & TV Web) với 4 thẻ lớn (3 chế độ có sẵn + *Tuỳ chỉnh chi tiết…*), hàng truy cập nhanh *Thư mục ảnh* và *Nhạc nền* ngay phía dưới, và điều hướng vào sâu / quay lại rõ ràng bằng `Back`.
- `REQ-TV-SLIDESHOW-039`: Giao diện Mode-First thu gọn trên trang điện thoại `/config`, luôn giữ hiển thị *Thư mục nguồn (USB)* và *Nhạc nền (MP3)*, tự thu gọn các mục thông số chi tiết khi đang dùng chế độ có sẵn và mở rộng khi người dùng chọn *Tuỳ chỉnh chi tiết…* hoặc khi cấu hình đang ở trạng thái *Tuỳ chỉnh*.

## Scope

### In scope

- **Màn hình Cài đặt Mode-First trên TV (Native & Web)**: khi mở Cài đặt từ nút nổi hoặc thanh điều khiển nhanh, hiển thị trước 4 thẻ lớn dễ chọn bằng D-pad lẫn con trỏ Magic Remote:
  - **Slideshow gia đình** (kèm tóm tắt ngắn và dấu *Đang dùng*).
  - **Khung tranh kỹ thuật số** (kèm tóm tắt ngắn và dấu *Đang dùng*).
  - **Tiệc / Trưng bày** (kèm tóm tắt ngắn và dấu *Đang dùng*).
  - **Tuỳ chỉnh chi tiết…** (hiển thị dấu *Đang tuỳ chỉnh* khi thông số hiện tại không khớp chế độ nào).
- **Hàng lối tắt ngay dưới 4 thẻ chế độ trên TV**: truy cập nhanh hai mục không bị chế độ có sẵn ghi đè là **Thư mục ảnh** (mở thẳng danh sách chọn thư mục) và **Nhạc nền** (bật/tắt nhanh hoặc chỉnh âm lượng/chuyển bài).
- **Điều hướng vào sâu & quay lại (`Back`)**: chọn *Tuỳ chỉnh chi tiết…* để mở toàn bộ bảng 4 thẻ (TV gốc) hoặc lưới cấu hình đầy đủ (TV Web); bấm `Back` quay về màn hình Mode-First; bấm `Back` lần nữa tại Mode-First đóng Cài đặt và tiếp tục chiếu.
- **Giao diện Mode-First thu gọn trên `/config` (điện thoại)**: hiển thị nổi bật 4 thẻ lớn ở đầu trang; luôn giữ mở *Thư mục nguồn (USB)* và *Nhạc nền (MP3)*; tự thu gọn các mục chi tiết (*Trình chiếu*, *Khung hình & Ghép ảnh*, *Hiệu ứng chuyển cảnh*, *Lớp phủ thông tin*) khi đang dùng 1 trong 3 chế độ có sẵn, và tự mở rộng khi bấm *Tuỳ chỉnh chi tiết…* hoặc khi nhận cấu hình *Tuỳ chỉnh* từ TV.

### Out of scope

- Không thay đổi bộ thông số của 3 chế độ có sẵn (đã được quy định tại `smart-layout-fill-and-live-settings` / `REQ-TV-SLIDESHOW-037`).
- Không bổ sung trường cấu hình mới, không thêm slot chế độ do người dùng tự tạo và không thay đổi API hoặc lược đồ lưu trữ trên Media Server.
- Không thay đổi cơ chế trình chiếu ảnh, lập bố cục *Smart Auto*, chuyển mã Live Photo hoặc giải mã nhạc `.MP3`.

## Impact

- **TV Slideshow (`product.tv-slideshow`)**: cập nhật luồng điều hướng và bố cục giao diện Cài đặt trên ứng dụng TV gốc, ứng dụng TV Web và trang cấu hình di động `/config`.

## Design

### Context

Sau khi `smart-layout-fill-and-live-settings` bổ sung 3 chế độ trình chiếu có sẵn (`REQ-TV-SLIDESHOW-037`) trên TV Native (`tv-native/`), Web TV (`tv-app/`) và `/config` (`mobile-ui/`), người dùng vẫn phải đối diện ngay với danh sách dài ~20 tuỳ chọn mỗi khi mở Cài đặt. Đề xuất này tổ chức lại giao diện Cài đặt theo hướng **Mode-First 2 tầng** mà không thêm API mới, không đổi lược đồ `settings.json`, không thêm phụ thuộc `.so` trên ARMv7 webOS 5.0 và giữ tương thích Chromium 68 cho `tv-app/`.

### Decisions

1. **Trạng thái 2 tầng ngay trong `SettingsPanelState` trên TV Native (`SettingsView::ModeHub` vs `SettingsView::DetailedTabs`)**
   - **Chọn**: Giữ cả hai tầng ngay bên trong `SettingsPanelState` (thuần C++17, thuộc `slideshow_core`) để toàn bộ điều hướng lưới `2×2` 4 thẻ chế độ, thanh 3 lối tắt (*Thư mục ảnh*, *Nhạc nền Bật/Tắt*, *Âm lượng nhạc*), đi sâu vào `DetailedTabs` và `Back` theo tầng (`transitionGrid → DetailedTabs → ModeHub → đóng`) đều kiểm thử được 100% bằng `ctest` trên host.
   - **Từ chối**: Tách thêm `AppMode::ModeHub` mới trong `main.cpp` vì sẽ nhân đôi logic hit-test và focus bên ngoài `slideshow_core`.

2. **Thanh lối tắt dùng chung ngay dưới 4 thẻ chế độ trên TV**
   - **Chọn**: Đặt 3 điều khiển ngang gọn gàng ngay phía dưới lưới 4 thẻ (*Thư mục ảnh* → nhảy thẳng vào Tab 3 tại mục thư mục; *Nhạc nền* → bật/tắt nhanh; *Âm lượng* → tăng/giảm `◀ X% ▶` trực tiếp) để các mục không bị preset ghi đè luôn nằm trong 1 cú bấm.
   - **Từ chối**: Giấu cả thư mục và nhạc vào sâu trong *Tuỳ chỉnh chi tiết…* vì làm tăng thao tác không cần thiết khi chỉ muốn đổi album hoặc bật/tắt nhạc.

3. **Giao diện 2 tầng `hub` / `details` trong `TvControlsUi` và `handleBack()` trên Web TV (`tv-app`)**
   - **Chọn**: Mở Cài đặt ở view `hub` (lưới `2×2` dùng `grid-gap` tương thích Chromium 68 + hàng lối tắt Thư mục/Nhạc), chuyển sang `details` khi bấm *Tuỳ chỉnh chi tiết…* hoặc *Thư mục ảnh*, và mở rộng `TvControlsUi.handleBack()` để `main.ts` lùi `details → hub` trước khi đóng hẳn Cài đặt.
   - **Từ chối**: Xếp 20 dòng chi tiết ngay bên dưới 4 thẻ trong cùng một modal cuộn dài vì không đáp ứng mục tiêu tối giản Mode-First.

4. **Nhóm thông số chi tiết tự thu gọn trên `/config` (`mobile-ui`)**
   - **Chọn**: Đưa 4 thẻ lớn (3 chế độ + *Tuỳ chỉnh chi tiết…*) lên đầu trang, đặt *Thư mục nguồn (USB)* và *Nhạc nền (MP3)* ngay dưới (luôn mở), và bọc 4 nhóm chi tiết (*Trình chiếu*, *Khung hình & Ghép ảnh*, *Hiệu ứng chuyển cảnh*, *Lớp phủ thông tin*) trong `#detailed-settings-group` tự thu gọn khi đang kích hoạt 1 trong 3 chế độ có sẵn, tự mở rộng khi bấm *Tuỳ chỉnh chi tiết…* hoặc khi nhận cấu hình *Tuỳ chỉnh*.
   - **Từ chối**: Tách nhiều trang URL con trên `/config` vì tạo thêm độ trễ điều hướng không cần thiết trên điện thoại.

5. **Bảng ánh xạ tệp (File Map)**

| File | Responsibility |
|---|---|
| `tv-native/src/settings_panel.hpp` | Khai báo `SettingsView`, `ModeHubCard`, phương thức điều hướng `ModeHub` (`view()`, `hubFocusIndex()`, `activateHubItem()`, `backToModeHub()`) |
| `tv-native/src/settings_panel.cpp` | Cài đặt 4 thẻ + 3 lối tắt, điều hướng D-pad 2D, đi sâu `DetailedTabs`/Tab 3 và `Back` theo tầng |
| `tv-native/tests/core_tests.cpp` | Kiểm thử host cho trạng thái mở `ModeHub`, 4 thẻ, 3 lối tắt, drill-down và `Back` theo tầng |
| `tv-native/src/text_renderer.hpp` | Mở rộng `SettingsHitTargets` với `hubCards`, `hubShortcuts`, `backToHubBtn` |
| `tv-native/src/text_renderer.cpp` | Vẽ lưới `2×2` 4 thẻ chế độ nổi bật kèm badge đang dùng, thanh lối tắt và nút `← Chế độ` trong `DetailedTabs` |
| `tv-native/src/main.cpp` | Nối sự kiện bấm con trỏ Magic Remote cho `hubCards`, `hubShortcuts` và `backToHubBtn` |
| `tv-app/src/ui-controls.ts` | Thêm view `hub`/`details` trong `TvControlsUi`, 4 thẻ chế độ, thanh lối tắt Thư mục/Nhạc và `handleBack()` |
| `tv-app/src/main.ts` | Điều tuyến phím `Back`/`close` qua `controlsUi.handleBack()` trước khi đóng Cài đặt |
| `tv-app/public/styles.css` | Style tương thích Chromium 68 cho `.mode-hub-grid`, `.mode-hub-card`, `.mode-hub-shortcuts` |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `TvControlsUi` Mode-First, kích hoạt preset, drill-down và `Back` theo tầng |
| `mobile-ui/public/index.html` | Thẻ 4 chế độ lớn ở đầu trang, giữ mở Thư mục & Nhạc nền, bọc nhóm chi tiết vào `#detailed-settings-group` |
| `mobile-ui/public/styles.css` | Style cho lưới 4 thẻ chế độ và khối `#detailed-settings-group` |
| `mobile-ui/src/main.ts` | Logic thu gọn/mở rộng theo chế độ đang chọn, nút *Tuỳ chỉnh chi tiết…* và sự kiện SSE |
| `tests/server/api-sync.test.ts` | Kiểm tra `/config` trả về đủ 4 thẻ chế độ (`data-display-preset="custom"`) và `#detailed-settings-group` |

### Risks & Trade-offs

- **Tương thích kiểm thử cũ của `SettingsPanelState`**: vì `open()` giờ vào `ModeHub`, các kiểm thử sẵn có thao tác trên `DetailedTabs` cần bước vào `DetailedTabs` (hoặc kích hoạt thẻ thứ 4) sau `open()`.
- **Tránh tự đóng bất ngờ khi đang mở chỉnh chi tiết trên `/config`**: chỉ tự thu gọn `#detailed-settings-group` khi người dùng chủ động bấm 1 trong 3 chế độ có sẵn hoặc khi SSE chuyển trạng thái từ `custom` sang một chế độ có sẵn — không thu gọn khi người dùng đang mở để chỉnh nhạc/thư mục.

### Migration

Không có thay đổi về `settings.json`, API Media Server hay định dạng `.ipk`; nâng cấp đè trực tiếp lên bản hiện tại.

### Open Questions

Không có.

## Outcome

<!-- productflow:archive điền mục này khi đóng thay đổi. -->

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
