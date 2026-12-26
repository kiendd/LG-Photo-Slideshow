---
id: instant-background-preload
title: Tải nền đón đầu đa tầng cho Media Server và ứng dụng TV giúp chuyển cảnh tức thì
status: archived
classification: architectural
created: 2026-12-26
archived: 2026-12-26
domains: [media-server, tv-slideshow]
---

# Tải nền đón đầu đa tầng cho Media Server và ứng dụng TV giúp chuyển cảnh tức thì

## Why

Trong quá trình trình chiếu thực tế từ Raspberry Pi 2 (`1GB RAM`, `USB 2.0`), người dùng vẫn gặp tình trạng phải chờ nhãn *"Đang tải khung tiếp theo..."* dù thời lượng mỗi slide dài hơn thời gian tải. Nguyên nhân do 4 nút thắt:

1. Bộ làm nóng bộ đệm trên Media Server chỉ xử lý theo hồ sơ mặc định và thứ tự riêng, không đón đầu đúng danh sách khung sắp chiếu cùng kích thước ô thực tế của từng thiết bị TV đang kết nối.
2. Ứng dụng TV gốc chỉ tải trước đúng `1` khung toàn màn hình, chưa dự báo tải trước ô ảnh kế tiếp khi bật chế độ đổi từng ô, và chưa gắn mức ưu tiên thấp cho yêu cầu tải nền.
3. Trên TV gốc chưa có bộ đệm nhớ tạm cho các khung vừa xem (bấm lùi phải tải và giải mã lại) và các ô trong cùng khung ghép tải tuần tự.
4. Ứng dụng TV Web mới chuẩn bị trước `1` khung kế tiếp.

## What Changes

- Cải thiện bộ làm nóng bộ đệm trên Media Server để ưu tiên xử lý đúng danh sách khung sắp chiếu (ít nhất `10` khung kế tiếp) cùng đúng độ phân giải ô thực tế của từng thiết bị TV đang hoạt động, vẫn giữ giới hạn tài nguyên cho Raspberry Pi 2 và nhường ưu tiên cao cho yêu cầu bấm tay.
- Mở rộng tải nền trên ứng dụng TV gốc (và Simulator macOS) lên `2–3` khung kế tiếp ở mức ưu tiên thấp, dự báo tải trước ô ảnh kế tiếp cho chế độ đổi từng ô, và giữ bộ đệm nhớ tạm có giới hạn an toàn cho các khung sắp tới cùng `1–2` khung vừa xem.
- Mở rộng tải nền nhẹ trên ứng dụng TV Web lên `2–3` khung sắp tới để làm nóng bộ đệm trình duyệt và bộ đệm đĩa máy chủ mà vẫn giữ tối đa `2` tầng khung giải mã trong cây hiển thị.

## Scope

### In scope

- Chiến lược tải nền đón đầu đa tầng tự động hoàn toàn trên Media Server, ứng dụng TV gốc (kèm Simulator macOS) và ứng dụng TV Web dự phòng.
- Dự báo tải trước cho cả chế độ đổi cả khung lẫn đổi từng ô khung ghép.
- Bộ đệm nhớ tạm có giới hạn cứng an toàn cho TV LG webOS 5.0.

### Out of scope

- Không bổ sung thêm tuỳ chọn cấu hình mức độ tải trước trong giao diện người dùng (hệ thống tự động cân bằng ở mức an toàn).
- Không tải trước hàng loạt đoạn video chuyển động Live Photo vào bộ nhớ TV.
- Không tăng mức xử lý đồng thời resize ảnh trên Raspberry Pi 2 vượt quá giới hạn an toàn hiện hành (`1` tác vụ tại một thời điểm).

## Impact

- Code dự kiến chạm tới: `server/`, `tv-native/`, `tv-app/`.
- Kiểm thử dự kiến: `tests/server/`, `tests/tv/`, `tv-native/tests/core_tests.cpp`.
- Tài liệu: cập nhật đồng bộ yêu cầu trên hai miền `product.media-server` và `product.tv-slideshow`.

## Design

### Context

Trên Raspberry Pi 2 (`1GB RAM`, `USB 2.0`), thao tác resize ảnh có độ trễ đáng kể nếu cache miss. Hiện tại `CachePrewarmer` chỉ làm nóng hồ sơ `default` theo thứ tự tự xáo trộn riêng, còn TV Native chỉ tải trước `1` khung (không dự báo ô ảnh của chế độ đổi từng ô, chưa gắn `?priority=low`, và bỏ mất khung vừa xem khỏi bộ đệm), trong khi TV Web chỉ chuẩn bị `1` khung kế tiếp. Giải pháp cần tăng tốc chuyển cảnh gần như tức thì nhưng giữ chặt `maxConcurrency = 1` trên Pi 2, `<= 2` tầng khung DOM trên Chromium 68, và bộ đệm RAM có giới hạn cứng trên TV LG webOS 5.0.

### Decisions

1. **Làm nóng bộ đệm bám đúng thứ tự khung từng thiết bị trên Pi 2 (`REQ-MEDIA-SERVER-023`)**:
   - *Chọn*: Bổ sung `setDevicePlan(deviceId, frames, needBlur)` và `hintActivePhoto(photoId)` vào `CachePrewarmer`, nối trực tiếp từ `/api/slides` và `/api/image/:id` (`priority=high`) trong `server/src/app.ts`. `runPass()` ưu tiên prewarm theo vòng tròn (round-robin) `15` khung kế tiếp của tối đa `8` thiết bị gần nhất ở đúng `cellMaxResolution` trước khi quét phần còn lại (fallback về hồ sơ mặc định khi chưa có thiết bị nào kết nối). Giữ nguyên `maxConcurrency = 1` và nhường ưu tiên cao cho yêu cầu bấm tay.
   - *Loại*: Tăng `maxConcurrency` lên `2–4` trên Pi 2 (dễ tranh CPU/RAM và làm treo server khi giải mã ảnh lớn).

2. **Tải trước `3` khung + dự báo đổi từng ô + bộ đệm LRU `5` khung trên TV Native (`REQ-TV-SLIDESHOW-055`)**:
   - *Chọn*: Thêm `peekNextStep` / tiêu thụ state đã peek vào `CollageSwapPlanner` để không làm lệch vòng lặp chọn ô. Mở rộng hàng đợi `ImageLoader` lên `6` job, gắn `&priority=low` cho preload nền, nâng `completed_` thành LRU `5` khung (giữ `3` khung sắp tới + `2` khung vừa xem khi bấm `←`), bảo vệ `priorityKey_` khỏi bị đẩy mất, và chỉ song song hoá tối đa `2` ô ảnh cùng lúc (giữ `analyzeFocalPoint` tuần tự nếu không thread-safe).
   - *Loại*: Đệm `10+` khung hoặc tải trước toàn bộ Live Photo vào RAM (nguy cơ tràn bộ nhớ trên LG webOS 5.0).

3. **Tải trước HTTP nhẹ `2–3` khung trên TV Web giữ nguyên `<= 2` tầng DOM (`REQ-TV-SLIDESHOW-056`)**:
   - *Chọn*: Thêm `peekNextStep` vào `tv-app/src/collage.ts`, thêm hàng đợi `prefetchImageUrls` (`maxConcurrent = 3`, dedupe 48 URL gần nhất, giải phóng ngay đối tượng `Image` sau `onload`/`onerror`) trong `tv-app/src/transitions.ts`, và gọi từ `prepareUpcoming()` cho ô dự báo + khung `+2`, `+3` với `?priority=low` trong khi giữ `+1` ở off-screen stage.
   - *Loại*: Dựng sẵn nhiều `<div>` stage ẩn trong DOM (làm nặng bộ nhớ Chromium 68).

### Risks & Trade-offs

- **Đua bộ nhớ trên TV LG 5.0 khi để `5` khung `4K`**: Đã được giảm nhẹ nhờ server tối ưu kích thước ô (`960`/`1280px` cho khung ghép) và chỉ giữ tối đa `5` mục trong LRU (đủ cho `3` khung tới + `2` khung lùi).
- **Nhiều thiết bị kết nối cùng lúc**: Giới hạn theo dõi tối đa `8` thiết bị gần nhất và duyệt xen kẽ round-robin theo offset.

### Migration

Không yêu cầu migrate dữ liệu hay API. Tương thích ngược hoàn toàn với các TV/client cũ không gửi `?priority=low`.

### Open Questions

Không có.

## Outcome

### Shipped

Cơ chế tải nền đón đầu đa tầng trên Pi Media Server (`15` khung sắp chiếu đúng cỡ ô từng thiết bị), TV gốc / Simulator (dự báo đổi ô + tải trước `3` khung + LRU `5` khung + tải song song giới hạn `2` ô), và TV Web (prefetch `2–3` khung không tăng tầng DOM).

### Requirements merged

- `REQ-MEDIA-SERVER-023` → `product.media-server`
- `REQ-TV-SLIDESHOW-055` → `product.tv-slideshow`
- `REQ-TV-SLIDESHOW-056` → `product.tv-slideshow`

### Deviations from plan

Không có.

### Commits

- `4d35214`
- `ae29f55`
- `b02b047`
- `90e4ea2`
- `07f8237`
- `52a56cc`

### Follow-ups

- Cập nhật Pi và cài lại IPK mới để tận hưởng chuyển cảnh tức thì (owner: user).
