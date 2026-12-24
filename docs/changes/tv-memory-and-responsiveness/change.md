---
id: tv-memory-and-responsiveness
title: Tối ưu quản lý bộ nhớ và độ nhạy điều khiển trên TV LG webOS
status: in-progress
classification: architectural
created: 2026-12-24
domains: [media-server, tv-slideshow]
---

# Tối ưu quản lý bộ nhớ và độ nhạy điều khiển trên TV LG webOS

## Why

Trên TV LG UN7350PTD (webOS 5.0 / Chromium 68), việc làm mờ ảnh độ phân giải cao trực tiếp trên TV, tải ảnh kích thước lớn cho từng ô ghép nhỏ, không giải phóng triệt để bộ nhớ ảnh đã ẩn và để chuyển động chạy nền khi mở menu gây giật lag rõ rệt và làm chậm phản hồi phím Remote.

## What Changes

Bổ sung 6 yêu cầu mới trên hai domain:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-007` và `REQ-MEDIA-SERVER-008` về cung cấp ảnh kích thước ô ghép (`960px`, `1280px`) và biến thể ảnh nền mờ siêu nhẹ (`≤160px`) tạo sẵn, lưu đệm từ server.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-010` đến `REQ-TV-SLIDESHOW-013` về chọn đúng độ phân giải ô ghép và ảnh nền mờ từ server, giải phóng chủ động bộ nhớ ảnh, tạm dừng hiệu ứng nền khi mở menu và điều hướng Remote 2 chiều mượt hơn.

## Scope

### In scope

- Mở rộng Media Server cung cấp thêm mức độ phân giải tối ưu cho ô ghép (`960px`, `1280px`) và biến thể ảnh nền mờ siêu nhẹ (`≤160px`) lưu trong bộ nhớ đệm đĩa.
- TV Slideshow yêu cầu đúng kích thước ảnh theo số ô ghép hiện hành và sử dụng trực tiếp ảnh nền mờ tạo sẵn từ server cho chế độ *Fit nền mờ*.
- Giải phóng chủ động tài nguyên ảnh của khung đã ẩn sau chuyển cảnh và ảnh preload đã dùng xong; không giữ quá 2 khung hoạt động trong bộ nhớ hiển thị.
- Tự động tạm dừng chuyển cảnh, chuyển động Ken Burns và bộ đếm thời gian ngay khi mở Thanh điều khiển nhanh, Bảng Cài đặt, Mã QR hoặc hộp thoại thoát; tự khôi phục khi đóng nếu trước đó không tạm dừng thủ công.
- Điều hướng Remote đúng hai chiều (hàng và cột) trong bảng cài đặt dạng lưới, hiển thị khung tiêu điểm rõ ràng và cập nhật đồng hồ/đếm ngược không dựng lại toàn bộ lớp phủ mỗi giây.

### Out of scope

- Không thay đổi giao thức đồng bộ SSE hay giao diện web cấu hình trên điện thoại (`/config`).
- Không loại bỏ chế độ *Fit nền mờ* hoặc hiệu ứng *Ken Burns*.
- Không thay đổi các bố cục ghép ảnh hay cấu trúc đóng gói `.ipk`.

## Impact

- **Domain bị ảnh hưởng**: `product.media-server` và `product.tv-slideshow`.
- **Liên kết yêu cầu hiện có**: mở rộng hành vi cho `REQ-MEDIA-SERVER-004`, `REQ-TV-SLIDESHOW-002`, `REQ-TV-SLIDESHOW-004`, `REQ-TV-SLIDESHOW-005` và `REQ-TV-SLIDESHOW-007`.
- **Tài nguyên**: bộ nhớ đệm đĩa trên Raspberry Pi thêm biến thể nền mờ kích thước rất nhỏ (khoảng vài KB mỗi ảnh); TV LG UN7350PTD giảm mạnh bộ nhớ giải mã ảnh và tải GPU khi trình chiếu và khi thao tác Remote.

## Design

### Context

- **LG UN7350PTD (webOS 5.0 / Chromium 68)**: GPU tích hợp yếu và WebAppManager siết RAM chặt. Chạy CSS `filter: blur(24px)` thời gian thực trên nhiều ảnh Full HD 1920px đồng thời khi ghép 2–4 ảnh làm nghẽn GPU, tụt FPS và chậm nhận phím Remote.
- **Raspberry Pi 2 (ARMv7, 1GB RAM)**: phù hợp tạo sẵn các bản ảnh vừa ô ghép (`960px`/`1280px`) và biến thể ảnh nền mờ siêu nhẹ (`≤160px`, khoảng 2–4KB mỗi ảnh) để lưu trong disk LRU cache.

### Decisions

#### 1. Mức độ phân giải ô ghép (`960px`, `1280px`) & biến thể nền mờ tạo sẵn từ server (`?variant=blur`, `≤160px`)
- **Chọn**: Mở rộng `ImageResizer` và `GET /api/image/:id` hỗ trợ `max=960|1280|1920|3840` và `variant=blur` (`160px` qua `ffmpeg` kèm `gblur=sigma=4`, hoặc `96px` qua `vipsthumbnail`, lưu cache riêng biệt ~3KB/ảnh). TV hiển thị ảnh nền mờ kéo giãn tự nhiên mà không dùng CSS `filter: blur()`.
- **Loại bỏ**: CSS `filter: blur(24px)` thời gian thực trên GPU TV; đổi mặc định sang nền đen.
- **Lý do**: Giảm >90% tải GPU và giảm 4–16× bộ nhớ giải mã RGBA trên TV mà vẫn giữ trọn thẩm mỹ chế độ *Fit nền mờ*.

#### 2. Giải phóng chủ động bitmap ảnh & bỏ `will-change` ghim cố định
- **Chọn**: Gán 1×1 transparent GIF vào `img.src` trước khi gỡ khỏi DOM (`releaseImageElement`), thu hồi mảng `preloaded` ngay khi lượt preload mới chạy hoặc khung đã hiển thị, và chỉ gắn lớp `.is-transitioning` (`will-change: transform, opacity`) trong lúc đang chạy chuyển cảnh.
- **Loại bỏ**: Chỉ gọi `removeAttribute('src')` và ghim `will-change` cố định trên mọi tầng.
- **Lý do**: Giúp Chromium 68 giải phóng bitmap/VRAM nhanh, ngăn phình bộ nhớ khi chiếu hàng giờ.

#### 3. Tách `manualPaused` và `menuPaused` để nhường GPU/CPU cho Remote TV
- **Chọn**: Khi mở Thanh điều khiển, Bảng Cài đặt, Mã QR hoặc hộp thoại thoát, gắn lớp `.menu-open` (`animation-play-state: paused !important`) và đóng băng bộ đếm/thanh tiến độ. Khi đóng menu, chỉ tiếp tục nếu người dùng không bấm tạm dừng thủ công (`!manualPaused`).
- **Loại bỏ**: Giữ Ken Burns và chuyển cảnh chạy nền phía sau menu.
- **Lý do**: Loại bỏ tranh chấp CPU/GPU giúp phím Remote phản hồi tức thì.

#### 4. Điều hướng Remote 2 chiều theo toạ độ & cập nhật overlay không dựng lại DOM
- **Chọn**: `moveFocus2D(container, direction)` tính khoảng cách tâm theo `getBoundingClientRect()` (tự hoạt động với cả lưới 2 cột và thanh ngang), tăng rõ khung focus và tái sử dụng cố định node DOM `clockEl`/`metaEl` trong `InfoOverlayController` (chỉ cập nhật `.textContent` khi chuỗi đổi).
- **Loại bỏ**: Duyệt tuyến tính 1 chiều và gọi `innerHTML = ''` mỗi giây.
- **Lý do**: Điều hướng trực quan bằng D-pad trong bảng cài đặt 2 cột và bỏ chi phí tạo DOM/GC mỗi giây.

#### 5. Bản đồ tệp (File Map)

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `ImageResolution = 960 \| 1280 \| 1920 \| 3840`, `ImageVariant = 'photo' \| 'blur'` |
| `server/src/resizer.ts` | Hỗ trợ resize `960`/`1280`/`1920`/`3840` và biến thể `blur` (`≤160px`) |
| `server/src/app.ts` | Đọc tham số `?max=960\|1280\|1920\|3840&variant=blur` trên `GET /api/image/:id` |
| `tv-app/src/api.ts` | Mở rộng `getImageUrl(photoId, maxRes, priority?, variant?)` |
| `tv-app/src/transitions.ts` | Thêm `resolveCellMaxResolution`, `blurSrc`, `releaseImageElement` (1×1 GIF), giải phóng preload & gắn `is-transitioning` động |
| `tv-app/public/styles.css` | Bỏ `filter: blur(24px)`, chỉ bật `will-change` khi `.is-transitioning`, thêm `.menu-open` dừng Ken Burns và viền focus rõ |
| `tv-app/src/remote.ts` | Tách hành động `focus-up`/`focus-down`/`focus-left`/`focus-right` và thêm `moveFocus2D` |
| `tv-app/src/overlay.ts` | Tái sử dụng node DOM `clockEl`/`metaEl`, chỉ cập nhật `.textContent` khi thay đổi |
| `tv-app/src/main.ts` | Tách `manualPaused` / `menuPaused`, gắn `.menu-open`, nối `moveFocus2D` |
| `tests/server/cache-resizer.test.ts` | Kiểm thử resize `960`/`1280`, biến thể `blur` (`≤160px`) và xử lý ảnh hỏng |
| `tests/server/api-sync.test.ts` | Kiểm thử HTTP `/api/image/:id?max=960` và `?variant=blur` |
| `tests/tv/collage-playlist.test.ts` | Kiểm thử `resolveCellMaxResolution`, `blurSrc` và giải phóng bitmap 1×1 GIF |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `moveFocus2D`, tái sử dụng DOM của overlay và tách `menuPaused`/`manualPaused` |
| `tests/packaging/ipk-chrome68.test.ts` | Xác nhận `dist/tv-app/styles.css` không còn `filter: blur(` |

### Risks & Trade-offs

- **Tăng nhẹ dung lượng disk cache**: mỗi ảnh phát sinh thêm khoảng 2–4KB cho biến thể `blur`, không đáng kể so với hạn mức `512MB`.
- **Khác biệt nhẹ độ mịn giữa `vipsthumbnail` và `ffmpeg`**: `vipsthumbnail` tạo bản `96px` mềm tự nhiên khi TV kéo giãn; `ffmpeg` thêm `gblur=sigma=4` ở `160px`. Cả hai đều nhẹ GPU TV như nhau.

### Migration

- Không cần di trú dữ liệu; các bản cache mới mang hậu tố `:photo`/`:blur` và các mục cũ tự dọn theo chính sách LRU.

### Open Questions

- Kiểm chứng trực tiếp độ mượt phản hồi Remote và mức FPS trên TV LG UN7350PTD sau khi cài lại gói `.ipk` mới.

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
