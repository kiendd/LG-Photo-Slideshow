---
change: smooth-tv-transitions
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-012: Cung cấp ảnh nền mờ làm tối sẵn siêu nhẹ cho hiển thị đục trên TV
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI tạo sẵn và lưu bộ nhớ đệm biến thể ảnh nền mờ có cạnh lớn nhất không vượt quá `128px` đã được làm tối sẵn độ sáng để TV hiển thị trực tiếp dạng đục không cần trộn độ mờ thời gian thực ở chế độ *Fit nền mờ*.

#### Scenario: Yêu cầu biến thể nền mờ hợp lệ
- **WHEN** ứng dụng TV yêu cầu biến thể ảnh nền mờ cho một ảnh hợp lệ
- **THEN** Media Server trả về ảnh có cạnh lớn nhất không quá `128px` đã được làm mờ và làm tối sẵn, đồng thời lưu lại trong bộ nhớ đệm đĩa để tái sử dụng

#### Scenario: Ảnh hỏng khi yêu cầu biến thể nền mờ làm tối sẵn
- **WHEN** ứng dụng TV yêu cầu biến thể nền mờ cho một tệp ảnh bị hỏng
- **THEN** Media Server ghi nhận lỗi vào nhật ký, trả trạng thái bỏ qua an toàn và không làm gián đoạn hoạt động của server

### REQ-TV-SLIDESHOW-016: Chuẩn bị và giải mã sẵn khung ảnh kế tiếp trên tầng ẩn trước khi chuyển cảnh
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tải và giải mã hoàn chỉnh toàn bộ ảnh của khung kế tiếp vào tầng hiển thị ẩn trước khi kích hoạt hiệu ứng chuyển cảnh, bảo đảm khung mới đã sẵn sàng hiển thị ngay từ khung hình đầu tiên của chuyển cảnh.

#### Scenario: Chuyển cảnh tự động khi khung kế tiếp đã chuẩn bị sẵn
- **WHEN** hết thời gian hiển thị khung hiện tại và khung kế tiếp đã hoàn tất tải cùng giải mã trên tầng ẩn
- **THEN** hiệu ứng chuyển cảnh bắt đầu trơn tru ngay lập tức mà không xảy ra khựng giải mã ở khung hình đầu

#### Scenario: Chuyển khung khi khung kế tiếp chưa giải mã xong
- **WHEN** đến lượt chuyển khung nhưng ảnh của khung kế tiếp chưa hoàn tất tải hoặc giải mã
- **THEN** hệ thống chờ khung mới giải mã xong rồi mới kích hoạt chuyển cảnh, đồng thời hiện dấu hiệu đang tải nếu thời gian chờ vượt ngưỡng ngắn

### REQ-TV-SLIDESHOW-017: Tách pha chuyển cảnh khỏi Ken Burns và tránh vẽ lại lớp phủ giữa chuyển cảnh
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI giữ từng ô ảnh riêng lẻ để bảo toàn Ken Burns độc lập cho từng ô, đồng thời đóng băng chuyển động Ken Burns của khung cũ khi bắt đầu chuyển cảnh, chỉ kích hoạt Ken Burns của khung mới cùng bộ đếm và thanh tiến độ sau khi chuyển cảnh kết thúc.

#### Scenario: Chuyển cảnh giữa hai khung ghép nhiều ảnh khi đang bật Ken Burns
- **WHEN** slideshow chuyển từ khung ghép hiện tại sang khung ghép tiếp theo trong chế độ bật Ken Burns
- **THEN** chuyển động Ken Burns của khung cũ dừng ngay lúc bắt đầu chuyển cảnh, chỉ hiệu ứng chuyển cảnh chạy trong suốt thời lượng chuyển cảnh, và sau khi chuyển cảnh kết thúc thì Ken Burns riêng của từng ô khung mới cùng thanh tiến độ mới bắt đầu chạy

#### Scenario: Cập nhật lớp phủ thông tin đúng thời điểm chuyển cảnh
- **WHEN** thời điểm cập nhật bộ đếm ngược hoặc dịch chuyển lớp phủ chống lưu ảnh trùng vào lúc đang chuyển cảnh
- **THEN** các cập nhật đó được tạm hoãn và chỉ áp dụng sau khi hiệu ứng chuyển cảnh kết thúc

### REQ-TV-SLIDESHOW-018: Chuyển khung gọn khi bấm Remote liên tiếp mà không xếp hàng hiệu ứng
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hủy ngay hiệu ứng chuyển cảnh hoặc lượt nạp đang dở khi người dùng bấm chuyển tới hoặc lùi khung liên tiếp bằng Remote TV, và hiển thị gọn khung được yêu cầu sau cùng mà không xếp hàng nhiều hiệu ứng chồng nhau.

#### Scenario: Bấm phím Tới hoặc Lùi liên tiếp khi đang chuyển cảnh
- **WHEN** người dùng bấm phím `Phải` hoặc `Trái` liên tiếp 3 lần trong lúc chuyển cảnh đang chạy
- **THEN** hệ thống hủy ngay chuyển cảnh đang dở và chuyển thẳng tới khung thứ 3 một cách gọn gàng, đồng thời vẫn giữ chính xác lịch sử để bấm lùi khung

### REQ-TV-SLIDESHOW-019: Cung cấp Chế độ hiệu năng trình chiếu trên TV với mặc định cân bằng
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ tuỳ chọn *Chế độ hiệu năng* gồm *Cân bằng* (mặc định — giữ bật Ken Burns, chuyển cảnh ngẫu nhiên sinh động với thời lượng mặc định `0,9` giây và đầy đủ chỉ báo) và *Siêu mượt* (tắt Ken Burns, chuyển mọi chuyển cảnh sang *Fade* nhẹ và ẩn thanh tiến độ chạy liên tục cùng đếm ngược từng giây để tối ưu tối đa độ mượt trên TV cấu hình thấp).

#### Scenario: Khởi chạy lần đầu với cấu hình mặc định
- **WHEN** ứng dụng TV khởi chạy với bộ cấu hình mặc định
- **THEN** slideshow chạy ở *Chế độ hiệu năng: Cân bằng*, bật Ken Burns, dùng chuyển cảnh ngẫu nhiên sinh động với thời lượng `0,9` giây và hiển thị đầy đủ chỉ báo

#### Scenario: Người dùng chuyển sang chế độ Siêu mượt
- **WHEN** người dùng chọn *Chế độ hiệu năng: Siêu mượt*
- **THEN** slideshow tắt Ken Burns, áp dụng hiệu ứng *Fade* nhẹ cho mọi lần chuyển cảnh, ẩn thanh tiến độ chạy liên tục và ngừng cập nhật đếm ngược từng giây

### REQ-SETTINGS-SYNC-005: Lưu trữ và đồng bộ hai chiều tuỳ chọn Chế độ hiệu năng
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững tuỳ chọn *Chế độ hiệu năng* (*Cân bằng* hoặc *Siêu mượt*), cho phép chỉnh trực tiếp trên cả bảng cài đặt TV lẫn trang cấu hình điện thoại `/config`, đồng bộ hai chiều trong vòng 2 giây và tự đặt về *Cân bằng* với các tệp cấu hình cũ chưa có trường này.

#### Scenario: Đổi Chế độ hiệu năng từ trang điện thoại
- **WHEN** người dùng đổi *Chế độ hiệu năng* sang *Siêu mượt* trên trang cấu hình `/config`
- **THEN** Media Server lưu bền vững thay đổi và ứng dụng TV áp dụng chế độ mới trong vòng 2 giây

#### Scenario: Đọc tệp cấu hình cũ chưa có Chế độ hiệu năng
- **WHEN** Media Server khởi động với tệp cấu hình phiên bản cũ chưa có trường chế độ hiệu năng
- **THEN** hệ thống tự đặt giá trị mặc định là *Cân bằng* mà không làm mất các cấu hình khác đã lưu

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
