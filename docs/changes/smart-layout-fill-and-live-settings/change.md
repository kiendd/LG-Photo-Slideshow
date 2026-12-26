---
id: smart-layout-fill-and-live-settings
title: Chế độ trình chiếu có sẵn, cân bằng Smart Auto, mặc định Fill toàn màn hình và áp dụng tức thì cài đặt
status: implemented
classification: architectural
created: 2026-12-26
domains: [media-server, tv-slideshow, settings-sync]
---

# Chế độ trình chiếu có sẵn, cân bằng Smart Auto, mặc định Fill toàn màn hình và áp dụng tức thì cài đặt

## Why

Trong quá trình sử dụng thực tế trên TV LG và điều chỉnh cấu hình, người dùng gặp 5 vấn đề ảnh hưởng trực tiếp tới trải nghiệm trình chiếu:

1. **Mất thanh tiến trình thời gian khi chỉnh thời gian chuyển khung**: khi đổi thời gian cố định hoặc ngẫu nhiên trên TV Native hoặc từ `/config`, thanh tiến trình không được tính lại cho khung đang chiếu, quá mảnh sát mép đáy TV (dễ bị overscan cắt mất) và bị ẩn ở chế độ *Siêu mượt*; trên TV Web thanh tiến trình còn bị ẩn khi menu đang mở (đang tạm dừng) rồi không hiện lại.
2. **Bố cục *Smart Auto* gần như không bao giờ hiển thị duy nhất 1 ảnh toàn màn hình**: quy tắc hiện tại chỉ tách khung đơn cho ảnh siêu rộng panorama (`tỷ lệ ≥ 1,9`), còn gần như toàn bộ ảnh ngang chuẩn (`4:3`, `3:2`, `16:9`) bị gom vào `3 ảnh (1+2)` và `lưới 2×2`, khiến khung đơn chiếm dưới 1%.
3. **Ảnh xuất hiện viền đen thay vì tràn full màn hình**: giá trị mặc định của chế độ tỷ lệ vẫn đang là *Fit nền mờ* (`fit-blur`), khi đổi cài đặt trên TV Native không cập nhật ngay khung hiện tại, hiệu ứng Ken Burns thu nhỏ về tỷ lệ `1,0` kèm trượt dọc làm hở dải đen ở cạnh ngay cả khi bật *Lấp đầy*, và khung đơn trên TV Web vẫn bị cộng lề ngoài.
4. **Cần rà soát tổng thể các cấu hình hiện có**: đồng bộ mặc định hợp lý nhất cho TV LG (mặc định *Lấp đầy*, khung đơn không lề ngoài, nhãn tiếng Việt rõ nghĩa hơn và phản hồi tức thì khi đổi cài đặt).
5. **Chưa có chế độ cài đặt sẵn 1 chạm giữa xem Slideshow và Khung tranh kỹ thuật số**: người dùng thường luân phiên giữa xem ảnh gia đình, treo TV như khung tranh tĩnh phòng khách và trình chiếu tiệc/trưng bày; việc phải bấm chỉnh lẻ 7–8 tuỳ chọn mỗi lần trên Remote TV rất mất thời gian.

## What Changes

Bổ sung 7 yêu cầu mới trên 3 miền sản phẩm:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-019` về cân bằng khung đơn toàn màn hình và khung ghép nhiều ảnh trong chế độ *Smart Auto*.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-034` về hiển thị tràn toàn màn hình không viền đen ở chế độ *Lấp đầy* và khung đơn, `REQ-TV-SLIDESHOW-035` về giữ thanh tiến trình rõ ràng (theo tuỳ chọn ẩn/hiện) và cập nhật tức thì khi chỉnh thời gian khung, `REQ-TV-SLIDESHOW-036` về áp dụng tức thì các thay đổi hiển thị và chế độ lên khung đang chiếu trên TV, và `REQ-TV-SLIDESHOW-037` về chuyển nhanh giữa 3 chế độ trình chiếu có sẵn và tự nhận diện *Tuỳ chỉnh*.
- **Settings & Sync (`product.settings-sync`)**: thêm `REQ-SETTINGS-SYNC-009` về đặt *Lấp đầy* làm mặc định mới và tự động chuyển đổi một lần cho tệp cấu hình cũ đang ở mặc định `fit-blur`, và `REQ-SETTINGS-SYNC-010` về lưu trữ và đồng bộ tuỳ chọn ẩn/hiện thanh tiến trình cùng trạng thái chế độ trình chiếu.

## Scope

### In scope

- Cân bằng phân bổ kiểu phòng trưng bày trong *Smart Auto*: xấp xỉ `50%` ảnh ngang chuẩn cùng toàn bộ ảnh panorama và ảnh động Apple Live Photo được trình chiếu ở khung đơn toàn màn hình; ảnh dọc vẫn được ghép gọn thành `2 ảnh song song` / `3 cột đứng`; phần ảnh còn lại xen kẽ vào `3 ảnh (1+2)` và `lưới 2×2`, không bỏ sót ảnh nào.
- Hiển thị tràn toàn màn hình không hở viền đen ở chế độ *Lấp đầy* (`fill`) ngay cả khi bật hiệu ứng Ken Burns (giữ độ phóng an toàn luôn lớn hơn biên trượt trên cả TV Native và TV Web); khung đơn 1 ảnh luôn có lề ngoài `0px` bất kể mức khoảng cách viền đang chọn.
- Thanh tiến trình thời gian rõ ràng (dễ nhìn, không bị overscan ở đáy TV cắt mất, giữ hiển thị trên TV Native cả ở chế độ *Siêu mượt* khi đang bật tuỳ chọn hiển thị), tính lại ngay thời lượng và tiến độ cho khung đang chiếu mỗi khi người dùng đổi thời gian khung và không bị mất khi mở hoặc đóng bảng Cài đặt trên cả TV Native lẫn TV Web.
- Bổ sung tuỳ chọn **Hiện thanh tiến trình** trong Cài đặt (thẻ *Nhạc & Lớp phủ* trên TV và `/config`, mặc định bật) để hỗ trợ ẩn gọn ở chế độ *Khung tranh kỹ thuật số* hoặc khi người dùng tự tắt.
- Áp dụng tức thì lên khung đang hiển thị trên TV khi thay đổi chế độ trình chiếu, chế độ tỷ lệ (*Lấp đầy* / *Fit nền mờ* / *Fit nền đen*), khoảng cách viền, Ken Burns, chế độ hiệu năng, thời gian khung, ẩn/hiện thanh tiến trình và lớp phủ thông tin (tự nạp ảnh nền mờ cho khung hiện tại nếu chuyển sang *Fit nền mờ*).
- Đặt *Lấp đầy (cắt gọn)* (`fill`) làm mặc định trên Media Server, `/config` và ứng dụng TV; thực hiện chuyển đổi một lần cho các tệp cấu hình cũ chưa có dấu chuyển đổi đang mang giá trị `fit-blur` sang `fill` (nhưng tôn trọng lựa chọn nếu người dùng chủ động chuyển lại *Fit nền mờ* về sau), kèm rà soát nhãn tiếng Việt rõ nghĩa hơn trong bảng cài đặt.
- Bổ sung 3 **chế độ trình chiếu có sẵn** chọn 1 chạm ngay trên thanh điều khiển nhanh TV, đầu thẻ *Trình chiếu* trong Cài đặt TV (Native & Web) và đầu trang `/config`, kèm tự động hiển thị *Tuỳ chỉnh* khi người dùng sửa lẻ bất kỳ tuỳ chọn nào thuộc phạm vi chế độ:
  - **Slideshow gia đình** *(mặc định)*: thời gian ngẫu nhiên `10–30 giây`, bố cục *Smart Auto*, tỷ lệ *Lấp đầy*, chuyển cảnh *Ngẫu nhiên* `0,9 giây`, bật Ken Burns, bật Live Photo, hiện thanh tiến trình, bật đủ lớp phủ (đồng hồ, ngày chụp, địa điểm, album).
  - **Khung tranh kỹ thuật số**: thời gian cố định `60 giây`, bố cục *1 ảnh toàn màn hình*, tỷ lệ *Lấp đầy*, chuyển cảnh *Mờ dần* `1,5 giây`, tắt Ken Burns, tắt Live Photo, ẩn thanh tiến trình, chỉ bật *Đồng hồ* (tắt ngày chụp, địa điểm, album).
  - **Tiệc / Trưng bày**: thời gian cố định `8 giây`, bố cục *Smart Auto*, tỷ lệ *Lấp đầy*, chuyển cảnh *Ngẫu nhiên* `0,7 giây`, bật Ken Burns, bật Live Photo, hiện thanh tiến trình, tắt toàn bộ lớp phủ.
- Các chế độ có sẵn **không bao giờ ghi đè** thư mục đang chọn, tuỳ chọn quét thư mục con, thứ tự phát ảnh, độ phân giải tối đa hoặc cài đặt nhạc nền (bật/tắt, âm lượng, thứ tự phát).

### Out of scope

- Không bổ sung loại lưới ghép ảnh mới ngoài các bố cục hiện có (`single`, `pair`, `trio-cols`, `trio`, `grid4`).
- Không thay đổi cơ chế quét ảnh, chuyển mã Apple Live Photo, phát nhạc nền `.MP3` hoặc tự nhận diện/gắn USB trên Raspberry Pi.
- Không thay đổi cách chọn bố cục thủ công (`single`, `pair`, `trio`, `grid4`, `mix`), ngoại trừ các sửa lỗi hiển thị *Lấp đầy*, lề ngoài khung đơn và cập nhật tức thì dùng chung.
- Không lưu nhiều hồ sơ cấu hình độc lập tách rời theo từng chế độ và không hỗ trợ người dùng tự tạo thêm slot chế độ tuỳ chỉnh riêng.
- Không tự động chuyển đổi chế độ theo khung giờ định sẵn trong ngày.
- Không chỉnh sửa hay tác động phá huỷ lên các tệp ảnh hoặc nhạc gốc trên USB.

## Impact

- **Media Server (`product.media-server`)**: thay đổi phân bổ khung trong chế độ *Smart Auto* để tăng tỷ lệ khung đơn toàn màn hình hợp lý cho ảnh ngang, panorama và Apple Live Photo.
- **TV Slideshow (`product.tv-slideshow`)**: cải thiện độ chính xác hiển thị tràn viền khi bật *Lấp đầy* + Ken Burns, loại bỏ lề ngoài ở khung đơn, nâng độ rõ và tính ổn định của thanh tiến trình thời gian (kèm bật/tắt theo cài đặt), bổ sung chọn nhanh 3 chế độ có sẵn (*Slideshow gia đình*, *Khung tranh kỹ thuật số*, *Tiệc / Trưng bày* + tự nhận diện *Tuỳ chỉnh*), và áp dụng tức thì thay đổi hiển thị lên khung đang chiếu trên cả ứng dụng TV Native lẫn TV Web.
- **Settings & Sync (`product.settings-sync`)**: đổi giá trị mặc định của chế độ tỷ lệ sang `fill`, bổ sung dấu chuyển đổi một lần cho cấu hình mặc định cũ, bổ sung tuỳ chọn ẩn/hiện thanh tiến trình tương thích ngược và đồng bộ hai chiều trạng thái chế độ trình chiếu trên toàn bộ điểm cấu hình.

## Design

### Context

Hệ thống **LG Slideshow** gồm 3 miền liên kết chặt chẽ:
- **Media Server** (`server/`, `shared/`): Node.js chạy trên **Raspberry Pi 2** (`ARMv7`, `1GB RAM`, `USB 2.0`), lập bố cục khung trình chiếu (`layout-planner.ts`), lưu bền vững và phát SSE (`settings-store.ts`, `/api/settings`, `/api/events`).
- **TV Slideshow** (`tv-native/` C++17 / SDL2 / OpenGL ES 2.0 cho **LG UN7350PTD** webOS 5.0 ARMv7 chưa root, không phát sinh phụ thuộc `.so` ngoài `libSDL2-2.0.so.0`; kèm bản **Web TV** `tv-app/` tương thích Chromium 68).
- **Settings & Sync** (`shared/settings-schema.ts`, `mobile-ui/` `/config`): lược đồ cấu hình dùng chung và đồng bộ hai chiều.

### Decisions

1. **Chế độ trình chiếu có sẵn (1 chạm) kèm tự nhận diện *Tuỳ chỉnh***
   - **Chọn**: Định nghĩa 3 preset chuẩn (`slideshow`, `digital-frame`, `party`) và trạng thái suy diễn `custom` ngay trong `shared/settings-schema.ts` (`DISPLAY_PRESETS`, `applyDisplayPreset`, `detectDisplayPreset`) và đồng bộ 1-1 sang `tv-native/src/models.{hpp,cpp}` (`DisplayPreset`, `applyDisplayPreset`, `detectDisplayPreset`, `cycleNextDisplayPreset`, `displayPresetToLabel`). Preset KHÔNG ghi đè `folders`, `includeSubfolders`, `sortOrder`, `maxResolution`, `music`, `gapSize`, `performanceMode`.
   - **Từ chối**: Lưu nhiều hồ sơ cấu hình tách rời độc lập theo từng chế độ vì phức tạp khi đồng bộ hai chiều và dễ nhầm lẫn khi đổi thư mục ảnh hoặc âm lượng nhạc.

2. **Đặt mặc định `fitMode: 'fill'`, `showProgressBar: true` và di trú một lần `schemaVersion: 2`**
   - **Chọn**: Thêm `showProgressBar: true` vào `Settings` (tự mặc định `true` khi đọc tệp cấu hình cũ). Trên đĩa (`data/settings.json`), `SettingsStore` ghi kèm `schemaVersion: 2` (trường này được `normalizeSettings` bỏ qua trên wire). Khi `SettingsStore.load()` gặp JSON cũ chưa có `schemaVersion >= 2` và `fitMode === 'fit-blur'`, hệ thống tự chuyển một lần sang `fill` rồi lưu lại với `schemaVersion: 2`; nếu sau đó người dùng chủ động chuyển lại `fit-blur`, giá trị đó được giữ nguyên qua mọi lần khởi động lại.
   - **Từ chối**: Ép `fitMode: 'fill'` mỗi khi khởi động vì sẽ ghi đè lựa chọn có chủ đích của người dùng.

3. **Cân bằng *Smart Auto* kiểu phòng trưng bày**
   - **Chọn**: Trong `planSmartAutoGroup` (`server/src/layout-planner.ts`), giữ toàn bộ ảnh panorama (`aspect >= 1.9`) **và** ảnh có kèm Apple Live Photo (`Boolean(photo.livePhoto)`) làm khung đơn `single`. Với ảnh ngang chuẩn còn lại: nếu `landscapes.length >= 4`, tách đều `Math.floor(landscapes.length / 2)` ảnh ngang làm khung đơn `single` trước khi ghép khung, sau đó ưu tiên ghép ảnh dọc (`trio-cols` / `trio` / `pair`) và phần ảnh ngang dư ghép xen kẽ `grid4` / `single`. Các nhóm nhỏ (như `1 ảnh dọc + 2 ảnh ngang`) vẫn giữ `trio` tạp chí.
   - **Từ chối**: Đưa toàn bộ ảnh ngang vào `single` vì sẽ làm mất sự đa dạng của các khung `trio` và `grid4`.

4. **Chống hở viền đen ở *Fill* + Ken Burns và bỏ lề ngoài khung đơn**
   - **Chọn**: Giữ tỷ lệ phóng Ken Burns trong `[1.06, 1.15]` với biên trượt tối đa `<= 1.4%` (`(1.06 - 1) / 2 = 3% > 1.4%`) trên cả `GlRenderer` (`tv-native`) và CSS `@keyframes kenBurnsA/B` (`tv-app`) để đảm bảo không bao giờ lộ viền đen khi bật *Fill*. Trên Web TV (`tv-app/src/transitions.ts`), không đặt `padding` ngoài cho `.layout-single` bất kể `gapSize`.
   - **Từ chối**: Tắt hẳn Ken Burns khi bật *Fill* vì làm mất cảm giác chuyển động mượt mà trên slideshow.

5. **Áp dụng tức thì & thanh tiến trình bền vững**
   - **Chọn**:
     - Thêm `GlRenderer::applyLiveSettings(...)` và `GlRenderer::currentNeedsBlur()` trên Native TV; tính lại `currentFrameDurationSec` và đặt lại `slideElapsedSec` ngay khi thời gian đổi; nạp lại ảnh ngay (`immediate = true`) nếu người dùng chuyển từ `fill`/`fit-black` sang `fit-blur` khi chưa có `blurTex`.
     - Thanh tiến trình cao `6px` nâng nhẹ tránh overscan (`y = sh - 8px` trên Native, `bottom: 2px; height: 6px` trên Web), tuân theo `settings.showProgressBar` (trên Native TV vẫn hiển thị cả khi bật *Siêu mượt* miễn `showProgressBar === true`).
     - Trên Web TV, sửa đường dẫn `renderFrame` khi menu đang mở (đang tạm dừng) để cập nhật `remainingMsWhenPaused` và vẽ thanh tiến trình tạm dừng thay vì gọi `hideProgressBar()`.
   - **Từ chối**: Đợi tới khung kế tiếp mới áp dụng cài đặt hiển thị hoặc ẩn thanh tiến trình trong lúc mở menu.

6. **Bảng ánh xạ tệp (File Map)**

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `DisplayPreset`, `ActiveDisplayPreset`, trường `showProgressBar` vào `Settings` |
| `shared/settings-schema.ts` | Đổi mặc định `fitMode: 'fill'`, thêm `showProgressBar: true`, `DISPLAY_PRESETS`, `applyDisplayPreset`, `detectDisplayPreset` |
| `server/src/settings-store.ts` | Thực hiện di trú một lần `schemaVersion: 2` (`fit-blur` → `fill`) và luôn lưu `schemaVersion: 2` |
| `server/src/layout-planner.ts` | Cân bằng *Smart Auto*: panorama + Live Photo + ~50% ảnh ngang chuẩn là `single`, xen kẽ `trio`/`grid4`/`pair`/`trio-cols` |
| `tests/shared/settings-schema.test.ts` | Kiểm thử mặc định `fill`, `showProgressBar`, `applyDisplayPreset`, `detectDisplayPreset` |
| `tests/server/api-sync.test.ts` | Kiểm thử di trú `schemaVersion: 2` một lần và tôn trọng chuyển ngược lại `fit-blur` |
| `tests/server/layout-planner.test.ts` | Kiểm thử phân bổ Live Photo, ~50% ảnh ngang đơn và bảo toàn 100% ảnh |
| `tv-app/src/transitions.ts` | Bỏ `padding` ngoài cho `layout-single` bất kể `gapSize` |
| `tv-app/public/styles.css` | Ken Burns `scale(1.06–1.14)` không hở viền, thanh tiến trình `6px` nâng `2px` |
| `tv-app/src/overlay.ts` | Bổ sung `setShowProgressBar(boolean)` tuân thủ tuỳ chọn ẩn/hiện |
| `tv-app/src/main.ts` | Helper `applySettingsLive` cập nhật tức thì, không làm mất thanh tiến trình khi tạm dừng/mở menu |
| `tv-app/src/ui-controls.ts` | Thêm chọn chế độ nhanh 1 chạm trên Quick Bar & Settings, `Hiện thanh tiến trình`, nhãn tiếng Việt rõ nghĩa |
| `tests/tv/collage-playlist.test.ts` | Kiểm thử `layout-single` không có `padding` ngoài |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `setShowProgressBar` và nhãn preset/`fill` |
| `mobile-ui/public/index.html` | Thẻ *Chế độ trình chiếu nhanh* 3 nút ở đầu trang, toggle `showProgressBar`, nhãn `fitMode` mới |
| `mobile-ui/public/styles.css` | Style lưới 3 nút chế độ và trạng thái `active` |
| `mobile-ui/src/main.ts` | Gắn sự kiện 3 nút chế độ, badge preset/Tuỳ chỉnh, `showProgressBar`, sửa selector `[data-min]` |
| `tv-native/src/models.hpp` | Khai báo `DisplayPreset`, `showProgressBar`, đổi mặc định `FitMode::Fill`, helper preset |
| `tv-native/src/models.cpp` | Parse/serialize `showProgressBar`, cài đặt `applyDisplayPreset` / `detectDisplayPreset` / `cycleNextDisplayPreset` / nhãn |
| `tv-native/src/settings_panel.cpp` | Thêm dòng `display_preset` đầu thẻ 0, đổi nhãn `Tỷ lệ hiển thị ảnh` ở thẻ 1, thêm `show_progress` ở thẻ 2 |
| `tv-native/tests/core_tests.cpp` | Kiểm thử host cho `FitMode::Fill`, `showProgressBar`, preset, `single` 0px, `SettingsPanelState` |
| `tv-native/src/gl_renderer.hpp` | Khai báo `applyLiveSettings` và `currentNeedsBlur` |
| `tv-native/src/gl_renderer.cpp` | Cài đặt `applyLiveSettings`, `currentNeedsBlur`, Ken Burns `[1.06, 1.15]` khi `Fill` |
| `tv-native/src/text_renderer.cpp` | Vẽ thanh tiến trình `6px` tại `sh - 8px` và nâng `margin` overlay lên `18px` |
| `tv-native/src/main.cpp` | Helper `syncLiveDisplaySettings`, giữ thanh tiến trình ở `ultra-smooth`, nạp lại khi cần blur, nút Quick Bar `Chế độ:` |

### Risks & Trade-offs

- **Quyền ghi `data/settings.json` khi di trú trên Pi**: bọc bước ghi lại sau di trú trong `try/catch` để vẫn chạy an toàn trong bộ nhớ nếu thư mục chỉ đọc.
- **So sánh số thực `transitionDurationSec` khi nhận diện preset**: dùng sai số nhỏ (`< 0.05s`) để tránh lệch làm hiển thị nhầm *Tuỳ chỉnh* giữa JS/C++.
- **Giới hạn 12 nút trên Quick Bar Native (lưới 6×2)**: thay ô *Ken Burns* trên Quick Bar bằng *Chế độ: ...* (1 chạm xoay vòng 3 chế độ), còn công tắc *Ken Burns* vẫn giữ nguyên trong Cài đặt thẻ 1.

### Migration

- `SettingsStore` tự động di trú một lần tệp `settings.json` cũ chưa có `schemaVersion >= 2` từ `fit-blur` sang `fill` và gắn `schemaVersion: 2`.
- Tệp cấu hình cũ chưa có `showProgressBar` tự nhận mặc định `true`.
- Cả hai gói `.ipk` (`1.0.0_all` và `2.0.0_arm`) cài đè trực tiếp không cần xoá dữ liệu cũ.

### Open Questions

Không có.

## Outcome

<!-- productflow:archive điền mục này khi đóng thay đổi. -->

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
