---
change: instant-background-preload
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-023: Làm nóng bộ đệm ưu tiên đúng thứ tự khung sắp chiếu của các thiết bị đang hoạt động
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI ưu tiên làm nóng bộ đệm đĩa cho ít nhất `10` khung sắp chiếu kế tiếp theo đúng danh sách khung và đúng kích thước ô thực tế của từng thiết bị TV đang hoạt động (trước khi quét phần còn lại của thư viện), đồng thời vẫn giữ giới hạn xử lý tài nguyên an toàn cho Raspberry Pi 2 và luôn nhường ưu tiên tức thời cho yêu cầu tải khung trực tiếp từ TV.

#### Scenario: Thiết bị TV đang xem danh sách khung ở chế độ Smart Auto
- **WHEN** một thiết bị TV hoặc Simulator đang kết nối với cấu hình bố cục riêng (ví dụ *Smart Auto* có các ô ghép 2–3 ảnh)
- **THEN** Media Server ưu tiên làm nóng trước tối thiểu `10` khung sắp chiếu kế tiếp của đúng thiết bị đó ở đúng độ phân giải ô (kèm nền mờ nếu thiết bị bật *Fit nền mờ*) thay vì chỉ làm nóng hồ sơ mặc định

#### Scenario: Có yêu cầu tải tức thời khi đang làm nóng nền
- **WHEN** người dùng bấm chuyển khung trên TV đúng lúc bộ đệm đang làm nóng nền
- **THEN** yêu cầu tải khung trực tiếp được xử lý trước tác vụ làm nóng nền mà không gây treo hay vượt giới hạn tài nguyên của máy chủ

### REQ-TV-SLIDESHOW-055: Tải nền 2–3 khung kế tiếp, dự báo đổi từng ô và bộ đệm lùi trên TV gốc
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Ứng dụng TV gốc (và Simulator macOS) PHẢI tải và giải mã nền trước `2–3` khung sắp chiếu kế tiếp ở mức ưu tiên thấp (kèm dự báo tải trước ô ảnh kế tiếp khi bật chế độ đổi từng ô khung ghép) và giữ bộ đệm nhớ tạm có giới hạn cứng an toàn cho cả khung sắp tới lẫn `1–2` khung vừa xem, bảo đảm chuyển cảnh tự động hoặc bấm `Phải`/`Trái` diễn ra gần như tức thì mà không làm tăng bộ nhớ không kiểm soát.

#### Scenario: Chuyển cảnh tự động hoặc bấm Phải/Trái trên slideshow đang chạy
- **WHEN** slideshow chạy liên tục ở chế độ đổi cả khung hoặc đổi từng ô và người dùng chờ tự chuyển cảnh hoặc bấm `Phải` rồi `Trái` để quay lại
- **THEN** khung/ô kế tiếp và `1–2` khung vừa xem đã sẵn sàng trong bộ đệm nên chuyển cảnh bắt đầu ngay lập tức không hiện nhãn chờ tải

#### Scenario: Chạy kéo dài qua nhiều chục khung trên TV LG webOS 5.0
- **WHEN** slideshow trình chiếu liên tục qua hàng chục khung ghép nhiều ảnh
- **THEN** bộ đệm giải mã luôn bị chặn bởi giới hạn số lượng khung an toàn và giải phóng đúng các khung cũ nhất, không gây tràn bộ nhớ hay giật khung hình

### REQ-TV-SLIDESHOW-056: Tải nền nhẹ 2–3 khung sắp tới trên TV Web mà không vượt quá giới hạn DOM
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Ứng dụng TV Web dự phòng PHẢI kích hoạt tải nền mức ưu tiên thấp cho `2–3` khung sắp chiếu kế tiếp (bao gồm ô ảnh kế tiếp khi bật đổi từng ô) để làm nóng bộ đệm trình duyệt và bộ đệm đĩa trên Media Server, trong khi vẫn giữ tối đa `2` tầng khung giải mã trong cây hiển thị để bảo đảm độ ổn định bộ nhớ trên Chromium 68.

#### Scenario: Xem slideshow trên trình duyệt web TV hoặc gói Web TV
- **WHEN** một khung ảnh hoàn tất hiển thị trên ứng dụng TV Web
- **THEN** hệ thống âm thầm tải nền `2–3` khung sắp tới ở mức ưu tiên thấp mà không tạo thêm quá `2` tầng khung giải mã đồng thời trong cây hiển thị

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
