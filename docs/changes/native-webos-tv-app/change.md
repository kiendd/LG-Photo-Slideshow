---
id: native-webos-tv-app
title: Viết lại ứng dụng TV LG webOS dạng Native tăng độ mượt 60fps
status: in-progress
classification: architectural
created: 2026-12-25
domains: [tv-slideshow, media-server]
---

# Viết lại ứng dụng TV LG webOS dạng Native tăng độ mượt 60fps

## Why

Phiên bản đóng gói `.ipk` hiện tại chạy trên nền trình duyệt tích hợp Chromium 68 của TV LG UN7350PTD (webOS 5.0), tiêu tốn khoảng 200–350MB RAM và bị giới hạn hiệu năng đồ hoạ khi vừa giải mã ảnh, vừa chạy chuyển cảnh toàn màn hình và hiệu ứng Ken Burns cho khung ghép 2–4 ảnh. Việc viết lại gói ứng dụng `.ipk` trên TV sang dạng ứng dụng gốc (`native`) kết xuất trực tiếp bằng phần cứng đồ hoạ — đồng thời tái sử dụng 100% Media Server trên Raspberry Pi 2 và giao diện cấu hình `/config` trên điện thoại — sẽ đạt tốc độ khung hình mượt 60fps, giảm mạnh RAM tiêu thụ và phản hồi tức thì với Remote TV.

## What Changes

Bổ sung 6 yêu cầu mới trên hai domain:

- **Media Server (`product.media-server`)**: thêm `REQ-MEDIA-SERVER-015` về hỗ trợ phát hiện tự động Media Server trong mạng LAN.
- **TV Slideshow (`product.tv-slideshow`)**: thêm `REQ-TV-SLIDESHOW-024` đến `REQ-TV-SLIDESHOW-028` về đóng gói ứng dụng gốc chạy trên LG UN7350PTD chưa root, tự động dò tìm server kèm nhập tay dự phòng, kết xuất mượt 60fps với giải mã nền, lớp phủ tiếng Việt tách hai góc dưới sát mép có đồng bộ tức thì với điện thoại, và thanh điều khiển nhanh bằng Remote kèm mã QR sang `/config`.

## Scope

### In scope

- Viết lại gói ứng dụng `.ipk` trên TV LG UN7350PTD (webOS 5.0, firmware `04.64`, chưa root, cài qua Developer Mode) dạng ứng dụng gốc (`native`) kết xuất trực tiếp bằng phần cứng đồ hoạ ở 60fps, giải mã ảnh ở luồng nền và giải phóng bộ nhớ đồ hoạ ngay sau chuyển cảnh.
- Tái sử dụng toàn bộ Media Server trên Raspberry Pi 2 (`/api/slides`, `/api/image`, `/api/settings`, `/api/events`, `/config`, EXIF/GPS/Geocoder) và bổ sung cơ chế tự phát hiện server trong mạng LAN để TV kết nối ngay không cần nhập tay, kèm màn hình nhập `IP:port` dự phòng.
- Đáp ứng đầy đủ trình chiếu: ghép ảnh 1–4 ô, *Fit nền mờ* / *Fit nền đen* / *Fill*, 6 kiểu chuyển cảnh, *Ken Burns* độc lập từng ô, thời gian cố định/ngẫu nhiên `10–30s`, lớp phủ tiếng Việt tách hai góc dưới sát mép có chống lưu ảnh, tự đồng bộ cấu hình/thư viện trong vòng 2 giây và chịu lỗi êm ái khi mất mạng/USB.
- Thanh điều khiển nhanh trên TV (Tạm dừng/Tiếp tục, Đổi bố cục, Bật/tắt Ken Burns, Đổi hiệu ứng, Hiện mã QR mở `/config` trên điện thoại, Đổi Server, Thoát) hỗ trợ cả D-pad lẫn con trỏ Magic Remote + gợi ý khởi động.
- Giữ nguyên bản giao diện Web TV dự phòng phục vụ tại `http://<ip-pi>:3456` và có mốc kiểm chứng chạy thử sớm trên TV thật trước khi hoàn thiện toàn bộ.

### Out of scope

- Không root TV và không đọc trực tiếp cổng USB gắn trên TV (giữ nguyên kiến trúc đọc USB qua Raspberry Pi 2).
- Không dựng lại toàn bộ bảng cài đặt chi tiết (chọn nhiều thư mục, nhập từng giây min/max...) trên ứng dụng TV gốc — phần cấu hình chi tiết dùng trang `/config` trên điện thoại qua mã QR.
- Không phát hành lên LG Content Store (LG không hỗ trợ ứng dụng gốc trên kho chính thức cho TV thương mại).
- Không hỗ trợ video, GIF động hay âm thanh.

## Impact

- **Domain bị ảnh hưởng**: `product.tv-slideshow` và `product.media-server`.
- **Tương thích hệ thống hiện có**: giữ nguyên toàn bộ `product.settings-sync`, trang `/config` trên điện thoại và bản Web TV dự phòng tại `http://<ip-pi>:3456`.
- **Quy trình đóng gói**: bổ sung chuỗi biên dịch và đóng gói gói `.ipk` gốc bên cạnh quy trình đóng gói hiện tại.

## Design

### Context

- **Thiết bị đích**: LG UN7350PTD, firmware `04.64`, **webOS 5.0** (chưa root, cài qua Developer Mode), CPU ARMv7, compositor **Wayland / EGL / OpenGL ES 2.0**.
- **Môi trường build đã xác nhận trên máy Mac**: Docker `29.10.2`, `clang++` (Apple clang 21), `cmake`, `ctest`.
- **Toolchain cộng đồng mới nhất**: `webosbrew/native-toolchain` tag **`webos-d7ed7ee.6`** (`arm-webos-linux-gnueabi_sdk-buildroot_linux-aarch64.tar.bz2`) và `webosbrew/SDL-webOS` tag **`release-2.30.12-webos.5`**.
- **Ràng buộc sandbox**: trên TV chưa root, ứng dụng gốc chạy trong `jailer` nên vẫn không đọc trực tiếp cổng USB vật lý trên TV — toàn bộ phần đọc USB, EXIF/GPS/Geocoder, lập bố cục `/api/slides`, resize + nền mờ `blur-v2` và trang `/config` trên điện thoại tiếp tục chạy trên **Raspberry Pi 2 Media Server**.

### Decisions

#### 1. Stack Native hạn chế tối đa xung đột `.so` (`C++17`, `SDL-webOS`, `OpenGL ES 2.0`, thư viện single-header)
- **Chọn**: Cross-compile ARMv7 (`arm-webos-linux-gnueabi`) trong Docker (`tv-native/Dockerfile`) từ `webosbrew/native-toolchain` (`webos-d7ed7ee.6`) và `webosbrew/SDL-webOS` (`release-2.30.12-webos.5`). Chỉ link các thư viện hệ thống chuẩn (`libc`, `libm`, `libpthread`), `libGLESv2`/`libEGL` của webOS và `SDL2` đóng gói kèm (`-Wl,-rpath,$ORIGIN/lib` hoặc tĩnh `libSDL2.a`). Nhúng thẳng các thư viện không phụ thuộc `.so`: `stb_image.h` (giải mã JPEG ở luồng nền), `stb_truetype.h` + font `.ttf` tiếng Việt nhúng sẵn, `nlohmann/json.hpp`, `qrcodegen` (vẽ trực tiếp texture QR bằng OpenGL) và client HTTP/1.1 + SSE + UDP thuần POSIX (`sys/socket.h`).
- **Loại bỏ**: Link động `libcurl`, `libssl`, `libfreetype`, `libSDL2_ttf` hoặc `libjpeg` (nguy cơ cao văng app do lệch phiên bản ABI `.so` giữa các bản firmware webOS 5.0).
- **Lý do**: An toàn tối đa trên TV thật chưa root, gói nhẹ và cho phép unit test 100% thư viện lõi `slideshow_core` trực tiếp trên máy Mac bằng `clang++` + `ctest`.

#### 2. Tự động dò tìm Media Server trong mạng LAN qua UDP (`server/src/discovery.ts`, `server/src/index.ts`, `tv-native/src/net.cpp`)
- **Chọn**: Bổ sung UDP discovery responder trên cổng `41234` (`DISCOVERY_PORT`) trả lời gói `"LG_SLIDESHOW_DISCOVER_V1"` bằng JSON `{"service":"lg-slideshow","version":"1","url":"http://<lan-ip>:<port>","port":<port>,"photoCount":<n>,"state":"<state>"}`. Ứng dụng Native broadcast tìm kiếm khoảng 2,5 giây ở lần mở đầu tiên; nếu không thấy mới hiện bàn phím số ảo nhập `IP:port` bằng Remote, và lưu bền vững tại `${HOME:-.}/.lg-slideshow-native.json`.
- **Loại bỏ**: Bắt người dùng nhập tay IP ngay lần đầu hoặc cài thêm dịch vụ mDNS/Avahi ngoài.
- **Lý do**: Trải nghiệm cắm là chạy trong mạng LAN gia đình, không thêm phụ thuộc hệ thống nào cho Pi 2 hay TV.

#### 3. Pipeline OpenGL ES 2.0 60fps, giải mã luồng nền & giải phóng VRAM chủ động (`tv-native/src/image_loader.cpp`, `tv-native/src/gl_renderer.cpp`)
- **Chọn**: Luồng nền tải và giải mã JPEG khung kế tiếp (`photo` + `blur` khi ở `fit-blur`) bằng `stb_image` thành bộ đệm RGBA trên CPU trong lúc khung hiện tại đang chiếu. Luồng chính khoá VSync 60fps (`SDL_GL_SetSwapInterval(1)`) tải texture (`glTexImage2D`), vẽ đủ 5 bố cục ghép (`single`, `pair`, `trio`, `trio-cols`, `grid4`) với `fit-blur`/`fit-black`/`fill`, 6 kiểu chuyển cảnh (`fade`, `slide`, `push`, `cross-zoom`, `cut`, `random`), *Ken Burns* độc lập từng ô và gọi `glDeleteTextures()` xoá ngay texture khung cũ khi chuyển cảnh kết thúc (tối đa 2 khung trong VRAM). Bấm `Phải`/`Trái` liên tiếp hủy ngay chuyển cảnh đang chạy và nhảy gọn giữ đúng `FrameHistory`.
- **Loại bỏ**: Giải mã ảnh trên luồng render hoặc giữ cache texture vô hạn trên TV.
- **Lý do**: Xoá hoàn toàn khựng hình ở khung hình đầu và giữ mức RAM ổn định (~40–80MB) dù chạy liên tục nhiều giờ.

#### 4. Lớp phủ tiếng Việt tách hai góc dưới, thanh điều khiển nhanh & mã QR `/config` (`tv-native/src/text_renderer.cpp`, `tv-native/src/main.cpp`)
- **Chọn**: Dựng lớp phủ tiếng Việt bằng `stb_truetype` + font nhúng sẵn, tách 2 pill mỏng gọn sát mép `14px` ở hai góc dưới đối diện (đồng hồ hiện tại / `DD/MM/YYYY HH:mm`, `📍 địa điểm`, album, bộ đếm) có tự hoán đổi góc chống lưu ảnh. Trên TV giữ thanh điều khiển nhanh gọn nhẹ (Tạm dừng/Tiếp tục, Đổi bố cục, Bật/tắt *Ken Burns*, Đổi hiệu ứng, Hiện mã QR sang `/config`, Đổi Server, Thoát) mở bằng `OK`/`Play-Pause` hoặc di chuyển/nhấp Magic Remote, kèm gợi ý khởi động và `SDL_DisableScreenSaver()`.
- **Loại bỏ**: Dựng lại toàn bộ biểu mẫu cài đặt chi tiết (chọn nhiều thư mục, nhập min/max từng giây) trong OpenGL.
- **Lý do**: Cấu hình chi tiết trên điện thoại qua `/config` tiện hơn hẳn và đã đồng bộ tức thì qua SSE trong vòng 2 giây.

#### 5. Đóng gói song song `.ipk` Native & giữ nguyên bản Web dự phòng (`scripts/package-native-ipk.mjs`, `tv-native/webos/appinfo.json`)
- **Chọn**: Tạo gói `.ipk` ARMv7 (`dist/com.lgslideshow.app_2.0.0_arm.ipk`, `"type": "native"`, `"main": "lg-slideshow"`, `Architecture: arm`, quyền thực thi `0755`) qua `npm run build:native` và `npm run package:ipk:native`; giữ nguyên hoàn toàn `tv-app` web build, `npm run package:ipk` và bản trình duyệt dự phòng tại `http://<ip-pi>:3456`.
- **Loại bỏ**: Xoá bản giao diện Web TV cũ.
- **Lý do**: Đảm bảo luôn có đường quay lại an toàn nếu firmware cụ thể phát sinh lỗi.

#### 6. Bản đồ tệp (File Map)

| File | Responsibility |
|---|---|
| `server/src/discovery.ts` | UDP LAN discovery responder (cổng `41234`) phản hồi `LG_SLIDESHOW_DISCOVER_V1` |
| `server/src/index.ts` | Khởi chạy và dừng sạch `DiscoveryServer` cùng HTTP server |
| `tests/server/discovery.test.ts` | Kiểm thử phản hồi UDP discovery và đóng socket sạch |
| `tv-native/CMakeLists.txt` | Cấu hình build thư viện lõi `slideshow_core` + `ctest` host và binary `lg-slideshow` cho webOS |
| `tv-native/Dockerfile` | Image Docker cross-compile ARMv7 (`webosbrew/native-toolchain` + `SDL-webOS`) |
| `tv-native/third_party/` | Thư viện single-header (`stb_image.h`, `stb_truetype.h`, `json.hpp`, `qrcodegen.h`, `qrcodegen.c`) |
| `tv-native/assets/font.ttf` | Font TrueType hỗ trợ đầy đủ dấu tiếng Việt đóng gói kèm `.ipk` |
| `tv-native/webos/appinfo.json` | Manifest native webOS (`"type": "native"`, `"main": "lg-slideshow"`, `version: "2.0.0"`) |
| `tv-native/src/models.hpp` / `models.cpp` | Parse JSON `/api/slides` + `/api/settings`, `resolveSlideDurationSec`, `FrameHistory`, toạ độ 5 bố cục ghép ảnh |
| `tv-native/src/config_store.hpp` / `config_store.cpp` | Lưu/đọc bền vững `serverUrl` trong thư mục ghi được của app |
| `tv-native/src/net.hpp` / `net.cpp` | HTTP/1.1 client thuần POSIX, SSE background stream có reconnect backoff và UDP discovery client |
| `tv-native/src/image_loader.hpp` / `image_loader.cpp` | Hàng đợi luồng nền tải & giải mã JPEG bằng `stb_image` |
| `tv-native/src/gl_renderer.hpp` / `gl_renderer.cpp` | Engine OpenGL ES 2.0 60fps: 5 bố cục, nền mờ đục, 6 chuyển cảnh, Ken Burns độc lập từng ô và `glDeleteTextures` |
| `tv-native/src/text_renderer.hpp` / `text_renderer.cpp` | Atlas chữ tiếng Việt `stb_truetype`, lớp phủ 2 góc dưới, thanh tiến độ, Quick Bar, mã QR (`qrcodegen`) và bàn phím số IP |
| `tv-native/src/main.cpp` | Entrypoint SDL2 Wayland, xử lý `argv[1]` JSON, chống screensaver, D-pad/Magic Remote, SSE sync và vòng lặp 60fps |
| `tv-native/tests/core_tests.cpp` | Unit test C++ cho JSON, thời gian ngẫu nhiên, `FrameHistory`, hình học bố cục, HTTP/SSE, UTF-8 tiếng Việt và QR |
| `scripts/package-native-ipk.mjs` | Script đóng gói GNU `ar` tạo `dist/com.lgslideshow.app_2.0.0_arm.ipk` (quyền `0755`, kèm font/icon/lib) |
| `package.json` | Bổ sung script `build:native` và `package:ipk:native` |
| `tests/packaging/native-ipk.test.ts` | Kiểm tra gói `.ipk` native chứa ELF ARM hợp lệ (`\x7fELF`, machine `40`, mode `0755`), `type: "native"`, font và icon |

### Risks & Trade-offs

- **Tương thích Wayland/EGL thực tế trên LG UN7350PTD `04.64`**: cần kiểm chứng trực tiếp bằng cách cài `.ipk` lên TV thật qua webOS Dev Manager (nếu cần debug có thể chạy qua `jailer` trên SSH Dev Manager để xem log stdout/stderr).
- **Chỉnh cấu hình chi tiết trên điện thoại**: TV chỉ giữ Quick Control Bar + mã QR để đổi lấy độ gọn nhẹ và tốc độ hiển thị tối đa.
- **Tốc độ decode `stb_image`**: decode ảnh `960–1920px` trên luồng nền trong thời gian chiếu 10–30s (~80–250ms/ảnh) hoàn toàn dư giả và không ảnh hưởng 60fps trên luồng chính.

### Migration

- Cài `dist/com.lgslideshow.app_2.0.0_arm.ipk` sẽ nâng cấp `com.lgslideshow.app` từ `1.0.0` (web) lên `2.0.0` (native).
- Nếu muốn quay về bản web bất kỳ lúc nào, chỉ cần cài lại `dist/com.lgslideshow.app_1.0.0_all.ipk` hoặc mở `http://<ip-pi>:3456` trên trình duyệt TV.

### Open Questions

- Không có.

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
