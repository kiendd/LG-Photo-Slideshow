---
change: tv-memory-and-responsiveness
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-007: Cung cấp và lưu đệm ảnh kích thước tối ưu cho ô ghép
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ giảm kích thước và lưu bộ nhớ đệm ảnh ở các mức tối ưu cho ô ghép (`960px` và `1280px`) bên cạnh hai mức toàn khung (`1920px` và `3840px`).

#### Scenario: Ứng dụng TV yêu cầu ảnh cho ô ghép nhỏ
- **WHEN** ứng dụng TV gửi yêu cầu lấy ảnh với mức kích thước tối đa là `960px`
- **THEN** Media Server trả về ảnh đã xoay đúng EXIF có cạnh lớn nhất không vượt quá `960px` và phục vụ lại từ bộ nhớ đệm ở các lần yêu cầu sau

#### Scenario: Giữ nguyên các mức kích thước toàn khung
- **WHEN** ứng dụng TV gửi yêu cầu với mức `1920px` hoặc `3840px`
- **THEN** Media Server trả về đúng ảnh có cạnh lớn nhất tương ứng với mức được yêu cầu

### REQ-MEDIA-SERVER-008: Cung cấp biến thể ảnh nền mờ siêu nhẹ tạo sẵn từ server
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp và lưu bộ nhớ đệm phiên bản ảnh nền đã làm mờ sẵn có cạnh lớn nhất không vượt quá `160px` để TV sử dụng trực tiếp ở chế độ *Fit nền mờ*.

#### Scenario: Yêu cầu ảnh nền mờ cho khung Fit nền mờ
- **WHEN** ứng dụng TV yêu cầu biến thể ảnh nền mờ cho một ảnh hợp lệ
- **THEN** Media Server trả về ảnh đã làm mờ sẵn với cạnh lớn nhất không quá `160px` và lưu lại trong bộ nhớ đệm đĩa

#### Scenario: Ảnh hỏng khi yêu cầu biến thể nền mờ
- **WHEN** ứng dụng TV yêu cầu biến thể nền mờ cho một tệp ảnh bị hỏng
- **THEN** Media Server ghi nhận lỗi vào nhật ký, trả trạng thái bỏ qua an toàn và không làm gián đoạn server

### REQ-TV-SLIDESHOW-010: Yêu cầu đúng kích thước ảnh theo ô ghép và dùng ảnh nền mờ tạo sẵn
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI yêu cầu mức kích thước ảnh phù hợp với số ô đang ghép trong khung hình và sử dụng trực tiếp biến thể ảnh nền mờ tạo sẵn từ server thay vì làm mờ ảnh lớn trực tiếp trên TV.

#### Scenario: Khung ghép 3 hoặc 4 ảnh
- **WHEN** ứng dụng TV hiển thị khung ghép `3 ảnh` hoặc `lưới 2×2`
- **THEN** ứng dụng yêu cầu từng ảnh ở mức `960px` thay vì `1920px` hoặc `3840px`

#### Scenario: Khung ghép 2 ảnh và khung đơn
- **WHEN** ứng dụng TV hiển thị khung `2 ảnh song song` hoặc `1 ảnh` toàn màn hình
- **THEN** ứng dụng yêu cầu mức `1280px` cho khung 2 ảnh và dùng đúng độ phân giải đã cấu hình cho khung 1 ảnh

#### Scenario: Hiển thị chế độ Fit nền mờ
- **WHEN** người dùng chọn chế độ xử lý viền *Fit nền mờ*
- **THEN** TV tải và hiển thị biến thể ảnh nền mờ tạo sẵn từ server ở phía sau ảnh chính nguyên vẹn

### REQ-TV-SLIDESHOW-011: Giải phóng chủ động bộ nhớ ảnh trên TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI giải phóng chủ động tài nguyên ảnh của khung đã ẩn ngay sau khi kết thúc chuyển cảnh, giải phóng tài nguyên preload đã dùng xong và không giữ quá 2 khung hoạt động trong bộ nhớ hiển thị.

#### Scenario: Hoàn tất chuyển sang khung ảnh mới
- **WHEN** hiệu ứng chuyển cảnh từ khung cũ sang khung mới kết thúc
- **THEN** toàn bộ tham chiếu ảnh của khung cũ được gỡ bỏ khỏi bộ nhớ hiển thị ngay sau khi khung cũ ẩn

#### Scenario: Chuyển nhiều khung liên tiếp
- **WHEN** slideshow chạy liên tục qua nhiều chục khung ảnh
- **THEN** bộ nhớ hiển thị luôn giữ tối đa 2 khung hoạt động và các đối tượng ảnh preload của khung đã cũ được giải phóng ngay khi nạp lượt preload mới

### REQ-TV-SLIDESHOW-012: Tạm dừng hiệu ứng nền khi mở menu bằng Remote TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tự động tạm dừng chuyển cảnh, chuyển động Ken Burns và bộ đếm chuyển khung ngay khi mở thanh điều khiển, bảng cài đặt, mã QR hoặc hộp thoại thoát, và tự động chạy tiếp khi đóng nếu trước đó không ở trạng thái tạm dừng thủ công.

#### Scenario: Mở bảng cài đặt trong lúc slideshow đang chạy
- **WHEN** người dùng bấm `OK` để mở thanh điều khiển hoặc mở bảng cài đặt trong khi slideshow đang tự động chiếu
- **THEN** bộ đếm thời gian và chuyển động nền tạm dừng ngay lập tức, sau đó tự động tiếp tục từ phần thời gian còn lại khi người dùng đóng toàn bộ menu

#### Scenario: Đóng menu khi người dùng đã tạm dừng thủ công trước đó
- **WHEN** người dùng tạm dừng thủ công rồi mở và đóng bảng cài đặt
- **THEN** slideshow vẫn giữ nguyên trạng thái tạm dừng thủ công

### REQ-TV-SLIDESHOW-013: Điều hướng Remote hai chiều và cập nhật lớp phủ nhẹ
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ điều hướng tiêu điểm theo đúng cả hai chiều hàng và cột trong bảng cài đặt dạng lưới, hiển thị khung tiêu điểm rõ ràng và cập nhật đồng hồ cùng bộ đếm ngược mà không dựng lại toàn bộ lớp phủ thông tin mỗi giây.

#### Scenario: Bấm phím mũi tên trong bảng cài đặt 2 cột
- **WHEN** người dùng đang đứng ở một mục trong bảng cài đặt dạng lưới 2 cột và bấm `Lên`, `Xuống`, `Trái` hoặc `Phải`
- **THEN** tiêu điểm di chuyển đúng sang mục kề trên, kề dưới, kề trái hoặc kề phải tương ứng với vị trí hiển thị trên màn hình

#### Scenario: Cập nhật đồng hồ và bộ đếm mỗi giây
- **WHEN** lớp phủ thông tin hiển thị đồng hồ và bộ đếm ngược `Còn Xs`
- **THEN** hệ thống chỉ cập nhật nội dung văn bản của phần tử đồng hồ và thông tin phụ thay vì xoá và tạo lại cấu trúc lớp phủ mỗi giây

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
