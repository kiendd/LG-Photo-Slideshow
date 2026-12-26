---
id: product.tv-slideshow
title: TV Slideshow
type: domain
domain: tv-slideshow
parent: product
status: draft
updated: 2026-12-26
source_changes: [2026-12-26-fix-native-pending-frame-livelock, 2026-12-26-tv-lifecycle-back-config-reset, 2026-12-26-fix-hide-root-placeholder-album, 2026-12-26-instant-background-preload, 2026-12-26-lg-webos-brand-logo]
---

# TV Slideshow

## Summary

TV Slideshow là ứng dụng trình chiếu ảnh chạy trên TV LG UN7350PTD (webOS 5.0 / Chromium 68, màn hình 4K UHD LCD). Ứng dụng tự phát slideshow khi mở, hỗ trợ ghép nhiều ảnh thông minh, chuyển cảnh mượt, điều khiển bằng remote TV và tự phục hồi khi gián đoạn mạng hoặc nguồn USB.

## Problem & Goals

Ứng dụng phát ảnh mặc định trên webOS thiếu cơ chế ghép nhiều ảnh dọc cho khung màn hình 16:9 và có ít lựa chọn hiệu ứng hoặc điều khiển linh hoạt. Ứng dụng cần chạy ổn định trên engine Chromium 68 của TV mà không đòi hỏi quyền root.

- **Khởi động nhanh**: tự động phát slideshow theo cấu hình gần nhất ngay khi mở ứng dụng.
- **Bố cục hợp khung 16:9**: tự ghép 2–3 ảnh dọc cạnh nhau hoặc chọn bố cục thủ công để giảm viền đen.
- **Chịu lỗi êm ái**: không văng ứng dụng khi mất mạng LAN hoặc rút USB tạm thời.

## Users & Use Cases

- **Người xem trong gia đình**: mở ứng dụng từ TV để xem ảnh ngay; dùng phím điều hướng D-pad hoặc Magic Remote để lùi/tới khung, tạm dừng, mở cài đặt và ẩn/hiện thông tin ảnh.
- **Người dùng dự phòng**: mở trực tiếp URL của Media Server bằng trình duyệt web tích hợp trên TV khi không dùng gói `.ipk`.

## Requirements

### REQ-TV-SLIDESHOW-050: Không treo vòng lặp tải khung và tự phục hồi khi khung tiếp theo tải chậm hoặc lỗi
**Status**: active
**Statement**: Hệ thống PHẢI giữ yên bộ đếm thời gian ở cuối khung hiện tại (không quay lại từ đầu và không phát sinh yêu cầu chuyển khung lặp vô hạn) trong khi đang chờ tải khung hoặc ô ảnh tiếp theo trên ứng dụng TV gốc, bảo đảm khung ưu tiên chờ hiển thị không bị loại khỏi bộ đệm tải nền, và tự thử lại hoặc bỏ qua khung lỗi kèm thông báo ngắn gọn không che toàn màn hình.

#### Scenario: Khung tiếp theo tải chậm hơn thời lượng slide hoặc tải lỗi
- **WHEN** slideshow hết thời lượng hiển thị và đang hiển thị *"Đang tải khung tiếp theo..."* nhưng khung tiếp theo tải chậm hơn thời lượng khung hoặc giải mã thất bại
- **THEN** bộ đếm thời gian giữ ở mức đầy mà không chạy lại trên cùng slide, khung ưu tiên không bị xoá mất khỏi hàng đợi tải nền, và nếu tải/giải mã thất bại thì ứng dụng tự chuyển sang khung hợp lệ tiếp theo (hoặc hiển thị thông báo lỗi ngắn và thử lại sau vài giây nếu không có khung thay thế)

### REQ-TV-SLIDESHOW-051: Tắt nhạc nền tức thì khi thoát ứng dụng hoặc đưa xuống nền
**Status**: active
**Statement**: Hệ thống PHẢI ngắt tiếng nhạc nền ngay lập tức và tạm dừng trình chiếu khi ứng dụng bị ẩn hoặc người dùng bấm `Home`/chuyển sang ứng dụng khác (tự phát tiếp khi quay lại), đồng thời tắt hoàn toàn âm thanh trong vòng `100ms`, giải phóng tài nguyên âm thanh và kết thúc tiến trình sạch sẽ khi người dùng chọn *Thoát* hoặc đóng cửa sổ mà không bị treo chờ tải mạng.

#### Scenario: Bấm Home hoặc chuyển tạm sang ứng dụng khác trên TV
- **WHEN** slideshow đang phát nhạc nền và người dùng bấm `Home` hoặc chuyển sang ứng dụng khác
- **THEN** nhạc nền tắt tiếng ngay lập tức và bộ đếm chuyển khung tạm dừng; khi người dùng mở lại ứng dụng từ danh sách gần đây thì trình chiếu và nhạc nền tự phát tiếp

#### Scenario: Chọn Thoát ứng dụng hoặc đóng cửa sổ khi đang tải nhạc/ảnh
- **WHEN** người dùng xác nhận *Thoát* trong ứng dụng (hoặc đóng cửa sổ Simulator/đóng ứng dụng từ hệ thống) ngay cả trong lúc đang tải tệp ảnh hoặc MP3
- **THEN** nhạc nền tắt hoàn toàn trong vòng `100ms`, không còn âm thanh chạy ngầm và tiến trình ứng dụng kết thúc sạch sẽ không bị treo chờ

### REQ-TV-SLIDESHOW-052: Tiếp nhận trực tiếp phím Back trên màn hình Cài đặt và các hộp thoại phụ
**Status**: active
**Statement**: Hệ thống PHẢI tiếp nhận trực tiếp phím `Back` từ điều khiển từ xa trên TV để điều hướng lùi bên trong ứng dụng thay vì để hệ điều hành thoát ứng dụng; trong màn hình *Cài đặt* thì lùi đúng 2 tầng (*Tuỳ chỉnh chi tiết* → *Chế độ trình chiếu* → đóng về trình chiếu), tại các hộp thoại phụ hoặc màn hình nhập máy chủ thì đóng về trình chiếu, và chỉ hiển thị hộp thoại hỏi thoát khi đang xem ảnh toàn màn hình.

#### Scenario: Bấm Back khi đang ở màn hình Cài đặt 2 tầng
- **WHEN** người dùng đang ở tầng *Tuỳ chỉnh chi tiết* của màn hình *Cài đặt* và bấm phím `Back` trên Remote TV
- **THEN** ứng dụng quay về tầng *Chế độ trình chiếu* mà không thoát app; bấm `Back` thêm lần nữa sẽ đóng màn hình *Cài đặt* để quay lại trình chiếu ảnh

#### Scenario: Bấm Back khi đang ở hộp thoại phụ hoặc đang xem ảnh toàn màn hình
- **WHEN** người dùng bấm `Back` tại thanh điều khiển nhanh, hộp thoại mã QR hoặc màn hình đổi máy chủ (khi đã có kết nối trước đó)
- **THEN** ứng dụng đóng hộp thoại hiện tại để quay lại trình chiếu; chỉ khi đang ở chế độ xem ảnh toàn màn hình thì phím `Back` mới mở hộp thoại xác nhận thoát ứng dụng

### REQ-TV-SLIDESHOW-053: Lưu trữ cấu hình bền vững trên môi trường sandbox TV và áp dụng đầy đủ lúc khởi động
**Status**: active
**Statement**: Hệ thống PHẢI tự chọn vị trí lưu trữ cục bộ có quyền ghi bền vững trên môi trường TV để ghi nhớ ổn định địa chỉ máy chủ, mã định danh thiết bị và toàn bộ cấu hình người dùng qua các lần đóng/mở ứng dụng, đồng thời áp dụng ngay mọi thiết lập đã lưu (bao gồm trạng thái bật/tắt, âm lượng, thứ tự phát nhạc nền và các tuỳ chọn hiển thị) ngay khi khởi động ứng dụng trước khi hoàn tất đồng bộ từ máy chủ.

#### Scenario: Thoát hoàn toàn rồi mở lại ứng dụng trên TV
- **WHEN** người dùng thay đổi bố cục, hiệu ứng, thư mục ảnh và âm lượng nhạc nền, thoát hoàn toàn ứng dụng rồi mở lại trên TV
- **THEN** ứng dụng giữ nguyên mã thiết bị cũ, tự kết nối lại đúng máy chủ trước đó và khôi phục đầy đủ toàn bộ cấu hình đã lưu (gồm cả bật/tắt và âm lượng nhạc nền)

#### Scenario: Khởi động khi thư mục lưu trữ mặc định không có quyền ghi
- **WHEN** thư mục mặc định trong môi trường sandbox trên TV không cho phép ghi tệp
- **THEN** ứng dụng tự chuyển sang vị trí lưu trữ cục bộ dự phòng có quyền ghi hợp lệ mà không làm mất cấu hình giữa các phiên mở lại và không báo lỗi che màn hình

### REQ-TV-SLIDESHOW-054: Ẩn tên album giữ chỗ Root đối với ảnh không nằm trong thư mục con
**Status**: active
**Statement**: Hệ thống PHẢI không gán và không hiển thị tên album giữ chỗ kỹ thuật (*Root* / *root*) trên thanh thông tin ảnh đối với các ảnh đặt trực tiếp ở thư mục gốc USB hoặc trực tiếp trong `photo/`, trong khi vẫn hiển thị đầy đủ tên album thật của các ảnh nằm trong thư mục con khi tuỳ chọn *Hiện tên album* đang bật.

#### Scenario: Ảnh ở thư mục gốc không hiện chữ Root khi bật Hiện tên album
- **WHEN** người dùng bật tuỳ chọn *Hiện tên album* và ảnh đang chiếu nằm trực tiếp ở gốc USB hoặc trực tiếp trong `photo/` (hoặc nhận dữ liệu cũ có nhãn `Root`)
- **THEN** lớp phủ thông tin trên TV (cả bản gốc lẫn bản Web) bỏ qua nhãn giữ chỗ `Root` và chỉ hiển thị tên album thật khi ảnh nằm trong thư mục con

### REQ-TV-SLIDESHOW-055: Tải nền 2–3 khung kế tiếp, dự báo đổi từng ô và bộ đệm lùi trên TV gốc
**Status**: active
**Statement**: Ứng dụng TV gốc (và Simulator macOS) PHẢI tải và giải mã nền trước `2–3` khung sắp chiếu kế tiếp ở mức ưu tiên thấp (kèm dự báo tải trước ô ảnh kế tiếp khi bật chế độ đổi từng ô khung ghép) và giữ bộ đệm nhớ tạm có giới hạn cứng an toàn cho cả khung sắp tới lẫn `1–2` khung vừa xem, bảo đảm chuyển cảnh tự động hoặc bấm `Phải`/`Trái` diễn ra gần như tức thì mà không làm tăng bộ nhớ không kiểm soát.

#### Scenario: Chuyển cảnh tự động hoặc bấm Phải/Trái trên slideshow đang chạy
- **WHEN** slideshow chạy liên tục ở chế độ đổi cả khung hoặc đổi từng ô và người dùng chờ tự chuyển cảnh hoặc bấm `Phải` rồi `Trái` để quay lại
- **THEN** khung/ô kế tiếp và `1–2` khung vừa xem đã sẵn sàng trong bộ đệm nên chuyển cảnh bắt đầu ngay lập tức không hiện nhãn chờ tải

#### Scenario: Chạy kéo dài qua nhiều chục khung trên TV LG webOS 5.0
- **WHEN** slideshow trình chiếu liên tục qua hàng chục khung ghép nhiều ảnh
- **THEN** bộ đệm giải mã luôn bị chặn bởi giới hạn số lượng khung an toàn và giải phóng đúng các khung cũ nhất, không gây tràn bộ nhớ hay giật khung hình

### REQ-TV-SLIDESHOW-056: Tải nền nhẹ 2–3 khung sắp tới trên TV Web mà không vượt quá giới hạn DOM
**Status**: active
**Statement**: Ứng dụng TV Web dự phòng PHẢI kích hoạt tải nền mức ưu tiên thấp cho `2–3` khung sắp chiếu kế tiếp (bao gồm ô ảnh kế tiếp khi bật đổi từng ô) để làm nóng bộ đệm trình duyệt và bộ đệm đĩa trên Media Server, trong khi vẫn giữ tối đa `2` tầng khung giải mã trong cây hiển thị để bảo đảm độ ổn định bộ nhớ trên Chromium 68.

#### Scenario: Xem slideshow trên trình duyệt web TV hoặc gói Web TV
- **WHEN** một khung ảnh hoàn tất hiển thị trên ứng dụng TV Web
- **THEN** hệ thống âm thầm tải nền `2–3` khung sắp tới ở mức ưu tiên thấp mà không tạo thêm quá `2` tầng khung giải mã đồng thời trong cây hiển thị

### REQ-TV-SLIDESHOW-057: Bộ nhận diện logo, biểu tượng trong suốt và màn hình chờ chuẩn phong cách LG webOS TV
**Status**: active
**Statement**: Hệ thống PHẢI đóng gói và hiển thị thống nhất biểu tượng ứng dụng dạng vector màu trắng trên nền trong suốt (hình khung ảnh ghép xếp lớp kết hợp nút phát) ở kích thước `80×80` và `130×130` trên nền màu đỏ rượu đặc trưng LG (`#A50034`), kèm màn hình chờ khởi động `1920×1080` mang logo tối giản trên cả gói ứng dụng TV gốc lẫn TV Web, đồng thời hiển thị đồng bộ favicon và biểu tượng ứng dụng trên trang cấu hình điện thoại `/config`.

#### Scenario: Hiển thị biểu tượng trên thanh Home Launcher của TV LG webOS
- **WHEN** người dùng cài đặt gói ứng dụng TV gốc hoặc TV Web lên TV LG webOS và xem biểu tượng trên thanh Home Launcher
- **THEN** thẻ ứng dụng hiển thị màu nền đỏ rượu `#A50034` với biểu tượng khung ảnh ghép + nút phát màu trắng trên nền trong suốt sắc nét ở cả cỡ `80×80` lẫn `130×130`, không lộ viền hộp vuông lệch màu

#### Scenario: Khởi chạy ứng dụng trên TV và mở trang cấu hình điện thoại
- **WHEN** người dùng mở ứng dụng trên TV LG hoặc mở trang cấu hình điện thoại `/config`
- **THEN** TV hiển thị màn hình chờ `1920×1080` có logo tối giản thay cho màn đen trống, và trang `/config` hiển thị đồng bộ biểu tượng ứng dụng cùng favicon trên tab trình duyệt

## Behavior Details

Các yêu cầu chi tiết được đặc tả trong delta `initial-slideshow-system` và sẽ được hợp nhất khi đóng thay đổi.

## Interfaces & Data

- **Thiết bị mục tiêu**: LG UN7350PTD, firmware `04.64`, webOS 5.0, Chromium 68, độ phân giải 4K UHD (`3840×2160`).
- **Hình thức phân phối**: gói `.ipk` cài qua Developer Mode và giao diện web tương thích trình duyệt tích hợp trên TV.
- **Đầu vào điều khiển**: D-pad (Trái/Phải/Lên/Xuống/OK/Back), phím Play/Pause, Info và con trỏ Magic Remote.

## Out of Scope

- Không hỗ trợ phát video, ảnh GIF động hoặc nhạc nền.
- Không đọc trực tiếp cổng USB gắn trên TV.
- Không phát hành công khai lên LG Content Store.

## Implementation Map

| Requirement | Code | Tests |
|---|---|---|
| REQ-TV-SLIDESHOW-050 | tv-native/src/models.hpp, tv-native/src/models.cpp, tv-native/src/image_loader.hpp, tv-native/src/image_loader.cpp, tv-native/src/main.cpp | tv-native/tests/core_tests.cpp |
| REQ-TV-SLIDESHOW-051 | tv-native/src/audio_player.hpp, tv-native/src/audio_player.cpp, tv-native/src/net.hpp, tv-native/src/net.cpp, tv-native/src/image_loader.cpp, tv-native/src/main.cpp, tv-app/src/overlay.ts, tv-app/src/main.ts | tv-native/tests/core_tests.cpp, tests/tv/remote-overlay.test.ts |
| REQ-TV-SLIDESHOW-052 | tv-native/src/models.hpp, tv-native/src/models.cpp, tv-native/src/main.cpp, tv-app/src/remote.ts, tv-app/src/main.ts | tv-native/tests/core_tests.cpp, tests/tv/remote-overlay.test.ts |
| REQ-TV-SLIDESHOW-053 | tv-native/src/config_store.hpp, tv-native/src/config_store.cpp, tv-native/src/main.cpp | tv-native/tests/core_tests.cpp |
| REQ-TV-SLIDESHOW-054 | server/src/scanner.ts, tv-app/src/overlay.ts, tv-native/src/models.cpp | tests/server/scanner.test.ts, tests/tv/remote-overlay.test.ts, tv-native/tests/core_tests.cpp |
| REQ-TV-SLIDESHOW-055 | tv-native/src/models.hpp, tv-native/src/models.cpp, tv-native/src/image_loader.hpp, tv-native/src/image_loader.cpp, tv-native/src/main.cpp | tv-native/tests/core_tests.cpp |
| REQ-TV-SLIDESHOW-056 | tv-app/src/collage.ts, tv-app/src/transitions.ts, tv-app/src/main.ts | tests/tv/collage-playlist.test.ts |
| REQ-TV-SLIDESHOW-057 | scripts/generate-brand-assets.py, assets/brand/logo.svg, assets/brand/favicon.svg, assets/brand/icon.png, assets/brand/largeIcon.png, assets/brand/splashBackground.png, tv-native/webos/appinfo.json, tv-app/webos/appinfo.json, scripts/package-native-ipk.mjs, scripts/package-ipk.mjs, scripts/build.mjs, mobile-ui/public/index.html, mobile-ui/public/styles.css | tests/packaging/ipk-chrome68.test.ts, tests/packaging/native-ipk.test.ts |

## Open Questions

- **Hiệu quả chống screensaver**: cần kiểm thử thực tế trên LG UN7350PTD firmware `04.64` trong phiên trình chiếu kéo dài.

## Change Log

| Date | Change | Summary |
|---|---|---|
| 2026-12-24 | initial-slideshow-system | Khởi tạo khung PRD domain TV Slideshow (draft) |
| 2026-12-26 | fix-native-pending-frame-livelock | Ngăn vòng lặp bộ đếm thời gian khi chờ tải khung và tự phục hồi khi tải/giải mã lỗi trên ứng dụng TV gốc (REQ-TV-SLIDESHOW-050) |
| 2026-12-26 | tv-lifecycle-back-config-reset | Tắt nhạc nền tức thì khi ẩn/thoát app, bắt phím Back webOS và lưu bền vững cấu hình trên sandbox TV (REQ-TV-SLIDESHOW-051..053) |
| 2026-12-26 | fix-hide-root-placeholder-album | Bỏ gán và ẩn tên album giữ chỗ Root trên Media Server và lớp phủ TV (REQ-TV-SLIDESHOW-054) |
| 2026-12-26 | instant-background-preload | Tải nền đón đầu đa tầng trên TV gốc (LRU 5 khung) và TV Web (prefetch không tăng DOM) (REQ-TV-SLIDESHOW-055..056) |
| 2026-12-26 | lg-webos-brand-logo | Thiết kế bộ nhận diện logo vector trắng trên nền đỏ LG #A50034, màn hình chờ 1920×1080 và favicon/logo trang /config (REQ-TV-SLIDESHOW-057) |
