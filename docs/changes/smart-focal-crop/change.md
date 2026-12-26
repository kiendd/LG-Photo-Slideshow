---
id: smart-focal-crop
title: Căn khung thông minh theo khuôn mặt và trọng tâm chủ thể (Smart Focal Crop)
status: implemented
classification: architectural
created: 2026-12-26
domains: [tv-slideshow, media-server]
---

# Căn khung thông minh theo khuôn mặt và trọng tâm chủ thể (Smart Focal Crop)

## Why

Ở chế độ *Lấp đầy* (`fill`), ứng dụng hiện đang cắt cứng chính giữa (`50%, 50%`). Với ảnh dọc (`3:4`, `9:16`) hiển thị trên khung ngang `16:9` (hoặc ô ghép có tỷ lệ lệch nhiều với ảnh gốc), phần lớn chiều cao bị cắt bỏ nên khuôn mặt/người ở nửa dưới ảnh bị tụt sát mép hoặc cắt cụt trong khi phần trời trống chiếm quá nhiều diện tích. Bổ sung phân tích bố cục và khuôn mặt tự động giúp khung crop luôn cân đối, giữ khuôn mặt quanh đường 1/3 trên cùng khoảng thoáng đỉnh đầu hợp lý mà không phải cắt sửa thủ công từng ảnh.

## What Changes

- Trên ứng dụng TV gốc (`tv-native/`), tích hợp mô hình nhận diện khuôn mặt và thuật toán vùng nổi bật chạy native trên luồng giải mã nền (không phát sinh thư viện động mới, không đòi hỏi nâng cấp máy chủ) để tự động tính vùng trọng tâm cho mọi ô ảnh ở chế độ *Lấp đầy* — cả khung đơn lẫn khung ghép nhiều ảnh (`pair`, `trio`, `trio-cols`, `grid4`).
- Điều chỉnh logic phóng và lia Ken Burns bám quanh vùng trọng tâm đã tính và kẹp biên an toàn để không bao giờ lộ viền đen hay đẩy khuôn mặt ra ngoài khung nhìn.
- Trên Media Server (`server/`), bổ sung bước phân tích nền chỉ đọc và lưu đệm bền vững toạ độ trọng tâm ảnh (`focal: { x, y }`) để ứng dụng TV Web (`tv-app/`) cũng căn khung thông minh tương ứng thông qua `object-position`.

## Scope

### In scope

- Nhận diện khuôn mặt và fallback vùng nổi bật chạy native trên luồng nền trong ứng dụng TV gốc (`tv-native/`), áp dụng cho mọi ô ảnh ở chế độ *Lấp đầy* (khung đơn và khung ghép).
- Phân tích nền và lưu đệm bền vững toạ độ trọng tâm ảnh theo định danh + thời điểm sửa đổi trên Media Server (`server/`), trả kèm trong dữ liệu khung trình chiếu cho TV Web (`tv-app/`).
- Kẹp biên an toàn cho chuyển động Ken Burns quanh vùng trọng tâm, giữ kín `100%` diện tích ô hiển thị mà không hở viền đen hay cắt mặt người.

### Out of scope

- Không tự động chuyển riêng ảnh dọc nhiều người sang chế độ *Fit nền mờ* (giữ nguyên lựa chọn *Smart Focal Fill* tràn khung `100%`).
- Không cung cấp giao diện chỉnh tay vùng crop cho từng ảnh riêng lẻ.
- Không nhận diện danh tính khuôn mặt và không chỉnh sửa/ghi đè ảnh gốc trên ổ USB.

## Impact

- Ứng dụng TV gốc (`tv-native/`): nhúng mô hình nhận diện khuôn mặt nhẹ, bổ sung tính toán vùng trọng tâm trong luồng tải nền, căn toạ độ UV khi vẽ ảnh và kẹp biên Ken Burns.
- Media Server (`server/`) & lược đồ dùng chung (`shared/`): bổ sung trường trọng tâm ảnh tuỳ chọn, cache bền vững trên đĩa và tác vụ phân tích nền chỉ đọc.
- Ứng dụng TV Web (`tv-app/`): áp dụng `object-position` theo toạ độ trọng tâm từ máy chủ ở chế độ *Lấp đầy*.
- Bộ kiểm thử đơn vị và tích hợp cho nhận diện trọng tâm, UV crop, cache máy chủ và hiển thị.

## Design

### Context

- **TV Native (`tv-native/`)**: C++17 biên dịch tĩnh cho cả macOS Simulator và ARMv7 webOS (qua toolchain Docker `webosbrew`), bắt buộc không phát sinh thư viện `.so` mới ngoài `libSDL2-2.0.so.0` và các thư viện hệ thống webOS.
- **Media Server (`server/`)**: chạy trên Raspberry Pi 2 (ARMv7, 1GB RAM, USB chỉ đọc, đã cài `ffmpeg` + `libvips`).
- **TV Web (`tv-app/`)**: chạy trên Chromium 68 (hỗ trợ đầy đủ `object-position`).

### Decisions

1. **Mô hình nhận diện khuôn mặt native (`libfacedetection`) nhúng thẳng trong TV gốc**:
   - *Chọn*: Nhúng 4 tệp C++ thuần tự chứa theo giấy phép BSD-3 của `ShiqiYu/libfacedetection` (`facedetectcnn.h`, `facedetectcnn.cpp`, `facedetectcnn-data.cpp`, `facedetectcnn-model.cpp`, trọng số ~150KB) vào `tv-native/third_party/libfacedetection/` và biên dịch chế độ C++17 khả chuyển (không phụ thuộc SIMD đặc thù) vào `slideshow_core`. Chạy trên ảnh thu nhỏ `<= 320px` định dạng BGR ngay trong luồng giải mã nền `ImageLoader::workerLoop()` sau khi giải mã `cell.main` để không chặn luồng vẽ 60fps và **0 thư viện `.so` mới**. Lọc kết quả (`score >= 60`, kích thước tối thiểu `10px`, bỏ qua mặt người quá nhỏ ở hậu cảnh có diện tích `< 20%` so với khuôn mặt lớn nhất).
   - *Loại bỏ*: ONNX Runtime hoặc OpenCV — quá nặng và phát sinh nhiều phụ thuộc `.so` không phù hợp `jailer` webOS.

2. **Fallback saliency & căn khung theo quy tắc 1/3 (`focal_analyzer.{hpp,cpp}`)**:
   - *Chọn*: Khi không tìm thấy khuôn mặt, tính trọng tâm nổi bật (saliency) từ độ chênh sáng (gradient) + sắc ấm/độ bão hoà màu trên lưới `<= 320px` (pha trộn nhẹ về giữa khung nếu ảnh có độ tương phản thấp). Khi cắt theo chiều dọc (`imgAr < cellAr`, ví dụ ảnh dọc trên TV `16:9`) và `hasFaces == true`, đặt tâm khuôn mặt tại vị trí `0.33 * cropH` tính từ cạnh trên cửa sổ cắt kèm bảo vệ khoảng thoáng đỉnh đầu (`topY - max(0.06 * cropH, 0.45 * faceH)`) rồi kẹp gọn trong `[0, 1 - cropH]`. Khi cắt ngang (`imgAr > cellAr`), căn theo `focal.x` và kẹp trong `[0, 1 - cropW]`.
   - *Loại bỏ*: Chỉ dùng saliency cho ảnh chân dung — nền sóng biển/cây cối dễ kéo khung lệch khỏi khuôn mặt.

3. **Phối hợp Ken Burns an toàn khuôn mặt (`GlRenderer`)**:
   - *Chọn*: Duy trì overscan `>= 1.08` ở chế độ *Lấp đầy* cho toàn bộ 6 hướng chuyển động để không lộ viền đen, đồng thời giảm biên độ trượt dọc xuống `±0.015 * cellRect.h` khi `cell.focal.hasFaces == true` để khuôn mặt luôn nằm gọn trong vùng an toàn.

4. **Phân tích nền trên Media Server (`server/src/focal-analyzer.ts`) cho TV Web**:
   - *Chọn*: Trích xuất ảnh RGB thu nhỏ `<= 64px` (đã xoay đúng EXIF) qua `ffmpeg` stdout (chỉ đọc USB, không tạo tệp tạm, đồng thời tối đa 1 tác vụ, nhường CPU giữa các ảnh), tính trọng tâm saliency + vùng da ấm bằng TypeScript thuần và lưu cache bền vững vào `<dataDir>/focal-cache.json` theo `{ mtimeMs, x, y, source }`. Gắn trường tuỳ chọn `focal` trong `enrichPhotos` của `/api/slides` và `/api/photos` mà không chặn khởi động; `tv-app/src/transitions.ts` áp dụng `objectPosition` theo tỷ lệ `%` ở chế độ *Lấp đầy*.
   - *Loại bỏ*: Biên dịch helper C++ riêng trên Raspberry Pi 2 — tăng phức tạp cài đặt trên Pi.

### Risks & Trade-offs

- **Thời gian suy luận CNN scalar trên ARMv7 TV**: khoảng `25–50ms` mỗi ảnh thu nhỏ `320px`, nhưng chạy hoàn toàn trên luồng tải nền song song với preload khung tiếp theo nên không ảnh hưởng 60fps.
- **Lọc người hậu cảnh (`< 20%` diện tích mặt lớn nhất)**: có thể bỏ qua khuôn mặt rất xa ở góc ảnh nhưng giúp chân dung tiền cảnh luôn được ưu tiên căn đúng trung tâm.

### Migration

- Mở rộng thuần bổ sung (`focal?: FocalPoint` tuỳ chọn trên `PhotoItem` và tệp cache mới `data/focal-cache.json`). Các máy chủ và ứng dụng cũ hoàn toàn tương thích ngược.

### Open Questions

Không còn câu hỏi mở.

#### File Map

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm kiểu `FocalPoint` và trường tuỳ chọn `focal?: FocalPoint` trên `PhotoItem` |
| `server/src/focal-analyzer.ts` | Tính trọng tâm saliency + màu da nền chỉ đọc và lưu đệm `data/focal-cache.json` |
| `server/src/app.ts` | Gắn `focal` từ bộ nhớ đệm vào `enrichPhotos` mà không chặn API |
| `server/src/index.ts` | Khởi tạo và dừng `FocalAnalyzer` theo vòng đời server |
| `tests/server/focal-analyzer.test.ts` | Kiểm chứng saliency, cache bền vững/vô hiệu hoá theo `mtimeMs` |
| `tv-app/src/transitions.ts` | Truyền `focal` vào `CellRenderSpec` và áp dụng `objectPosition` ở chế độ *Lấp đầy* |
| `tests/tv/collage-playlist.test.ts` | Kiểm chứng `CellRenderSpec.focal` trên TV Web |
| `tv-native/third_party/libfacedetection/*` | 4 tệp C++ BSD-3 nhận diện khuôn mặt CNN (~150KB weights) |
| `tv-native/src/focal_analyzer.hpp` | Khai báo `FocalPoint`, `computeSaliencyFocalPoint`, `analyzeFocalPoint`, `computeFillCropUv` |
| `tv-native/src/focal_analyzer.cpp` | Downsample BGR `<= 320px`, gọi CNN + lọc hậu cảnh, fallback saliency, căn 1/3 + headroom |
| `tv-native/src/models.hpp` | Thêm `FocalPoint` trên `PhotoItem` |
| `tv-native/src/models.cpp` | Parse tuỳ chọn `focal` từ JSON `/api/slides` |
| `tv-native/CMakeLists.txt` | Biên dịch `libfacedetection` và `focal_analyzer.cpp` vào `slideshow_core` |
| `tv-native/tests/core_tests.cpp` | Kiểm chứng `computeFillCropUv`, saliency fallback, `analyzeFocalPoint` và parse `focal` |
| `tv-native/src/image_loader.hpp` | Lưu `FocalPoint` trên `DecodedCell` |
| `tv-native/src/image_loader.cpp` | Gọi `analyzeFocalPoint` ngay trên luồng giải mã nền |
| `tv-native/src/gl_renderer.hpp` | Lưu `FocalPoint` trên `TextureCell` |
| `tv-native/src/gl_renderer.cpp` | Áp dụng `computeFillCropUv` và kẹp biên Ken Burns an toàn khuôn mặt |

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
