---
change: live-photo-transitions-music
---

# Tasks

## 1. Lược đồ cấu hình, quy hoạch USB và dịch vụ Media Server

- [x] 1.1 Mở rộng lược đồ cấu hình (`TransitionType` 16 chế độ, `livePhotoEnabled`, `music`) có tương thích ngược — verify: `npx vitest run tests/shared/settings-schema.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-007, REQ-TV-SLIDESHOW-030
  - Files: modify `shared/types.ts`, modify `shared/settings-schema.ts`, modify `tests/shared/settings-schema.test.ts`
  - Steps: viết test trong `tests/shared/settings-schema.test.ts` kiểm tra mặc định tương thích ngược (`livePhotoEnabled: true`, `music: { enabled: true, volume: 40, order: 'random' }`), kẹp âm lượng `0–100` và chấp nhận đủ 16 giá trị `TransitionType` → chạy thấy fail → cập nhật `shared/types.ts` và `shared/settings-schema.ts` → chạy xanh → commit
- [x] 1.2 Cài đặt quy hoạch thư mục thông minh `photo/` + `music/`, ghép cặp Live Photo `.MOV` (≤ 5 giây) và quét nhạc `.MP3` chỉ đọc — verify: `npx vitest run tests/server/scanner.test.ts tests/server/usb-detect.test.ts tests/server/watcher.test.ts`
  - Requirements: REQ-MEDIA-SERVER-016, REQ-MEDIA-SERVER-017, REQ-MEDIA-SERVER-018
  - Files: create `server/src/live-photo.ts`, modify `server/src/scanner.ts`, modify `server/src/usb-detect.ts`, modify `server/src/watcher.ts`, modify `tests/server/scanner.test.ts`, modify `tests/server/usb-detect.test.ts`, modify `tests/server/watcher.test.ts`
  - Steps: viết test kiểm tra ưu tiên `photo/` (không mang tiền tố trong tên album), loại trừ `music/` và `cover.jpg` khỏi thư viện ảnh & dò USB, dự phòng quét toàn USB khi không chia thư mục, ghép cặp `.MOV` cùng tên gốc `<= 5s`, bỏ qua `._*`/`.MOV` dài hoặc độc lập và theo dõi thay đổi nóng `.mp3` → chạy thấy fail → tạo hàm đọc thời lượng `mvhd` trong `server/src/live-photo.ts` và cập nhật `scanner.ts`, `usb-detect.ts`, `watcher.ts` → chạy xanh → commit
- [x] 1.3 Xây dựng trích xuất/lưu đệm Live Photo (`LSLP` & `MP4`), API `/api/live/:id`, `/api/music`, `/api/music/:id` (Range), `/api/music/command` và sự kiện SSE nhạc — verify: `npx vitest run tests/server/live-photo.test.ts tests/server/music-api.test.ts tests/server/api-sync.test.ts`
  - Requirements: REQ-MEDIA-SERVER-016, REQ-MEDIA-SERVER-017, REQ-SETTINGS-SYNC-007
  - Files: modify `server/src/live-photo.ts`, modify `server/src/app.ts`, modify `server/src/index.ts`, create `tests/server/live-photo.test.ts`, create `tests/server/music-api.test.ts`, modify `tests/server/api-sync.test.ts`
  - Steps: viết test cho `LivePhotoProcessor` (đóng gói/đọc header nhị phân `LSLP`, trích xuất `MP4` không tiếng, dùng cache, trả lỗi sạch với `.MOV` hỏng), endpoint `/api/music`, `/api/music/:id` (hỗ trợ `Range` 206 và 404), `/api/music/command` phát SSE `music:command` và đồng bộ cấu hình mới qua `/api/settings` → chạy thấy fail → implement trong `server/src/live-photo.ts`, `server/src/app.ts`, `server/src/index.ts` → chạy xanh → commit

## 2. Trang cấu hình `/config` và bản Web TV dự phòng (Chromium 68)

- [x] 2.1 Cập nhật trang cấu hình điện thoại `/config` cho Live Photo, 14 hiệu ứng chuyển cảnh và nhóm điều khiển nhạc nền — verify: `npm run build && npm run typecheck && npx vitest run tests/server/api-sync.test.ts`
  - Requirements: REQ-SETTINGS-SYNC-007, REQ-TV-SLIDESHOW-030
  - Files: modify `mobile-ui/public/index.html`, modify `mobile-ui/src/main.ts`
  - Steps: bổ sung công tắc bật/tắt Live Photo, 10 tuỳ chọn hiệu ứng chuyển cảnh mới trong `<select>`, nhóm điều khiển nhạc nền (bật/tắt, thanh âm lượng `0–100%`, chế độ ngẫu nhiên/tuần tự, nút chuyển bài `Bài trước`/`Bài tiếp`, hiển thị số lượng bài) trong `mobile-ui/public/index.html` → nối API/SSE và `savePatch` trong `mobile-ui/src/main.ts` → build, typecheck và chạy xanh → commit
- [x] 2.2 Cập nhật bản Web TV dự phòng (`tv-app`): 14 hiệu ứng tương thích Chromium 68, phát Live Photo không tiếng và phát/điều khiển nhạc nền `.MP3` — verify: `npm run build && npm run package:ipk && npm run typecheck && npx vitest run tests/tv/collage-playlist.test.ts tests/tv/remote-overlay.test.ts tests/packaging/ipk-chrome68.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-029, REQ-TV-SLIDESHOW-030, REQ-TV-SLIDESHOW-031
  - Files: modify `tv-app/src/api.ts`, modify `tv-app/src/transitions.ts`, modify `tv-app/public/styles.css`, modify `tv-app/src/collage.ts`, modify `tv-app/src/ui-controls.ts`, modify `tv-app/src/main.ts`, modify `tests/tv/collage-playlist.test.ts`, modify `tests/tv/remote-overlay.test.ts`
  - Steps: bổ sung test trong `tests/tv/collage-playlist.test.ts` (chế độ `random` xoay vòng đủ 14 hiệu ứng, gắn cờ Live Photo) và `tests/tv/remote-overlay.test.ts` (nhãn 16 hiệu ứng, điều khiển bật/tắt/âm lượng/chuyển bài) → chạy thấy fail → implement trong `api.ts`, `transitions.ts`, `styles.css` (không dùng `filter: blur(` hay cú pháp ES mới), `collage.ts` (`<video muted playsinline>` phát 1 lần rồi dừng ở ảnh tĩnh), `ui-controls.ts` và `main.ts` (`<audio>` tự xử lý autoplay, lỗi bài, rút USB) → build, đóng gói `.ipk` web, kiểm tra `ipk-chrome68.test.ts` và toàn bộ test liên quan xanh → commit

## 3. Ứng dụng TV Native C++17 (Live Photo, 14 Shader 60fps & Nhạc nền SDL2)

- [x] 3.1 Vendor `dr_mp3.h`, mở rộng `models` (16 hiệu ứng, `MusicSettings`, `MusicTrack`, giải mã gói khung `LSLP`), xây dựng lõi hàng đợi nhạc `audio_player` và kiểm thử host (`ctest`) — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-029, REQ-TV-SLIDESHOW-030, REQ-TV-SLIDESHOW-031, REQ-SETTINGS-SYNC-007
  - Files: create `tv-native/third_party/dr_mp3.h`, modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, create `tv-native/src/audio_player.hpp`, create `tv-native/src/audio_player.cpp`, modify `tv-native/CMakeLists.txt`, modify `tv-native/tests/core_tests.cpp`
  - Steps: tải/vendor `dr_mp3.h` (public-domain single-header) → viết test trong `tv-native/tests/core_tests.cpp` cho 16 hiệu ứng chuyển cảnh (parse/wire/label/cycle), `MusicSettings` & `MusicTrack`, giải mã header + frame `LSLP` (hợp lệ và dữ liệu cụt/sai magic), và `MusicQueue` (shuffle lặp vòng, tuần tự, bỏ qua bài lỗi, lùi/tới bài) → chạy fail → cập nhật `models.{hpp,cpp}`, tạo `audio_player.{hpp,cpp}` (phần `MusicQueue` không cần SDL2; phần `AudioPlayer` bật khi `LGS_HAS_SDL2`), cập nhật `CMakeLists.txt` → chạy xanh `ctest` → commit
- [x] 3.2 Cài đặt FBO + shader OpenGL ES 2.0 cho 14 hiệu ứng chuyển cảnh 60fps, giải mã nền & phát chuỗi khung Live Photo không tiếng trên `image_loader`/`gl_renderer`, và tích hợp `AudioPlayer` + điều khiển nhạc nhanh trên Quick Control Bar — verify: `cmake -S tv-native -B tv-native/build-host -DBUILD_TV_APP=OFF && cmake --build tv-native/build-host && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-029, REQ-TV-SLIDESHOW-030, REQ-TV-SLIDESHOW-031, REQ-SETTINGS-SYNC-007
  - Files: modify `tv-native/src/image_loader.hpp`, modify `tv-native/src/image_loader.cpp`, modify `tv-native/src/gl_renderer.hpp`, modify `tv-native/src/gl_renderer.cpp`, modify `tv-native/src/text_renderer.hpp`, modify `tv-native/src/text_renderer.cpp`, modify `tv-native/src/main.cpp`
  - Steps: mở rộng `image_loader` tải và giải mã nền gói `LSLP` qua `stb_image` → nâng cấp `gl_renderer` với 2 FBO màn hình và 1 fragment shader chuyển cảnh duy nhất hỗ trợ đủ 14 hiệu ứng hoạt hoạ (giải phóng FBO/texture gọn khi tắt/xong) cùng phát chuỗi khung Live Photo không tiếng một lần rồi giữ ảnh tĩnh sắc nét → mở rộng Quick Control Bar trong `text_renderer` thêm mục bật/tắt nhạc, giảm/tăng âm lượng và bài kế tiếp → tích hợp `AudioPlayer`, Live Photo, SSE `music:updated`/`music:command` và xử lý hạ cấp mềm khi không có audio backend trong `main.cpp` → biên dịch host và chạy xanh `ctest` → commit

## 4. Biên dịch chéo ARMv7, đóng gói hai `.ipk` và kiểm thử toàn hệ thống

- [x] 4.1 Biên dịch chéo Native ARMv7, kiểm tra sạch phụ thuộc `.so`, đóng gói `com.lgslideshow.app_2.0.0_arm.ipk` và `com.lgslideshow.app_1.0.0_all.ipk`, và chạy xanh toàn bộ test — verify: `npm run build && npm run build:native && npm run package:ipk && npm run package:ipk:native && npm run typecheck && npx vitest run && ctest --test-dir tv-native/build-host --output-on-failure`
  - Requirements: REQ-MEDIA-SERVER-016, REQ-MEDIA-SERVER-017, REQ-MEDIA-SERVER-018, REQ-TV-SLIDESHOW-029, REQ-TV-SLIDESHOW-030, REQ-TV-SLIDESHOW-031, REQ-SETTINGS-SYNC-007
  - Files: modify `tests/packaging/native-ipk.test.ts`
  - Steps: bổ sung kiểm tra trong `tests/packaging/native-ipk.test.ts` đảm bảo `lib/` trong gói `.ipk` chỉ chứa `libSDL2-2.0.so.0` (không phát sinh `.so` lạ) → chạy `npm run build && npm run build:native && npm run package:ipk && npm run package:ipk:native` → kiểm tra `readelf -d` trên binary ARMv7 xác nhận không có `libavcodec`/`libmpg123`/`libstdc++` động → chạy xanh toàn bộ `typecheck`, `vitest` và `ctest` → commit
