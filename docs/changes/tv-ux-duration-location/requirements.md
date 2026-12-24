---
change: tv-ux-duration-location
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-013: Trích xuất toạ độ GPS từ siêu dữ liệu EXIF của ảnh ở chế độ chỉ đọc
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI trích xuất toạ độ địa lý GPS (vĩ độ và kinh độ hợp lệ) từ siêu dữ liệu EXIF của ảnh `JPG`, `JPEG` và `WebP` ở chế độ chỉ đọc và trả kèm thông tin ảnh khi khả dụng.

#### Scenario: Ảnh có gắn toạ độ GPS hợp lệ
- **WHEN** Media Server quét một tệp ảnh chứa thông tin GPS vĩ độ và kinh độ hợp lệ trong EXIF
- **THEN** dữ liệu ảnh trả về kèm cặp toạ độ GPS chính xác và tệp ảnh gốc trên USB không bị thay đổi

#### Scenario: Ảnh không có GPS hoặc dữ liệu GPS không hợp lệ
- **WHEN** Media Server quét một ảnh không có thông tin GPS hoặc giá trị toạ độ nằm ngoài phạm vi hợp lệ
- **THEN** ảnh vẫn được quét và trình chiếu bình thường với thông tin vị trí để trống

### REQ-MEDIA-SERVER-014: Chuyển đổi toạ độ GPS sang tên địa điểm bằng cơ chế kết hợp offline và tra cứu có lưu đệm
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI chuyển đổi toạ độ GPS sang tên địa điểm dễ đọc theo cơ chế kết hợp: trả về ngay tên tỉnh/thành hoặc điểm du lịch gần nhất từ bảng địa danh offline tích hợp sẵn (gồm 63 tỉnh/thành cùng các điểm du lịch chính Việt Nam và các thành phố lớn thế giới), đồng thời khi có Internet thì tra cứu chi tiết hơn ở chế độ nền và lưu đệm bền vững vào thư mục dữ liệu của server mà không bao giờ chặn việc quét ảnh hay trình chiếu.

#### Scenario: Không có kết nối Internet khi hiển thị ảnh có GPS
- **WHEN** Media Server xử lý ảnh có toạ độ GPS trong lúc Raspberry Pi không truy cập được Internet
- **THEN** hệ thống vẫn trả về tên địa điểm gần nhất từ bảng địa danh offline (ví dụ tên tỉnh/thành hoặc điểm du lịch) mà không gây lỗi hay chậm trình chiếu

#### Scenario: Tra cứu chi tiết nền và lưu đệm tái sử dụng
- **WHEN** Raspberry Pi có kết nối Internet và gặp toạ độ GPS chưa từng tra cứu chi tiết
- **THEN** hệ thống tra cứu tên địa điểm chi tiết ở chế độ nền, lưu đệm bền vững trong thư mục dữ liệu riêng (không ghi vào USB) để các lần chạy sau dùng lại ngay lập tức và thông báo cập nhật cho TV

### REQ-TV-SLIDESHOW-020: Hiển thị lối vào mở Cài đặt trực quan bằng con trỏ Magic Remote và gợi ý khởi động
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp nút mở nhanh Cài đặt / thanh điều khiển nổi trên góc màn hình mỗi khi người dùng di chuyển hoặc nhấp con trỏ Magic Remote trong lúc đang chiếu (tự ẩn sau vài giây không tương tác), đồng thời hiển thị gợi ý ngắn về cách mở Cài đặt khi mới bắt đầu trình chiếu.

#### Scenario: Di chuyển hoặc nhấp con trỏ Magic Remote khi đang xem ảnh
- **WHEN** slideshow đang phát toàn màn hình và người dùng di chuyển con trỏ hoặc bấm chuột/con trỏ vào màn hình
- **THEN** nút mở nhanh Cài đặt và thanh điều khiển xuất hiện rõ ràng ở góc màn hình để bấm mở trực tiếp bảng cài đặt, sau vài giây không tương tác thì tự động ẩn đi

#### Scenario: Mở ứng dụng lần đầu trong phiên
- **WHEN** ứng dụng TV bắt đầu hiển thị khung ảnh đầu tiên của phiên xem
- **THEN** hệ thống hiển thị một thông báo gợi ý ngắn hướng dẫn bấm `OK` hoặc di chuyển con trỏ để mở Cài đặt rồi tự động ẩn mà không che khuất nội dung lâu

### REQ-TV-SLIDESHOW-021: Hỗ trợ thời gian mỗi khung cố định hoặc ngẫu nhiên theo khoảng tuỳ chỉnh
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cho phép chọn chế độ thời gian mỗi khung gồm *Cố định* (tuỳ chỉnh số giây) và *Ngẫu nhiên theo khoảng* (`min–max` giây, hỗ trợ các mức nhanh như `10–30 giây` và nhập khoảng tuỳ chỉnh), sinh thời gian hiển thị độc lập cho từng khung và tự đảm bảo `min ≤ max` trong giới hạn hợp lệ.

#### Scenario: Chọn thời gian ngẫu nhiên từ 10 đến 30 giây
- **WHEN** người dùng bật chế độ thời gian *Ngẫu nhiên theo khoảng* với giá trị từ `10` đến `30` giây
- **THEN** mỗi khung hình khi hiển thị sẽ nhận một thời lượng ngẫu nhiên trong khoảng `10` đến `30` giây, bộ đếm và thanh tiến độ phản ánh đúng thời lượng thực tế của khung đó

#### Scenario: Nhập khoảng thời gian đảo ngược hoặc vượt biên
- **WHEN** người dùng nhập giá trị `min` lớn hơn `max` hoặc nằm ngoài giới hạn cho phép
- **THEN** hệ thống tự chuẩn hoá khoảng thời gian hợp lệ để slideshow luôn chuyển khung bình thường

### REQ-TV-SLIDESHOW-022: Hiển thị ngày giờ chụp và địa điểm ảnh gọn gàng trên lớp phủ góc màn hình
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị ngày giờ chụp đầy đủ và tên địa điểm chụp của ảnh gọn gàng trên lớp phủ góc màn hình khi các tuỳ chọn tương ứng đang bật; với khung ghép nhiều ảnh thì gộp các địa điểm hoặc ngày khác nhau gọn trên một dòng mà không che từng ô ảnh con.

#### Scenario: Khung đơn có cả ngày giờ chụp và địa điểm
- **WHEN** TV hiển thị một ảnh có cả thông tin ngày giờ chụp và tên địa điểm với các tuỳ chọn hiển thị đang bật
- **THEN** lớp phủ góc màn hình hiển thị rõ ngày, giờ chụp và tên địa điểm bên cạnh đồng hồ hoặc tên album theo cấu hình

#### Scenario: Khung ghép nhiều ảnh có địa điểm khác nhau
- **WHEN** TV hiển thị khung ghép gồm nhiều ảnh chụp tại các địa điểm hoặc ngày khác nhau
- **THEN** lớp phủ góc màn hình gộp gọn các địa điểm/ngày không trùng lặp trên một dòng sạch sẽ và không chèn chữ lên từng ô ảnh con

### REQ-SETTINGS-SYNC-006: Lưu trữ và đồng bộ cấu hình thời gian ngẫu nhiên cùng tuỳ chọn hiển thị địa điểm
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững, cho phép chỉnh trên cả bảng cài đặt TV lẫn trang điện thoại `/config`, và đồng bộ hai chiều trong vòng 2 giây các tuỳ chọn chế độ thời gian (*Cố định* / *Ngẫu nhiên*), khoảng thời gian tối thiểu–tối đa (`min–max` giây) và bật/tắt hiển thị địa điểm ảnh, đồng thời tương thích ngược với các tệp cấu hình cũ.

#### Scenario: Chỉnh khoảng thời gian ngẫu nhiên trên điện thoại `/config`
- **WHEN** người dùng chuyển sang chế độ *Ngẫu nhiên theo khoảng*, đặt `10` đến `30` giây và tắt hiển thị địa điểm trên `/config`
- **THEN** Media Server lưu bền vững thay đổi và TV áp dụng thiết lập mới trong vòng 2 giây

#### Scenario: Khởi động lại với tệp cấu hình cũ
- **WHEN** Media Server đọc tệp cấu hình phiên bản cũ chưa có các trường chế độ thời gian, khoảng ngẫu nhiên hoặc hiển thị địa điểm
- **THEN** hệ thống giữ nguyên `slideDurationSec` cũ, mặc định chế độ *Cố định*, khoảng ngẫu nhiên `10–30` giây và bật hiển thị địa điểm mà không mất dữ liệu cũ

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
