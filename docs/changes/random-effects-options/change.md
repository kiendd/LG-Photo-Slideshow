---
id: random-effects-options
title: Tuỳ chọn ngẫu nhiên cho hiệu ứng chuyển cảnh, Ken Burns, thời lượng và đổi từng ô khung ghép
status: implemented
classification: architectural
created: 2026-12-26
domains: [tv-slideshow, settings-sync]
---

# Tuỳ chọn ngẫu nhiên cho hiệu ứng chuyển cảnh, Ken Burns, thời lượng và đổi từng ô khung ghép

## Why

Hiện tại, kiểu chuyển cảnh đã có lựa chọn *Ngẫu nhiên* nhưng nằm ở cuối danh sách và trộn lẫn cả 14 hiệu ứng (từ mờ nhẹ tới xoay 3D mạnh), chuyển động Ken Burns chỉ là công tắc bật/tắt với một kiểu phóng lặp lại đơn điệu, thời lượng chuyển cảnh chỉ cho chọn số cố định, và người dùng đang bật chế độ hiệu năng *Siêu mượt* dễ nhầm rằng tính năng ngẫu nhiên không hoạt động vì các hiệu ứng bị khoá về dạng mờ nhẹ. Bổ sung tuỳ chọn ngẫu nhiên rõ ràng, đa hướng và êm dịu hơn giúp slideshow sinh động, tự nhiên hơn trên màn hình TV gia đình mà vẫn thao tác gọn gàng bằng Remote TV.

## What Changes

- Nâng cấp lựa chọn kiểu chuyển cảnh: đưa *Ngẫu nhiên (14 hiệu ứng)* lên vị trí nổi bật đầu danh sách, bổ sung nhóm *Ngẫu nhiên êm dịu* (chỉ quay vòng 5 hiệu ứng mượt: *Fade*, *Fade qua đen*, *Cross-Zoom*, *Mở rèm hai bên*, *Mờ chuyển tiếp*, không lặp liên tiếp cùng một hiệu ứng), và hiển thị ghi chú rõ ràng trên màn hình Cài đặt khi chế độ hiệu năng *Siêu mượt* đang khoá chuyển cảnh và Ken Burns.
- Mở rộng tuỳ chọn chuyển động Ken Burns từ công tắc bật/tắt thành 6 lựa chọn: *Tắt*, *Ngẫu nhiên* (6 kiểu phóng và lia đa hướng không lặp hướng liên tiếp), *Zoom vào*, *Zoom ra*, *Lia ngang* và *Lia dọc*, đảm bảo không hở viền đen khi hiển thị ở chế độ *Lấp đầy*.
- Bổ sung chế độ *Ngẫu nhiên* cho thời lượng chuyển cảnh (tự biến thiên trong khoảng `0,7`–`1,5` giây cho từng lần chuyển khung) bên cạnh các mức cố định `0,5`–`2,0` giây.
- Bổ sung tuỳ chọn *Kiểu đổi ảnh khung ghép* (*Đổi cả khung*, *Đổi từng ô*, *Ngẫu nhiên*): khi màn hình đang chia từ 2 ảnh trở lên (`pair`, `trio`, `trio-cols`, `grid4`), cho phép thay ảnh mới riêng vào 1 ô với hiệu ứng ngay trong ô đó trong khi các ô còn lại giữ nguyên; ở chế độ *Ngẫu nhiên*, xen kẽ ngẫu nhiên giữa đổi từng ô và đổi cả khung; trong bố cục hỗn hợp (*Smart Auto* / *Mix*), sau một chuỗi ngắn đổi từng ô vẫn tự chuyển sang bố cục mới để không kẹt mãi ở một lưới.
- Mở rộng lược đồ lưu trữ và đồng bộ hai chiều theo từng thiết bị giữa Media Server, TV gốc, TV Web và trang `/config` với khả năng tương thích ngược đầy đủ cho tệp cấu hình cũ.

## Scope

### In scope

- Nhóm chuyển cảnh *Ngẫu nhiên êm dịu*, đưa *Ngẫu nhiên* lên đầu danh sách và tránh lặp lại cùng một hiệu ứng ở hai khung liên tiếp.
- Chế độ chuyển động Ken Burns đa hướng (*Tắt*, *Ngẫu nhiên*, *Zoom vào*, *Zoom ra*, *Lia ngang*, *Lia dọc*) kèm bảo đảm tràn khung không viền đen trên cả TV gốc và TV Web.
- Chế độ thời lượng chuyển cảnh *Ngẫu nhiên* (`0,7`–`1,5` giây) song song với mức cố định (`0,5`–`2,0` giây).
- Tuỳ chọn *Kiểu đổi ảnh khung ghép* (*Đổi cả khung*, *Đổi từng ô*, *Ngẫu nhiên*) trên khung ghép từ 2 ảnh trở lên, kèm chống trùng ảnh giữa các ô đang hiện, tránh lặp cùng một ô ở hai lượt liên tiếp, giữ đúng lịch sử khi bấm `Back`, và tự chuyển bố cục mới sau vài lượt đổi ô khi dùng *Smart Auto* / *Mix*.
- Ghi chú/cảnh báo trực quan trên giao diện Cài đặt TV và `/config` khi chế độ hiệu năng *Siêu mượt* đang giới hạn hiệu ứng chuyển cảnh và Ken Burns.
- Lưu trữ theo từng thiết bị, đồng bộ hai chiều thời gian thực và tương thích ngược với tệp cấu hình cũ.

### Out of scope

- Không thêm chế độ ngẫu nhiên cho *Tỷ lệ hiển thị ảnh* (`fitMode`) hoặc *Khoảng cách viền ngăn cách* (`gapSize`) để tránh gây giật mắt khi xem.
- Không xây dựng màn hình tích chọn bật/tắt từng hiệu ứng riêng lẻ trong danh sách quay vòng (Custom Pool).
- Không bao gồm tính năng phân tích khuôn mặt/bố cục ảnh dọc để tự chọn vùng crop thông minh (Smart Focal Crop — sẽ đề xuất riêng).

## Impact

- Lược đồ cấu hình dùng chung (`shared/`) và lưu trữ/đồng bộ theo từng thiết bị trên Media Server (`server/`).
- Hiển thị, logic chọn hiệu ứng ngẫu nhiên không lặp, chuyển động Ken Burns đa hướng, thay ảnh riêng từng ô trong khung ghép (`>= 2` ô) và giao diện Cài đặt trên ứng dụng TV gốc (`tv-native/`) và TV Web (`tv-app/`).
- Giao diện cấu hình điện thoại `/config` (`mobile-ui/`).
- Bộ kiểm thử đơn vị và tích hợp cho schema, đồng bộ, bộ chọn hiệu ứng và hiển thị trên TV.

## Design

### Context

Hệ thống gồm 4 thành phần cần dùng chung cùng một ngữ nghĩa hiệu ứng ngẫu nhiên và tương thích ngược hoàn toàn:
- **Media Server (`server/`)**: chạy trên Raspberry Pi 2 (ARMv7, 1GB RAM), lưu cấu hình riêng theo từng thiết bị trong `data/devices.json` cùng tệp cũ `data/settings.json` cho client `'default'`.
- **TV Native (`tv-native/`)**: C++17 / SDL2 / OpenGL ES 2.0 (ARMv7, không phát sinh thêm `.so` mới), kết xuất 60fps với FBO chuyển cảnh `prevFbo_`/`currFbo_` và shader `transProgram_`.
- **TV Web (`tv-app/`)**: tương thích Chromium 68 (không dùng `filter: blur(`, `backdrop-filter`, `aspect-ratio`, hay `gap:` trần).
- **Trang điện thoại `/config` (`mobile-ui/`)**: đồng bộ hai chiều qua SSE trong vòng 2 giây.

### Decisions

1. **Nhóm chuyển cảnh `random-gentle` và thứ tự ưu tiên**:
   - *Chọn*: Bổ sung `'random-gentle'` vào `TransitionType` gồm 5 hiệu ứng mượt (`fade`, `fade-black`, `cross-zoom`, `curtain-split`, `blur-dissolve`), đưa `'random'` và `'random-gentle'` lên đầu danh sách lựa chọn ở TV Web, `/config` và lưới chọn hiệu ứng TV Native (mở rộng thành lưới 4 cột × 5 hàng = **17 ô** để không bỏ sót hiệu ứng nào). Bộ chọn lưu lại `lastTransition` để không lặp đúng cùng một hiệu ứng ở hai lần chuyển khung liên tiếp.
   - *Loại bỏ*: Màn hình tích chọn 14 checkbox tuỳ biến (Custom Pool) — quá chậm thao tác bằng Remote TV và không cần thiết cho phạm vi này.

2. **Chế độ chuyển động Ken Burns đa hướng (`kenBurnsMode`)**:
   - *Chọn*: Thêm `kenBurnsMode: 'off' | 'random' | 'zoom-in' | 'zoom-out' | 'pan-horizontal' | 'pan-vertical'` (mặc định `'random'`) và giữ nguyên cờ cũ `kenBurns: boolean` (tự suy ra `kenBurnsMode !== 'off'`) để tương thích 100% với client/config cũ. Cài đặt 6 biến thể chuyển động (`0..5`: *zoom-in*, *zoom-out*, *pan-L→R*, *pan-R→L*, *pan-T→B*, *pan-B→T*) với overscan an toàn ở chế độ *Lấp đầy* (`scale >= 1.08`, trượt giới hạn trong `±0.035`), không lặp hướng ở hai khung liên tiếp khi ở chế độ `'random'`.
   - *Loại bỏ*: Xoá hẳn trường boolean `kenBurns` — sẽ phá tương thích với bản TV Native/Web cũ.

3. **Chế độ thời lượng chuyển cảnh ngẫu nhiên (`transitionDurationMode`)**:
   - *Chọn*: Thêm `transitionDurationMode: 'fixed' | 'random'` (mặc định `'fixed'`), giữ nguyên `transitionDurationSec` (`0.5–2.0s`). Khi ở chế độ `'random'`, mỗi lần chuyển khung chọn ngẫu nhiên trong khoảng `[0.7, 1.5]s` (bước `0.1s`).
   - *Loại bỏ*: Dùng giá trị đặc biệt `transitionDurationSec = 0` làm cờ random — dễ nhầm với chuyển cắt `cut`.

4. **Đổi ảnh từng ô trên khung ghép nhiều ảnh (`frameUpdateMode`)**:
   - *Chọn*: Thêm `frameUpdateMode: 'whole-frame' | 'single-cell' | 'random'` (mặc định `'whole-frame'` để tương thích ngược, nằm **ngoài** `DisplayPresetSpec` nên người dùng phối hợp tự do với mọi chế độ cài sẵn mà không làm nhảy sang *Tuỳ chỉnh*). Cài đặt `CollageSwapPlanner` đơn định ở cả TS (`tv-app/src/collage.ts`) và C++ (`tv-native/src/models.{hpp,cpp}`):
     - Chỉ kích hoạt trên khung có `>= 2` ô (`pair`, `trio`, `trio-cols`, `grid4`).
     - Chọn ngẫu nhiên 1 vị trí ô khác `lastSwappedCell` và 1 ảnh chưa hiển thị ở bất kỳ ô nào khác (ưu tiên ảnh cùng hướng với ô dọc/ngang).
     - Lưu tổ hợp khung mới sau mỗi lần đổi ô vào `FrameHistory` để bấm `Back` quay lại đúng trạng thái trước.
     - Trong bố cục hỗn hợp (`smart-auto` / `mix`), giới hạn chuỗi đổi từng ô liên tiếp (`>= cellCount`) trước khi buộc chuyển sang khung/bố cục tiếp theo để khung đơn toàn màn hình vẫn xuất hiện tự nhiên.
     - **TV Native**: Tận dụng `prevFbo_`/`currFbo_` + `transProgram_` sẵn có, cắt vùng vẽ bằng `glScissor(cellRect)` để chạy toàn bộ 14 shader chuyển cảnh **chỉ trong 1 ô** mà các ô còn lại đứng yên tuyệt đối, không tốn thêm bộ nhớ GPU.
     - **TV Web**: Bổ sung lớp `.cell-swap-layer` nằm trong `.collage-cell` chạy transition CSS tương thích Chromium 68 rồi dọn `<img>` cũ ngay qua `releaseImageElement`.
   - *Loại bỏ*: Phát sự kiện đổi từng ô từ phía Server — làm tăng phụ thuộc mạng và làm hỏng lịch sử `Back` ngoại tuyến.

5. **Cảnh báo trực quan khi bật chế độ hiệu năng *Siêu mượt***:
   - *Chọn*: Hiển thị dòng ghi chú/cảnh báo màu vàng hổ phách rõ ràng trong Thẻ 1 (*Bố cục & Hiệu ứng*) của TV Native (`SettingsRowKind::Info`), trong màn hình Cài đặt TV Web và trong mục *Hiệu ứng chuyển cảnh* của `/config` bất cứ khi nào `performanceMode === 'ultra-smooth'`.

### Risks & Trade-offs

- **Hiệu năng CSS `clip-path`/transform trong ô con trên Chromium 68**: giảm thiểu bằng cách giới hạn chuyển cảnh chỉ chạy trong 1 `.collage-cell` tại một thời điểm và giải phóng `<img>` cũ ngay khi `transitionend`.
- **Chi phí FBO khi đổi 1 ô trên TV Native**: tương đương 1 lần chuyển toàn khung (cùng cặp FBO hiện có, **0 byte** bộ nhớ GPU tăng thêm).
- **Thư viện ảnh nhỏ (`photoCount <= cellCount`)**: khi không tìm được ảnh chưa trùng với các ô đang hiện, `CollageSwapPlanner` tự động fallback sang đổi cả khung.

### Migration

- Mở rộng lược đồ theo hướng **chỉ thêm trường mới**, không phá huỷ dữ liệu cũ:
  - Tệp cấu hình cũ chỉ có `kenBurns: true/false` → tự ánh xạ `kenBurnsMode: 'random' / 'off'`.
  - Thiếu `transitionDurationMode` → mặc định `'fixed'`, giữ nguyên `transitionDurationSec`.
  - Thiếu `frameUpdateMode` → mặc định `'whole-frame'`.
  - `transitionType: 'random-gentle'` được chấp nhận tự nhiên qua `normalizeSettings`.

### Open Questions

Không còn câu hỏi mở.

#### File Map

| File | Responsibility |
|---|---|
| `shared/types.ts` | Bổ sung `random-gentle`, `KenBurnsMode`, `TransitionDurationMode`, `FrameUpdateMode` |
| `shared/settings-schema.ts` | Default, normalize tương thích ngược, preset spec, helper chọn ngẫu nhiên không lặp |
| `server/src/settings-store.ts` | Lưu trữ bền vững & bảo toàn các trường mới theo từng thiết bị |
| `tv-app/src/collage.ts` | `CollageSwapPlanner` chọn ô/ảnh không trùng và giới hạn chuỗi trong Smart Auto/Mix |
| `tv-app/src/transitions.ts` | `random-gentle`, 6 hướng Ken Burns an toàn Fill, thời lượng random và `SlideRenderer.swapCell` |
| `tv-app/public/styles.css` | CSS 6 biến thể Ken Burns, `.cell-swap-layer` và kiểu ghi chú cảnh báo Siêu mượt |
| `tv-app/src/main.ts` | Tích hợp `CollageSwapPlanner`, `swapCell`, chọn ngẫu nhiên không lặp và `FrameHistory` |
| `tv-app/src/ui-controls.ts` | UI TV Web cho `random-gentle`, Ken Burns 6 chế độ, thời lượng random, `frameUpdateMode` và ghi chú Siêu mượt |
| `mobile-ui/public/index.html` | Form `/config` cập nhật thứ tự `random`/`random-gentle` và các trường hiệu ứng mới |
| `mobile-ui/public/styles.css` | Kiểu hiển thị cảnh báo chế độ *Siêu mượt* trên `/config` |
| `mobile-ui/src/main.ts` | Đọc/lưu/đồng bộ các trường mới và bật/tắt cảnh báo *Siêu mượt* |
| `tv-native/src/models.hpp` | Khai báo enum mới, field `Settings`, resolver không lặp và `CollageSwapPlanner` |
| `tv-native/src/models.cpp` | Parse/serialize tương thích ngược, label tiếng Việt, resolver không lặp, `CollageSwapPlanner` |
| `tv-native/src/settings_panel.hpp` | Khai báo lưới 17 hiệu ứng chuyển cảnh |
| `tv-native/src/settings_panel.cpp` | Thứ tự lưới 17 ô, các dòng `kenBurnsMode`, `transitionDurationMode`, `frameUpdateMode` và dòng cảnh báo *Siêu mượt* |
| `tv-native/src/image_loader.hpp` | Khai báo API tải nền 1 ô ảnh phục vụ đổi ô |
| `tv-native/src/image_loader.cpp` | Cài đặt tải nền 1 ô ảnh trên luồng giải mã hiện có |
| `tv-native/src/gl_renderer.hpp` | Khai báo `commitCellSwap` và trạng thái chuyển cảnh theo ô |
| `tv-native/src/gl_renderer.cpp` | 6 hướng Ken Burns an toàn Fill và chuyển cảnh FBO scissored trong 1 ô |
| `tv-native/src/text_renderer.cpp` | Vẽ lưới 17 ô chuyển cảnh (4×5) và dòng cảnh báo màu hổ phách |
| `tv-native/src/main.cpp` | Nối `CollageSwapPlanner`, tải đơn ô, `commitCellSwap` và bộ chọn ngẫu nhiên không lặp |
| `tests/shared/settings-schema.test.ts` | Kiểm chứng schema, tương thích ngược và các hàm chọn ngẫu nhiên không lặp |
| `tests/server/api-sync.test.ts` | Kiểm chứng lưu trữ/đồng bộ SSE/REST và DOM `/config` |
| `tests/tv/collage-playlist.test.ts` | Kiểm chứng `CollageSwapPlanner` và `buildFrameRenderSpec` mới |
| `tests/tv/remote-overlay.test.ts` | Kiểm chứng giao diện Cài đặt TV Web và cảnh báo *Siêu mượt* |
| `tv-native/tests/core_tests.cpp` | Kiểm chứng lõi C++ cho enum, parse/serialize, `CollageSwapPlanner` và `SettingsPanelState` |

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
