---
change: smart-focal-crop
---

# Tasks

## 1. Media Server Focal Analyzer & TV Web `object-position`

- [x] 1.1 Thêm `FocalPoint` vào `shared/types.ts`, cài đặt `server/src/focal-analyzer.ts` (phân tích nền chỉ đọc + cache `data/focal-cache.json`) và nối vào `server/src/app.ts`, `server/src/index.ts` — verify: `npx vitest run tests/server/focal-analyzer.test.ts`
  - Requirements: REQ-MEDIA-SERVER-021
  - Files: modify `shared/types.ts`, create `server/src/focal-analyzer.ts`, modify `server/src/app.ts`, modify `server/src/index.ts`, create `tests/server/focal-analyzer.test.ts`
  - Steps: viết test đỏ cho `computeSaliencyFocalPoint`, cache bền vững & vô hiệu hoá theo `mtimeMs`, không chặn `/api/slides` → chạy thấy fail → cài đặt tối thiểu → chạy xanh → commit

- [ ] 1.2 Áp dụng `objectPosition` theo `photo.focal` ở chế độ *Lấp đầy* trên ứng dụng TV Web — verify: `npx vitest run tests/tv/collage-playlist.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-047, REQ-TV-SLIDESHOW-048
  - Files: modify `tv-app/src/transitions.ts`, modify `tests/tv/collage-playlist.test.ts`
  - Steps: viết test đỏ kiểm tra `CellRenderSpec.focal` và gán `objectPosition` khi `fitMode === 'fill'` → chạy thấy fail → cài đặt tối thiểu → chạy xanh → commit

## 2. Ứng dụng TV Gốc (`tv-native/`) Face CNN, Saliency & GPU UV Framing

- [ ] 2.1 Nhúng `libfacedetection` (BSD-3), cài đặt `focal_analyzer.{hpp,cpp}` (`analyzeFocalPoint`, `computeSaliencyFocalPoint`, `computeFillCropUv`), mở rộng `models.{hpp,cpp}` và `CMakeLists.txt` — verify: `cmake -S tv-native -B tv-native/build-mac -DBUILD_TV_APP=ON && cmake --build tv-native/build-mac --target core_tests && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-047, REQ-TV-SLIDESHOW-048
  - Files: create `tv-native/third_party/libfacedetection/facedetectcnn.h`, create `tv-native/third_party/libfacedetection/facedetectcnn.cpp`, create `tv-native/third_party/libfacedetection/facedetectcnn-data.cpp`, create `tv-native/third_party/libfacedetection/facedetectcnn-model.cpp`, create `tv-native/src/focal_analyzer.hpp`, create `tv-native/src/focal_analyzer.cpp`, modify `tv-native/src/models.hpp`, modify `tv-native/src/models.cpp`, modify `tv-native/CMakeLists.txt`, modify `tv-native/tests/core_tests.cpp`
  - Steps: tải 4 tệp BSD-3 `libfacedetection` → viết test đỏ trong `core_tests.cpp` cho `computeFillCropUv` (ảnh dọc có mặt ở nửa dưới, headroom, crop ngang), saliency fallback, gọi `analyzeFocalPoint` và parse `focal` JSON → chạy thấy fail → cài đặt tối thiểu → chạy xanh → commit

- [ ] 2.2 Tích hợp `analyzeFocalPoint` vào luồng nền `ImageLoader` và nối `computeFillCropUv` + Ken Burns an toàn khuôn mặt vào `GlRenderer` — verify: `npm run build:sim && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-047, REQ-TV-SLIDESHOW-048
  - Files: modify `tv-native/src/image_loader.hpp`, modify `tv-native/src/image_loader.cpp`, modify `tv-native/src/gl_renderer.hpp`, modify `tv-native/src/gl_renderer.cpp`
  - Steps: lưu `FocalPoint` trên `DecodedCell` và tính trong `ImageLoader::workerLoop()` → chuyển sang `TextureCell` trong `commitFrame` & `commitCellSwap` → dùng `computeFillCropUv` và giảm biên độ trượt dọc Ken Burns khi có khuôn mặt → build simulator & chạy `ctest` xanh → commit

## 3. Đóng gói & Kiểm chứng toàn diện

- [ ] 3.1 Build đủ Web, Server, macOS Simulator, Native ARMv7 `.ipk` (xác minh 0 `.so` mới), chạy toàn bộ kiểm thử/validator và đánh dấu `status: implemented` — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure && /Users/kien/.agents/skills/productflow/scripts/pf-validate`
  - Requirements: REQ-TV-SLIDESHOW-047, REQ-TV-SLIDESHOW-048, REQ-MEDIA-SERVER-021
  - Files: modify `docs/changes/smart-focal-crop/change.md`, modify `docs/changes/smart-focal-crop/tasks.md`
  - Steps: chạy build/đóng gói theo đúng thứ tự → chạy toàn bộ test & validator → đánh dấu `status: implemented` và tick hoàn tất → commit
