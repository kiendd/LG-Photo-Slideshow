---
id: server-layout-planner
title: Lập kế hoạch bố cục ghép ảnh thông minh trên Media Server
status: implemented
classification: architectural
created: 2026-12-24
domains: [media-server, tv-slideshow]
---

# Lập kế hoạch bố cục ghép ảnh thông minh trên Media Server

## Why

Logic ghép ảnh tham lam hiện tại trên TV chỉ xét các ảnh đứng liền kề và phân loại thô dọc/ngang, chưa khớp tỷ lệ thực (`width/height`) với hình dáng từng ô ghép trên khung 16:9 và không nhóm ảnh cùng album hoặc gần ngày chụp. Kết quả là nhiều khung hình bị thừa viền trống, cắt lệch tỷ lệ hoặc ghép các ảnh không liên quan với nhau.

## What Changes

Bổ sung 5 yêu cầu mới trên hai domain:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-009` đến `REQ-MEDIA-SERVER-011` về lập kế hoạch bố cục khớp tỷ lệ thực với từng ô ghép, ưu tiên gom ảnh cùng album/ngày chụp và cung cấp điểm truy vấn danh sách khung kèm độ phân giải đề xuất.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-014` và `REQ-TV-SLIDESHOW-015` về trình chiếu trực tiếp theo danh sách khung từ server và tự cập nhật khi thư viện hoặc cấu hình thay đổi.

## Scope

### In scope

- Bộ lập kế hoạch bố cục trên Media Server phân tích tỷ lệ thực sau xoay EXIF, tên album và ngày chụp để phân bổ ảnh vào các bố cục `single`, `pair`, `trio-cols`, `trio` (1 lớn trái + 2 nhỏ phải) và `grid4` (2×2) khớp hình dáng ô.
- Chế độ *Smart Auto* ưu tiên ghép các ảnh cùng album hoặc gần ngày chụp vào chung khung và đảm bảo không bỏ sót ảnh nào trong một vòng chiếu.
- Chế độ thủ công (`single`, `pair`, `trio`, `grid4`, `mix`) giữ đúng bố cục đã chọn nhưng sắp xếp ảnh vào vị trí ô khớp tỷ lệ nhất.
- Điểm truy vấn danh sách khung đã lập bố cục kèm độ phân giải đề xuất cho từng ô, tự tính lại khi thư viện ảnh hoặc cấu hình liên quan thay đổi.
- Ứng dụng TV tiêu thụ trực tiếp danh sách khung từ server, giữ lịch sử bấm lùi đúng tổ hợp ảnh và tự làm mới trong vòng 2 giây khi nhận thông báo thay đổi.

### Out of scope

- Không nhận diện khuôn mặt hay phân tích nội dung ảnh bằng AI/ML (vượt quá tài nguyên Raspberry Pi 2).
- Không thay đổi cấu trúc đóng gói `.ipk` hay bổ sung chế độ bố cục mới trên giao diện điện thoại.

## Impact

- **Domain bị ảnh hưởng**: `product.media-server` và `product.tv-slideshow`.
- **Liên kết yêu cầu hiện có**: mở rộng hành vi cho `REQ-TV-SLIDESHOW-003`, `REQ-TV-SLIDESHOW-006`, `REQ-MEDIA-SERVER-006` và phối hợp chặt với `REQ-TV-SLIDESHOW-010` của change `tv-memory-and-responsiveness`.

## Design

### Context

- **Media Server trên Raspberry Pi** nắm toàn bộ kho ảnh kèm kích thước `width/height` sau xoay EXIF, `album` và `takenAt`. Chuyển thuật toán lập kế hoạch bố cục từ TV về server giúp phân tích toàn cục (ghép ảnh không bị giới hạn ở 2–3 ảnh đứng cạnh nhau), giảm tính toán trên TV và giúp `CachePrewarmer` tạo đúng độ phân giải ô theo thứ tự chiếu thực tế.

### Decisions

#### 1. Bộ lập kế hoạch bố cục theo tỷ lệ ô 16:9 + gom nhóm album/ngày chụp (`server/src/layout-planner.ts`)
- **Chọn**: Chấm điểm độ lệch tỷ lệ `|ln(photoAspect / slotAspect)|` cho từng hình dáng ô trên khung 16:9 (`single: 1.78`, `pair: 0.89`, `trio-cols: 0.59`, `trio: [0.95, 1.48, 1.48]`, `grid4: 1.78`). Ở *Smart Auto*, tách ảnh panorama (`aspect ≥ 1.9`) chiếu đơn; ưu tiên ghép ảnh cùng `album` và gần `takenAt` vào `pair` (2 ảnh dọc chuẩn `3:4`/`2:3`), `trio-cols` (3 ảnh dọc cao `≤ 0.68`), `trio` 1+2 (1 dọc/vuông trái + 2 ngang phải), hoặc `grid4` (4 ảnh ngang). Ở chế độ thủ công, giữ đúng bố cục đã chọn nhưng sắp xếp lại ảnh vào ô khớp tỷ lệ nhất. Đảm bảo mỗi ảnh xuất hiện đúng 1 lần trong 1 vòng chiếu.
- **Loại bỏ**: Ghép tham lam ảnh liền kề trên TV; AI/ML nhận diện khuôn mặt (vượt tài nguyên Raspberry Pi 2).
- **Lý do**: Xử lý toàn bộ kho ảnh trong vài mili-giây trên Pi 2, bố cục hài hoà kiểu tạp chí và giảm tối đa viền trống/cắt lệch.

#### 2. Endpoint `GET /api/slides` có memoize + tích hợp `CachePrewarmer`
- **Chọn**: Thêm `GET /api/slides` trả về `{ frames: PlannedSlideFrame[], totalPhotos, revision, status }` (memoize theo revision thư viện + cấu hình lọc/sắp xếp/bố cục; hỗ trợ `?reshuffle=1` khi lặp vòng mới ở chế độ `random`). Cập nhật `CachePrewarmer` duyệt đúng danh sách `frames` để tạo trước ảnh theo đúng `cellMaxResolution` (`960`/`1280`/`1920`/`3840`) và biến thể `blur` (khi đang bật `fit-blur`).
- **Loại bỏ**: Chỉ trả `/api/photos` phẳng để TV tự ghép và prewarmer tạo sai kích thước ô.
- **Lý do**: Đồng bộ tuyệt đối giữa thứ tự trình chiếu, độ phân giải ô và cache đĩa trên Pi 2.

#### 3. TV App tiêu thụ trực tiếp `GET /api/slides` và giữ lịch sử `FrameHistory`
- **Chọn**: Thêm `TvApiClient.getSlides(reshuffle?)`, cập nhật `SlideshowApp` trình chiếu trực tiếp mảng `PlannedSlideFrame[]`, lặp vô hạn (gọi `?reshuffle=1` khi lặp ở chế độ `random`), giữ nguyên `FrameHistory` bấm lùi đúng tổ hợp và tự làm mới khi nhận `library:updated` hoặc đổi `folders`/`includeSubfolders`/`sortOrder`/`layoutMode`. Giữ `collage.ts` làm fallback tương thích.
- **Loại bỏ**: Xoá bỏ hoàn toàn `collage.ts`.
- **Lý do**: Giảm tải CPU TV, phản hồi cập nhật dưới 2 giây và bảo toàn tương thích ngược.

#### 4. Bản đồ tệp (File Map)

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `PlannedSlideFrame` (`layout`, `photos`, `cellMaxResolution`) |
| `server/src/layout-planner.ts` | Thuật toán lập kế hoạch khung khớp tỷ lệ ô, gom album/ngày chụp, tối ưu vị trí ô và gắn `cellMaxResolution` |
| `server/src/app.ts` | Thêm endpoint `GET /api/slides` có memoize và hỗ trợ `?reshuffle=1` |
| `server/src/prewarmer.ts` | Tối ưu cache nền theo đúng `PlannedSlideFrame[]`, đúng `cellMaxResolution` và biến thể `blur` khi ở `fit-blur` |
| `tv-app/src/api.ts` | Thêm `getSlides(reshuffle?: boolean)` |
| `tv-app/src/transitions.ts` | Ưu tiên sử dụng `cellMaxResolution` từ `PlannedSlideFrame` nếu có |
| `tv-app/src/main.ts` | Trình chiếu trực tiếp theo `PlannedSlideFrame[]`, lặp vô hạn, giữ `FrameHistory`, tự làm mới khi đổi cấu hình/thư viện |
| `tests/server/layout-planner.test.ts` | Kiểm thử panorama, `pair`, `trio-cols`, `trio 1+2`, `grid4`, gom album/ngày chụp, tối ưu ô thủ công và bảo toàn đủ ảnh |
| `tests/server/api-sync.test.ts` | Kiểm thử `GET /api/slides` và tính lại khi đổi cấu hình/thư viện |
| `tests/server/cache-resizer.test.ts` | Kiểm thử `CachePrewarmer` tạo đúng độ phân giải ô và biến thể `blur` |
| `tests/tv/collage-playlist.test.ts` | Kiểm thử render spec ưu tiên `cellMaxResolution` từ `PlannedSlideFrame` |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử `TvApiClient.getSlides()` |

### Risks & Trade-offs

- **Không có AI nhận diện khuôn mặt**: khi người dùng bật `Fill (cắt vừa)`, ảnh vẫn có thể bị cắt sát mép nếu khác tỷ lệ; giảm thiểu bằng việc gán ảnh vào ô lệch tỷ lệ ít nhất và đặt mặc định *Fit nền mờ*.

### Migration

- Không cần di trú dữ liệu; endpoint `/api/photos` cũ được giữ nguyên để tương thích ngược.

### Open Questions

- Không có.

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
