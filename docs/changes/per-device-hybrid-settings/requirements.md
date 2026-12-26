---
change: per-device-hybrid-settings
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-020: Lập danh sách khung trình chiếu độc lập theo cấu hình của từng thiết bị
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI lập danh sách khung trình chiếu dựa trên bộ cấu hình riêng của đúng thiết bị đang gửi yêu cầu (gồm lọc thư mục, quét thư mục con, thứ tự phát, chế độ bố cục và độ phân giải tối đa), đồng thời giữ tương thích ngược bằng cách dùng hồ sơ mặc định cho các yêu cầu cũ không kèm mã thiết bị.

#### Scenario: Hai thiết bị dùng bố cục và thư mục khác nhau cùng lúc
- **WHEN** hai thiết bị khác nhau gửi yêu cầu lấy danh sách khung trong lúc một thiết bị đặt *1 ảnh toàn màn hình* và thiết bị kia đặt *Smart Auto* ở thư mục khác
- **THEN** Media Server trả về hai danh sách khung riêng biệt phản ánh chính xác cấu hình của từng thiết bị mà không lẫn sang nhau

#### Scenario: Thiết bị phiên bản cũ không gửi mã thiết bị
- **WHEN** một ứng dụng TV phiên bản cũ yêu cầu danh sách khung mà không truyền mã thiết bị
- **THEN** Media Server vẫn trả về danh sách khung hợp lệ theo hồ sơ mặc định

### REQ-TV-SLIDESHOW-040: Lưu cục bộ cấu hình cùng định danh thiết bị trên ứng dụng TV và Simulator
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Mỗi bản cài đặt ứng dụng TV (TV gốc, TV Web và Simulator macOS) PHẢI tự tạo và lưu bền vững một mã định danh thiết bị duy nhất, tên hiển thị dễ nhận biết, toàn bộ cấu hình trình chiếu cục bộ cùng dấu thời gian chỉnh sửa gần nhất; khi khởi chạy thì nạp ngay cấu hình cục bộ và khi kết nối tới Media Server thì hoà giải theo dấu thời gian mới hơn để không làm mất tuỳ chọn mới hoặc chỉnh sửa ngoại tuyến.

#### Scenario: Mở lại TV sau khi đã đổi cấu hình từ điện thoại lúc TV tắt
- **WHEN** TV khởi động lại với bản cấu hình cục bộ cũ hơn và kết nối tới Media Server đang có chỉnh sửa mới hơn của chính thiết bị đó
- **THEN** TV nạp ngay cấu hình cục bộ lúc mở app rồi cập nhật sang bản mới hơn từ Media Server ngay khi kết nối xong

#### Scenario: Chỉnh cấu hình trên TV khi server chưa cập nhật hoặc tạm gián đoạn
- **WHEN** người dùng chỉnh một tuỳ chọn hiển thị trên TV trong lúc Media Server đang tạm gián đoạn hoặc chạy phiên bản cũ chưa biết tuỳ chọn đó
- **THEN** TV vẫn giữ nguyên tuỳ chọn cục bộ mới nhất và tự gửi bản mới hơn lên server khi kết nối ổn định trở lại

### REQ-TV-SLIDESHOW-041: Cô lập đồng bộ cấu hình theo thiết bị và tạo mã QR riêng cho từng TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI bảo đảm mỗi thiết bị TV hoặc Simulator chỉ áp dụng các thông báo cập nhật cấu hình thời gian thực dành cho đúng mã thiết bị của mình (bỏ qua cập nhật của thiết bị khác), và mã QR cấu hình hiển thị trên mỗi TV PHẢI dẫn thẳng tới trang `/config` đã chọn sẵn đúng thiết bị đó.

#### Scenario: Đổi chế độ trên Simulator macOS không ảnh hưởng TV phòng khách
- **WHEN** TV LG phòng khách và Simulator macOS cùng kết nối tới một Media Server và người dùng đổi chế độ hoặc bố cục trên Simulator macOS
- **THEN** chỉ Simulator macOS thay đổi hiển thị, còn TV LG phòng khách giữ nguyên chế độ, bố cục và cài đặt hiện tại

#### Scenario: Quét mã QR hiển thị trên một TV cụ thể
- **WHEN** người dùng quét mã QR cấu hình từ màn hình của một TV cụ thể
- **THEN** trang `/config` mở ra trên điện thoại với đúng thiết bị đó được chọn sẵn

### REQ-SETTINGS-SYNC-011: Lưu trữ bền vững cấu hình riêng từng thiết bị kèm bảo toàn trường mở rộng và tương thích ngược
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững bộ cấu hình độc lập cùng thông tin nhận diện (tên thiết bị, thời điểm hoạt động gần nhất và dấu thời gian sửa đổi gần nhất) cho từng mã thiết bị, bảo toàn nguyên vẹn các trường cấu hình mở rộng chưa được server nhận biết thay vì gạt bỏ, và vẫn duy trì hồ sơ mặc định cho các truy vấn cũ không có mã thiết bị.

#### Scenario: Lưu cấu hình riêng cho hai thiết bị qua các lần khởi động lại server
- **WHEN** người dùng lưu các cấu hình khác nhau cho hai mã thiết bị riêng biệt rồi khởi động lại Media Server
- **THEN** sau khi khởi động lại, cả hai thiết bị đều giữ nguyên chính xác bộ cấu hình riêng của mình

#### Scenario: Bảo toàn trường cấu hình mới từ phiên bản ứng dụng TV mới hơn
- **WHEN** một ứng dụng TV mới hơn gửi kèm một trường cấu hình chưa nằm trong danh mục chuẩn của server
- **THEN** Media Server lưu trữ và trả lại nguyên vẹn trường mở rộng đó thay vì xoá bỏ

### REQ-SETTINGS-SYNC-012: Chọn thiết bị mục tiêu trên trang /config và đồng bộ hai chiều độc lập trong 2 giây
**Target**: product.settings-sync
**Status**: active
**Statement**: Trang `/config` PHẢI hiển thị bộ chọn thiết bị liệt kê các thiết bị đã kết nối gần đây, tự động chọn đúng thiết bị từ liên kết QR (hoặc thiết bị hoạt động gần nhất nếu mở trực tiếp), và mọi chỉnh sửa trên `/config` chỉ lưu cùng đồng bộ hai chiều trong vòng 2 giây với duy nhất thiết bị đang được chọn.

#### Scenario: Mở /config qua mã QR của một TV cụ thể và đổi chế độ
- **WHEN** người dùng mở trang `/config` từ mã QR của TV phòng khách và đổi sang *Khung tranh kỹ thuật số*
- **THEN** chỉ TV phòng khách nhận thay đổi và chuyển chế độ trong vòng 2 giây, còn các thiết bị khác không bị tác động

#### Scenario: Chuyển đổi thiết bị trong bộ chọn trên /config
- **WHEN** người dùng chọn một thiết bị khác từ danh sách thiết bị ở đầu trang `/config`
- **THEN** toàn bộ giao diện `/config` tải và hiển thị đúng cấu hình của thiết bị mới chọn mà không làm thay đổi thiết bị trước đó

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
