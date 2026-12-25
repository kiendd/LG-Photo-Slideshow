---
id: live-photo-transitions-music
title: Hỗ trợ ảnh động Apple Live Photo, mở rộng hiệu ứng chuyển cảnh và nhạc nền MP3
status: implemented
classification: architectural
created: 2026-12-25
domains: [media-server, tv-slideshow, settings-sync]
---

# Hỗ trợ ảnh động Apple Live Photo, mở rộng hiệu ứng chuyển cảnh và nhạc nền MP3

## Why

Trải nghiệm trình chiếu hiện tại trên TV LG UN7350PTD còn ba khoảng trống rõ rệt trong nhu cầu xem ảnh gia đình hằng ngày:

- Ảnh chép về từ Apple iCloud Photo thường kèm tệp `.MOV` của tính năng Live Photo nhưng hiện bị bỏ qua hoàn toàn, làm mất đi các khoảnh khắc chuyển động tự nhiên.
- Hệ thống mới có 4 kiểu chuyển cảnh hoạt hoạ (*Fade*, *Slide*, *Push*, *Cross-Zoom*), dễ gây đơn điệu khi trình chiếu kéo dài.
- Người dùng chép tệp nhạc `.mp3` vào USB nhưng chưa thể phát nhạc nền đồng hành cùng slideshow.

## What Changes

Bổ sung 7 yêu cầu mới trên cả 3 miền sản phẩm (đồng thời nới lỏng giới hạn ngoài phạm vi trước đó đối với tệp `.MOV` của Apple Live Photo và tệp nhạc nền `.MP3`):

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-016` về nhận diện, ghép cặp và phục vụ dữ liệu chuyển động Apple Live Photo (`.MOV` ≤ 5 giây), `REQ-MEDIA-SERVER-017` về quét và phục vụ luồng nhạc nền `.MP3` chỉ đọc từ USB (ưu tiên thư mục `music/` nếu có), và `REQ-MEDIA-SERVER-018` về quy hoạch thư mục thông minh `photo/` và `music/` có tương thích ngược.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-029` về phát chuyển động không tiếng cho Live Photo rồi dừng ở ảnh tĩnh sắc nét, `REQ-TV-SLIDESHOW-030` về mở rộng kho hiệu ứng chuyển cảnh lên 14 kiểu điện ảnh và hình học, và `REQ-TV-SLIDESHOW-031` về phát nhạc nền `.MP3` tự động lặp vòng kèm điều khiển nhanh trên TV.
- **Settings & Sync (`product.settings-sync`)**: thêm `REQ-SETTINGS-SYNC-007` về lưu trữ bền vững và đồng bộ hai chiều các tuỳ chọn Live Photo, hiệu ứng chuyển cảnh mở rộng và nhạc nền `.MP3`.

## Scope

### In scope

- Tự động ghép cặp ảnh động Apple Live Photo (`.MOV` cùng tên gốc trong cùng thư mục với ảnh tĩnh, thời lượng ≤ 5 giây) ở chế độ chỉ đọc trên USB; phát chuyển động không tiếng một lần khi khung ảnh xuất hiện rồi dừng mượt ở ảnh tĩnh sắc nét (có tuỳ chọn bật/tắt).
- Mở rộng bộ hiệu ứng chuyển cảnh thêm 10 hiệu ứng điện ảnh và hình học (*Fade qua đen*, *Trượt dọc*, *Quét ngang*, *Quét chéo*, *Mở rèm hai bên*, *Vòng tròn Iris*, *Rèm sáo*, *Lật 3D*, *Xoay khối 3D*, *Mờ chuyển tiếp*), nâng tổng số lên 14 hiệu ứng hoạt hoạ (cùng *Cut* và *Random* xoay vòng toàn bộ), hỗ trợ cả ứng dụng TV gốc (60fps) lẫn bản Web dự phòng.
- Tự động quét mọi tệp `.mp3` hợp lệ trên USB (chế độ chỉ đọc, bỏ qua tệp ẩn/hệ thống), tự phát ngẫu nhiên lặp vô hạn ở âm lượng mặc định vừa phải (`40%`), hỗ trợ bật/tắt, chỉnh âm lượng, đổi chế độ thứ tự và chuyển bài trên thanh điều khiển nhanh của TV cùng trang cấu hình `/config` đồng bộ hai chiều trong vòng 2 giây.
- Ưu tiên quy hoạch thư mục thông minh trên USB (không phân biệt hoa/thường): nếu có `music/` thì chỉ quét `.mp3` trong `music/` và loại trừ hoàn toàn `music/` khỏi thư viện ảnh (tránh lọt `cover.jpg` và album rỗng); nếu có `photo/` (hoặc `photos/`) chứa ảnh và không có ảnh nằm rời ngoài gốc thì lấy làm gốc thư viện ảnh cho tên album gọn gàng; vẫn tương thích ngược quét tự do khi USB không chia thư mục.

### Out of scope

- Không phát video `.MOV` quay dài hơn 5 giây, tệp `.MOV` độc lập không có ảnh tĩnh cùng tên, hay các định dạng video khác (`.MP4`, `.MKV`, `.GIF`).
- Không phát âm thanh gốc bên trong tệp Live Photo `.MOV` để tránh chồng lấn với nhạc nền `.MP3`.
- Không hỗ trợ định dạng âm thanh ngoài `.MP3` (`.FLAC`, `.WAV`, `.M4A`) và không xây dựng trình quản lý playlist hay chọn từng bài thủ công.
- Không chỉnh sửa, đổi tên hay xoá tệp `.MOV` hoặc `.MP3` trên USB.
- Không bổ sung bảng Cài đặt đầy đủ toàn bộ tuỳ chọn ngay trên app TV Native trong thay đổi này (sẽ tách thành một đề xuất riêng sau; trong thay đổi này vẫn giữ thanh điều khiển nhanh có nút điều khiển nhạc nền và mã QR mở `/config`).

## Impact

- **Media Server (`product.media-server`)**: bổ sung quy hoạch thư mục thông minh `photo/` và `music/` có tương thích ngược, quét ghép cặp tệp `.MOV` ≤ 5 giây, trích xuất và lưu đệm dữ liệu chuyển động trong giới hạn RAM/cache của Raspberry Pi 2, và quét/phục vụ danh sách cùng luồng nhạc `.MP3`.
- **TV Slideshow (`product.tv-slideshow`)**: cập nhật cả ứng dụng TV gốc (ARMv7) lẫn bản Web dự phòng (Chromium 68) để phát Live Photo, kết xuất 14 hiệu ứng chuyển cảnh hoạt hoạ và phát/điều khiển nhạc nền `.MP3`.
- **Settings & Sync (`product.settings-sync`)**: mở rộng lược đồ cấu hình tương thích ngược (`livePhotoEnabled`, danh sách kiểu chuyển cảnh mới, nhóm cấu hình nhạc nền `music`) và giao diện `/config`.

## Design

### Context

Hệ thống chạy trên **Raspberry Pi 2** (ARMv7 32-bit, 1GB RAM, USB 2.0, có sẵn `ffmpeg`) phục vụ ảnh, ảnh động Live Photo và nhạc nền ở chế độ chỉ đọc qua mạng LAN cho **TV LG UN7350PTD** chưa root (webOS 5.0, firmware `04.64`). Phía TV tồn tại song song hai bản:

- **Ứng dụng Native ARMv7 (`tv-native/`)**: C++17 / SDL2 / OpenGL ES 2.0 kết xuất 60fps, giữ nguyên kiến trúc tối giản thư viện động (chỉ link `libSDL2-2.0.so.0` đóng gói kèm + thư viện hệ thống `GLESv2`/`EGL`/`m`/`dl`/`pthread`/`libc`, không link `libavcodec`/`libmpg123`/`SDL2_mixer` để tránh lệch `.so` trên webOS 5.0).
- **Bản Web dự phòng (`tv-app/`)**: tương thích Chromium 68 (`IIFE`, không `type="module"`, không `?.`/`??`, không `filter: blur(`, không `backdrop-filter`).

### Decisions

1. **Quy hoạch thư mục thông minh `photo/` + `music/`**
   - **Chọn**: Nếu tồn tại thư mục `music/` (không phân biệt hoa/thường) trên USB, chỉ quét `.mp3` trong `music/` (kể cả thư mục con) và luôn loại trừ `music/` khỏi thư viện ảnh lẫn danh sách album; nếu không có `music/`, quét dự phòng mọi `.mp3` hợp lệ trên USB. Với ảnh, nếu tồn tại `photo/` hoặc `photos/` chứa ảnh hợp lệ và không có ảnh nằm trực tiếp ngoài gốc USB, lấy thư mục đó làm gốc thư viện ảnh để tên album gọn sạch (không dư tiền tố `photo/`); ngược lại vẫn quét toàn bộ USB như cũ (trừ `music/`).
   - **Từ chối**: Ép cứng bắt buộc cấu trúc `photo/` + `music/`, vì sẽ làm hỏng trải nghiệm với các ổ USB đang dùng hiện tại.

2. **Truyền tải Apple Live Photo `.MOV` (≤ 5 giây)**
   - **Chọn**: Khi quét, ghép cặp tệp `.MOV` cùng tên gốc trong cùng thư mục với ảnh tĩnh (không phân biệt hoa/thường, bỏ qua `._*`), đọc nhanh atom `mvhd` dạng nhị phân trong Node.js để xác định thời lượng (fallback `ffprobe` khi cần) và chỉ nhận tệp `0 < duration <= 5.0s`. Khi TV yêu cầu `/api/live/:id`, `ffmpeg` trên Pi (hàng đợi `maxConcurrency=1`, lưu chung `DiskLruCache` 512MB) trích xuất theo hai định dạng không tiếng:
     - Gói khung JPEG nhị phân `LSLP` (`?format=lslp`: 4 byte magic `"LSLP"` + `uint16 fps10` + `uint16 count` + chuỗi `[uint32 len, jpeg bytes]`, 10fps, cạnh lớn nhất ≤ 960px, không tiếng) cho Native TV giải mã ở luồng nền bằng `stb_image` có sẵn.
     - Video `MP4` H.264 baseline không tiếng (`?format=mp4`, `-an -movflags +faststart`, ≤ 960px) cho Web TV dự phòng phát qua `<video muted playsinline>`.
   - **Từ chối**: Link `libavcodec`/`FFmpeg` vào ứng dụng Native TV (tăng rủi ro xung đột `.so` và kích thước `.ipk`), hoặc gửi nguyên `.MOV` HEVC (Chromium 68 không giải mã ổn định).

3. **Mở rộng 14 hiệu ứng chuyển cảnh ở 60fps**
   - **Chọn**: Mở rộng `TransitionType` từ 6 lên 16 giá trị gồm 4 kiểu cũ (`fade`, `slide`, `push`, `cross-zoom`), 10 kiểu mới (`fade-black`, `slide-vertical`, `wipe-horizontal`, `wipe-diagonal`, `curtain-split`, `iris-circle`, `blinds`, `flip-3d`, `cube-3d`, `blur-dissolve`), cùng `cut` và `random` (xoay vòng toàn bộ 14 hiệu ứng hoạt hoạ).
     - Trên Native TV: dùng 2 offscreen FBO kích thước màn hình (`fboPrev_`, `fboCurr_`) và 1 fragment shader chuyển cảnh duy nhất chạy bằng uniform `uType` + `uProgress` (chỉ bật trong lúc `transitioning_`; khi khung đứng yên, chạy Ken Burns hay Live Photo vẫn render trực tiếp lên màn hình để không tốn băng thông GPU).
     - Trên Web TV (`tv-app/`): bổ sung animation/transition CSS dùng `transform`, `opacity` và `clip-path` an toàn cho Chromium 68 (với `blur-dissolve` dùng cross-scale + opacity dịu mắt, không dùng `filter: blur(`).
   - **Từ chối**: Viết 14 shader program riêng biệt (tốn thời gian compile/chuyển đổi program) hoặc áp dụng transition tách rời từng ô collage (vỡ bố cục tổng thể).

4. **Nhạc nền `.MP3` không phụ thuộc `.so` mới**
   - **Chọn**: Bổ sung `GET /api/music`, `GET /api/music/:id` (hỗ trợ header `Range` cho phát mượt), `POST /api/music/command` (lệnh `{ action: 'next' | 'prev' | 'toggle' }`) và sự kiện SSE `music:updated`, `music:command`.
     - Trên Native TV: vendor thư viện single-header public-domain `dr_mp3.h` để giải mã MP3 ra PCM và phát qua SDL2 Audio (`SDL_INIT_AUDIO`), hỗ trợ hàng đợi ngẫu nhiên/tuần tự, âm lượng `0–100%`, fade-in/fade-out `350ms`, tự bỏ qua tệp lỗi và tạm dừng khi mất USB. Nếu `SDL_INIT_AUDIO` thất bại trong môi trường không có audio backend, hạ cấp mềm (ghi cảnh báo, không làm văng ứng dụng).
     - Trên Web TV dự phòng: dùng phần tử `<audio>` và tự thử lại phát khi người dùng tương tác nếu trình duyệt chặn autoplay.
   - **Từ chối**: Dùng `SDL2_mixer` hoặc `libmpg123` (phát sinh thêm thư viện động `.so` phải đóng gói và kiểm thử trên webOS 5.0).

5. **Bảng ánh xạ tệp (File Map)**

| File | Responsibility |
|---|---|
| `shared/types.ts` | Định nghĩa kiểu `TransitionType` (16 chế độ), `MusicSettings`, `MusicTrack`, `MusicOrder`, `MusicCommand`, trường `livePhoto` trên `PhotoItem`, `livePhotoEnabled` và `music` trên `Settings`, SSE `music:updated`/`music:command` |
| `shared/settings-schema.ts` | Mở rộng `DEFAULT_SETTINGS`, `TRANSITION_TYPES` và `normalizeSettings` có tương thích ngược cho `livePhotoEnabled`, `music` |
| `tests/shared/settings-schema.test.ts` | Kiểm thử chuẩn hoá, mặc định tương thích ngược và giới hạn âm lượng/hiệu ứng |
| `server/src/live-photo.ts` | Đọc nhanh thời lượng `.MOV` (`mvhd` atom + fallback `ffprobe`), trích xuất và lưu đệm `LSLP`/`MP4` không tiếng qua `ffmpeg` (`maxConcurrency=1`) |
| `server/src/scanner.ts` | Quy hoạch thông minh `photo/`/`photos/` + loại trừ `music/`, ghép cặp `.MOV` ≤ 5s và quét nhạc `.MP3` chỉ đọc (bỏ qua tệp ẩn `._*`) |
| `server/src/usb-detect.ts` | Loại trừ `music/` khi nhận diện thư mục USB chứa ảnh |
| `server/src/watcher.ts` | Đưa danh sách `musicTracks` và `photoRoot` vào snapshot, phát sự kiện khi thư viện nhạc hoặc ảnh thay đổi |
| `server/src/app.ts` | Thêm endpoint `/api/live/:id`, `/api/music`, `/api/music/:id` (Range), `/api/music/command` và phát SSE nhạc |
| `server/src/index.ts` | Khởi tạo và gắn `LivePhotoProcessor` vào `createAppServer` |
| `tests/server/scanner.test.ts` | Kiểm thử quy hoạch `photo/` + `music/`, tương thích ngược USB tự do, ghép cặp `.MOV` ≤ 5s và bỏ qua `._*` |
| `tests/server/usb-detect.test.ts` | Kiểm thử bỏ qua `music/` khi dò tìm USB chứa ảnh |
| `tests/server/watcher.test.ts` | Kiểm thử phát hiện thay đổi nóng tệp `.mp3` và `.mov` |
| `tests/server/live-photo.test.ts` | Kiểm thử parse `mvhd`, trích xuất và lưu đệm `LSLP`/`MP4` không tiếng, từ chối `.MOV` dài/hỏng |
| `tests/server/music-api.test.ts` | Kiểm thử `/api/music`, `/api/music/:id` (Range/404) và `/api/music/command` |
| `tests/server/api-sync.test.ts` | Kiểm thử đồng bộ cấu hình Live Photo, 14 hiệu ứng và nhạc nền qua API/SSE |
| `mobile-ui/public/index.html` | Bổ sung công tắc Live Photo, danh sách 16 chế độ chuyển cảnh và nhóm điều khiển nhạc nền trên `/config` |
| `mobile-ui/src/main.ts` | Gắn kết đồng bộ hai chiều cấu hình Live Photo, hiệu ứng mới, nhạc nền và nút chuyển bài trên `/config` |
| `tv-app/src/api.ts` | Bổ sung URL Live Photo (`mp4`), danh sách nhạc nền và lắng nghe SSE nhạc |
| `tv-app/src/transitions.ts` | Mở rộng 14 hiệu ứng chuyển cảnh + `random` xoay vòng đầy đủ |
| `tv-app/public/styles.css` | Keyframes/class CSS cho 10 hiệu ứng chuyển cảnh mới tương thích Chromium 68 |
| `tv-app/src/collage.ts` | Hỗ trợ lớp `<video muted playsinline>` phát một lần cho Live Photo rồi ẩn mượt để lại ảnh tĩnh |
| `tv-app/src/ui-controls.ts` | Bổ sung điều khiển bật/tắt nhạc, âm lượng và chuyển bài trên menu TV |
| `tv-app/src/main.ts` | Tích hợp phát `<audio>` lặp vòng ngẫu nhiên/tuần tự, tự xử lý autoplay/lỗi bài/mất USB và đồng bộ SSE nhạc |
| `tests/tv/collage-playlist.test.ts` | Kiểm thử `random` đủ 14 hiệu ứng và metadata Live Photo trong khung collage |
| `tests/tv/remote-overlay.test.ts` | Kiểm thử điều khiển nhạc nền và ánh xạ nhãn 16 chế độ chuyển cảnh |
| `tv-native/third_party/dr_mp3.h` | Thư viện giải mã MP3 single-header public-domain (zero `.so` mới) |
| `tv-native/src/models.hpp` | Khai báo 16 `TransitionType`, `MusicSettings`, `MusicTrack`, `LslpPacket` và parser/label tương ứng |
| `tv-native/src/models.cpp` | Cài đặt parse/serialize JSON mới, danh sách 14 hiệu ứng random và giải mã nhị phân `LSLP` |
| `tv-native/src/audio_player.hpp` | Khai báo hàng đợi nhạc nền (`shuffle`/`order`, `next`/`prev`, bỏ qua bài lỗi, âm lượng `0–100%`) và lớp phát SDL2 Audio |
| `tv-native/src/audio_player.cpp` | Cài đặt giải mã streaming `dr_mp3.h`, fade-in/out 350ms và callback SDL2 Audio an toàn luồng |
| `tv-native/CMakeLists.txt` | Bổ sung biên dịch `audio_player.cpp` và include `dr_mp3.h` (host test không phụ thuộc SDL2) |
| `tv-native/tests/core_tests.cpp` | Unit test C++ cho 16 hiệu ứng, `MusicSettings`, parser `LSLP` và hàng đợi `AudioQueue` |
| `tv-native/src/image_loader.hpp` | Khai báo tải/giải mã chuỗi khung `LSLP` nền có giới hạn bộ nhớ |
| `tv-native/src/image_loader.cpp` | Cài đặt tải `/api/live/:id?format=lslp` và giải mã khung JPEG bằng `stb_image` trên luồng nền |
| `tv-native/src/gl_renderer.hpp` | Khai báo FBO chuyển cảnh `fboPrev_`/`fboCurr_`, shader chuyển cảnh và texture động Live Photo |
| `tv-native/src/gl_renderer.cpp` | Cài đặt 14 hiệu ứng chuyển cảnh GPU 60fps trên 1 shader duy nhất và phát chuỗi khung Live Photo một lần |
| `tv-native/src/text_renderer.hpp` | Cập nhật Quick Control Bar có thêm mục bật/tắt nhạc, giảm/tăng âm lượng và bài kế tiếp |
| `tv-native/src/text_renderer.cpp` | Vẽ mục điều khiển nhạc nền và nhãn tiếng Việt cho 16 chế độ chuyển cảnh |
| `tv-native/src/main.cpp` | Tích hợp `AudioPlayer`, Live Photo, 14 hiệu ứng random, SSE nhạc và điều khiển nhạc từ Remote/Quick Bar |
| `tests/packaging/native-ipk.test.ts` | Xác nhận gói `.ipk` Native vẫn không phát sinh `.so` lạ và giữ cấu trúc hợp lệ |

### Risks & Trade-offs

- **Tải CPU và dung lượng cache trên Raspberry Pi 2**: trích xuất `ffmpeg` cho lần đầu mở một Live Photo mất vài giây. Giảm thiểu bằng cách xử lý theo yêu cầu (không chặn việc hiển thị ảnh tĩnh), hàng đợi `maxConcurrency=1`, giới hạn độ phân giải ≤ `960px` và dùng chung `DiskLruCache` 512MB.
- **Chính sách chặn autoplay âm thanh trên trình duyệt web TV**: khi dùng bản Web dự phòng (`http://<ip-pi>:3456`), trình duyệt có thể chặn phát nhạc trước tương tác đầu tiên; bản Web tự gắn thử lại ở thao tác bấm remote/click đầu tiên (bản Native TV không bị hạn chế này).
- **Khởi tạo `SDL_INIT_AUDIO` trong môi trường `jailer` trên webOS 5.0**: nếu không có backend âm thanh hoặc lỗi mở thiết bị, ứng dụng ghi cảnh báo và tiếp tục chiếu ảnh bình thường thay vì thoát.

### Migration

Tương thích ngược hoàn toàn:
- `normalizeSettings` tự điền mặc định `livePhotoEnabled: true`, `music: { enabled: true, volume: 40, order: 'random' }` cho tệp `settings.json` phiên bản cũ.
- Ổ USB cũ không có thư mục `photo/` hay `music/` vẫn được quét đầy đủ như trước.

### Open Questions

Không có.

## Outcome
