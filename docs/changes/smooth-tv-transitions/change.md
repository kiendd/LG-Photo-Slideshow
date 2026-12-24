---
id: smooth-tv-transitions
title: Khắc phục giật lag khi chuyển cảnh và tối ưu độ mượt slideshow trên TV LG
status: implemented
classification: architectural
created: 2026-12-24
domains: [tv-slideshow, media-server, settings-sync]
---

# Khắc phục giật lag khi chuyển cảnh và tối ưu độ mượt slideshow trên TV LG

## Why

Khi trình chiếu trên TV LG UN7350PTD (webOS 5.0 / Chromium 68), người dùng vẫn gặp tình trạng giật lag và khựng hình rõ rệt ngay lúc chuyển cảnh giữa hai khung ảnh. Nguyên nhân đến từ việc giải mã ảnh ngay ở khung hình đầu tiên của chuyển cảnh, chạy chồng đồng thời chuyển động Ken Burns của cả khung cũ lẫn khung mới cùng hiệu ứng chuyển cảnh toàn màn hình, vẽ lại lớp phủ và thanh tiến độ giữa lúc chuyển cảnh, và phải trộn độ trong suốt thời gian thực cho ảnh nền mờ. Giải pháp cần xử lý triệt để các điểm nghẽn này mà vẫn giữ được chuyển động Ken Burns riêng từng ô và các hiệu ứng chuyển cảnh sinh động mặc định.

## What Changes

Bổ sung 6 yêu cầu mới trên ba domain:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-012` về cung cấp ảnh nền mờ làm tối sẵn siêu nhẹ (`≤128px`) để TV hiển thị đục trực tiếp.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-016` đến `REQ-TV-SLIDESHOW-019` về chuẩn bị và giải mã sẵn khung kế tiếp trên tầng ẩn, tách pha chuyển cảnh khỏi Ken Burns và tránh vẽ lại lớp phủ giữa chuyển cảnh, chuyển khung gọn khi bấm Remote liên tiếp, và bổ sung tuỳ chọn *Chế độ hiệu năng* (*Cân bằng* mặc định / *Siêu mượt*).
- **Settings & Sync (`product.settings-sync`)**: thêm `REQ-SETTINGS-SYNC-005` về lưu trữ bền vững, tương thích ngược và đồng bộ hai chiều tuỳ chọn *Chế độ hiệu năng*.

## Scope

### In scope

- Giải mã sẵn toàn bộ ảnh của khung kế tiếp trên tầng hiển thị ẩn trong lúc đang xem khung hiện tại để khi chuyển cảnh không xảy ra khựng giải mã ảnh.
- Giữ từng ô ảnh riêng lẻ trong khung ghép để bảo toàn Ken Burns riêng từng ô; tách pha bằng cách đóng băng Ken Burns khung cũ khi chuyển cảnh và chỉ kích hoạt Ken Burns khung mới sau khi chuyển cảnh kết thúc.
- Tạm hoãn cập nhật bộ đếm ngược, dịch chuyển lớp phủ và khởi chạy thanh tiến độ trong suốt thời gian chuyển cảnh để tránh vẽ lại làm rớt khung hình.
- Xử lý thao tác bấm Tới/Lùi liên tiếp bằng Remote bằng cách hủy ngay chuyển cảnh đang chạy và chuyển gọn tới khung yêu cầu mới nhất.
- Media Server cung cấp ảnh nền mờ đã làm tối sẵn ở kích thước siêu nhẹ (`≤128px`) để TV hiển thị đục trực tiếp ở chế độ *Fit nền mờ*.
- Giữ mặc định bật Ken Burns và hiệu ứng chuyển cảnh ngẫu nhiên sinh động với thời lượng mặc định `0,9` giây, đồng thời bổ sung tuỳ chọn *Chế độ hiệu năng* (*Cân bằng* mặc định / *Siêu mượt*) đồng bộ hai chiều giữa TV và `/config`.

### Out of scope

- Không gộp sẵn nhiều ảnh thành một ảnh tĩnh duy nhất trên Raspberry Pi (để không làm mất Ken Burns riêng từng ô và không tăng thời gian chờ tạo cache trên Pi 2).
- Không thay đổi thuật toán lập kế hoạch bố cục ảnh (`server-layout-planner`) hay cơ chế tự động nhận diện USB.
- Không hỗ trợ video, GIF động hay âm thanh.

## Impact

- **Domain bị ảnh hưởng**: `product.tv-slideshow`, `product.media-server` và `product.settings-sync`.
- **Liên kết yêu cầu hiện có**: bổ sung cơ chế chuyển cảnh mượt và quản lý hiệu năng bên cạnh `REQ-TV-SLIDESHOW-005`, `REQ-TV-SLIDESHOW-010`, `REQ-TV-SLIDESHOW-011`, `REQ-MEDIA-SERVER-008` và `REQ-SETTINGS-SYNC-001`.
- **Tương thích ngược**: tệp cấu hình cũ chưa có trường chế độ hiệu năng tự động mặc định về *Cân bằng* mà không mất các thiết lập khác.
- **Bộ nhớ đệm Pi 2**: biến thể ảnh nền mờ làm tối sẵn sử dụng khoá lưu đệm riêng biệt để không xung đột với dữ liệu đệm cũ.

## Design

### Context

Qua kiểm tra mã nguồn và đặc thù phần cứng LG UN7350PTD (webOS 5.0 / Chromium 68), có 4 nguyên nhân gốc rễ khiến slideshow vẫn giật lag đúng lúc chuyển cảnh:

1. **Giải mã JPEG ngay khung hình đầu của chuyển cảnh**: `loadImage()` tải ảnh vào đối tượng `Image` tạm rồi lập tức gọi `releaseImageElement`, sau đó `populateStage()` tạo thẻ `<img>` mới toanh gắn vào DOM mà không gọi `img.decode()`. Trên Chromium 68, luồng chính/GPU bị khựng 300–600ms để giải mã ảnh và đẩy texture lên GPU ngay lúc hiệu ứng chuyển cảnh bắt đầu.
2. **Lệch khoá URL khi preload**: `preloadUpcoming()` gắn `?priority=low` trong khi `renderFrame()` không gắn `priority`, làm lệch URL trong HTTP cache của trình duyệt nên ảnh đã nạp trước vẫn bị tải lại khi hiển thị.
3. **Chồng chéo Ken Burns, chuyển cảnh và repaint lớp phủ**: hiệu ứng Ken Burns chạy song song trên cả ô khung cũ lẫn khung mới trong lúc cả tầng 1920×1080 đang trượt/phóng, đồng thời bộ đếm ngược `Còn Xs` mỗi giây và thanh tiến độ 60fps ép trình duyệt repaint giữa chuyển cảnh.
4. **Trộn alpha thừa cho ảnh nền mờ**: `.cell-bg-blur` hiện vẽ với `opacity: 0.45`, kích thước `112%` và `scale(1.06) translateZ(0)`, gây overdraw và alpha-blending không cần thiết trên GPU của TV.

### Decisions

#### 1. Double-buffering giải mã trước thực thụ trên tầng ẩn (`tv-app/src/transitions.ts`, `tv-app/src/main.ts`)
- **Chọn**: Dựng và giải mã (`img.decode()` kèm fallback an toàn và timeout 20 giây) khung kế tiếp trực tiếp bên trong tầng ẩn không hoạt động (`stage-layer prepared`, `opacity: 0`, `z-index: 0`) qua `prepareNext(spec, key)` ngay trong lúc đang xem khung hiện tại. Khi `render(spec, key)` khớp `preparedKey`, tái sử dụng thẳng các DOM node đã mount và đã giải mã mà không đổi `img.src` hay tải lại.
- **Loại bỏ**: Preload bằng đối tượng `new Image()` tạm rồi xoá đi với URL `?priority=low` lệch khoá.
- **Lý do**: Loại bỏ hoàn toàn cache miss ở HTTP cache trình duyệt và xoá bỏ độ khựng giải mã JPEG 300–600ms ở khung hình đầu tiên của chuyển cảnh.

#### 2. Tách pha Ken Burns khỏi chuyển cảnh & hủy nhanh khi bấm liên tiếp (`tv-app/src/transitions.ts`, `tv-app/public/styles.css`, `tv-app/src/overlay.ts`, `tv-app/src/main.ts`)
- **Chọn**: Giữ nguyên từng thẻ `<img>` riêng trong khung ghép (bảo toàn Ken Burns độc lập từng ô). Tạm dừng Ken Burns mặc định trong CSS (`.cell-fg.ken-burns-a/b { animation-play-state: paused }`) và chỉ cho chạy khi tầng có lớp `.kb-active`. Gỡ `.kb-active` khỏi khung cũ ngay khi bắt đầu chuyển cảnh, và chỉ gắn `.kb-active` vào khung mới sau khi chuyển cảnh hoàn tất (qua `transitionend` kèm timer dự phòng). Tạm hoãn cập nhật bộ đếm và dịch chuyển lớp phủ qua `InfoOverlayController.setTransitioning(true/false)` và chỉ bắt đầu chạy bộ đếm/thanh tiến độ sau khi chuyển cảnh kết thúc. Khi bấm Next/Prev bằng Remote lúc đang chuyển cảnh hoặc đang nạp, truyền `immediate: true` để hủy sạch lượt cũ và nhảy gọn bằng `cut` thay vì xếp hàng nhiều hiệu ứng.
- **Loại bỏ**: Gộp sẵn nhiều ảnh thành một ảnh tĩnh duy nhất trên Raspberry Pi 2 (làm mất Ken Burns riêng từng ô và làm chậm quá trình tạo cache nền).
- **Lý do**: Giữ nguyên chất lượng thị giác mà vẫn tránh được xung đột hoạt hoạ GPU và bão repaint trên Chromium 68.

#### 3. Nền mờ làm tối sẵn dạng đục ≤128px (`server/src/resizer.ts`, `tv-app/public/styles.css`)
- **Chọn**: Đặt `BLUR_MAX_PX = 128`, hậu tố khoá cache `:blur-v2`, định tuyến `variant === 'blur'` qua `ffmpeg` với bộ lọc `scale='min(128,iw)':'min(128,ih)':force_original_aspect_ratio=decrease,gblur=sigma=4,colorchannelmixer=rr=0.45:gg=0.45:bb=0.45` (chỉ fallback sang `vipsthumbnail` nếu `requestedBackend === 'vipsthumbnail'` hoặc `ffmpeg` lỗi). Trên TV vẽ `.cell-bg-blur` đục trực tiếp (`opacity: 1; top: 0; left: 0; width: 100%; height: 100%; transform: none;`) không trộn alpha.
- **Loại bỏ**: Trộn `opacity: 0.45` và phóng `112%` thời gian thực trên GPU TV.
- **Lý do**: Cho cảm giác tối dịu tương đương nhưng giảm fill-rate GPU và chi phí alpha-blending; khoá `:blur-v2` cách ly an toàn với cache cũ trên đĩa Pi.

#### 4. Chế độ hiệu năng & tinh chỉnh mặc định (`shared/types.ts`, `shared/settings-schema.ts`, `tv-app/src/ui-controls.ts`, `mobile-ui/public/index.html`, `mobile-ui/src/main.ts`)
- **Chọn**: Thêm `PerformanceMode = 'balanced' | 'ultra-smooth'`, mặc định `performanceMode: 'balanced'` và `transitionDurationSec: 0.9` (giữ `kenBurns: true`, `transitionType: 'random'`). Ở `ultra-smooth`, `buildFrameRenderSpec` ép `kenBurns: false` và chuyển mọi hiệu ứng khác `cut` sang `'fade'`; `InfoOverlayController.setUltraSmooth(true)` ẩn `#slide-progress` và ngừng cập nhật chữ `Còn Xs` mỗi giây. Bổ sung mục *Chế độ hiệu năng* trên cả bảng cài đặt TV lẫn trang `/config`.
- **Loại bỏ**: Tắt Ken Burns mặc định cho toàn bộ người dùng.
- **Lý do**: Đáp ứng mong muốn giữ mặc định sinh động nhưng vẫn có chế độ dự phòng siêu mượt chỉ với một lần bật cho TV yếu hoặc khung lưới 4 ảnh dày đặc.

#### 5. Bản đồ tệp (File Map)

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `PerformanceMode` và trường `performanceMode` trong `Settings` |
| `shared/settings-schema.ts` | Đặt mặc định `transitionDurationSec: 0.9`, `performanceMode: 'balanced'` và chuẩn hoá tương thích ngược |
| `server/src/resizer.ts` | Cập nhật `BLUR_MAX_PX = 128`, khoá cache `:blur-v2` và bộ lọc `ffmpeg` làm tối sẵn qua `colorchannelmixer` |
| `tv-app/src/ui-controls.ts` | Thêm dòng *Chế độ hiệu năng* và nhãn hiển thị (`Cân bằng`, `Siêu mượt`) |
| `mobile-ui/public/index.html` | Thêm trường chọn `#performanceMode` |
| `mobile-ui/src/main.ts` | Kết nối và đồng bộ `performanceMode` với `/api/settings` và SSE |
| `tv-app/src/transitions.ts` | `waitForImageDecoded` (`img.decode()`), `prepareNext(spec, key)`, tách pha `.kb-active`, hủy nhanh `immediate` và quy tắc `ultra-smooth` |
| `tv-app/public/styles.css` | Định nghĩa `.stage-layer.prepared`, cổng `.stage-layer.kb-active` cho Ken Burns và nền mờ đục `.cell-bg-blur` không overdraw `112%` |
| `tv-app/src/overlay.ts` | Thêm `setTransitioning(boolean)` hoãn repaint và `setUltraSmooth(boolean)` ẩn thanh tiến độ/đếm giây |
| `tv-app/src/main.ts` | Kết nối `prepareNext`, chờ `onTransitionComplete`, gọi `setTransitioning`/`setUltraSmooth` và truyền `immediate: true` khi bấm nhanh |
| `tests/shared/settings-schema.test.ts` | Kiểm thử mặc định `0.9s`, validate `performanceMode` và fallback cấu hình cũ |
| `tests/server/api-sync.test.ts` | Kiểm thử `PUT /api/settings` lưu/phát SSE `performanceMode` và `/config` chứa `#performanceMode` |
| `tests/server/cache-resizer.test.ts` | Kiểm thử biến thể nền mờ `≤128px` làm tối sẵn khoá `:blur-v2` và bỏ qua an toàn ảnh hỏng |
| `tests/tv/collage-playlist.test.ts` | Kiểm thử `ultra-smooth`, tái sử dụng DOM `prepareNext` + `decode()`, tách pha `.kb-active` và hủy nhanh `immediate` |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `setTransitioning`, `setUltraSmooth` và nhãn `formatSettingDisplay('performanceMode', ...)` |

### Risks & Trade-offs

- **Nhảy sang khung chưa chuẩn bị sẵn**: khi người dùng bấm lùi hoặc đột ngột đổi bố cục/thư mục, khung mới chưa có trong tầng ẩn nên vẫn cần chờ giải mã ngắn (được che dịu bằng pill đang tải có độ trễ).
- **Chế độ `ultra-smooth` ẩn chỉ báo động**: thanh tiến độ chạy liên tục và chữ `Còn Xs` được chủ động ẩn để triệt tiêu repaint 60fps/1Hz.
- **Kích thước cache nền mờ `:blur-v2`**: mỗi ảnh tốn thêm ~5–15KB trong `DiskLruCache` 512MB trên Pi 2 và tự động được LRU dọn khi đầy.

### Migration

- Tệp `settings.json` cũ chưa có trường `performanceMode` tự động chuẩn hoá về `'balanced'` mà không mất các thiết lập khác.
- Các bản cache nền mờ cũ được thay thế tự nhiên bằng khoá `:blur-v2` mới và sẽ tự động bị dọn theo chính sách LRU.

### Open Questions

- Không có.

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
