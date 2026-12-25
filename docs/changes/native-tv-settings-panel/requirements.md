---
change: native-tv-settings-panel
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-032: Màn hình Cài đặt đầy đủ 4 thẻ trên ứng dụng TV gốc điều khiển bằng Remote TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp màn hình Cài đặt đầy đủ chia 4 thẻ (*Trình chiếu*, *Bố cục & Hiệu ứng*, *Nhạc & Lớp phủ*, *Thư mục & Hệ thống*) ngay trên ứng dụng TV gốc, điều khiển được bằng cả D-pad lẫn con trỏ Magic Remote, tạm dừng đếm ngược khi mở và cho phép chỉnh trực tiếp từng tuỳ chọn bằng phím Trái/Phải hoặc OK (riêng chọn hiệu ứng chuyển cảnh mở lưới chọn trực tiếp 16 chế độ).

#### Scenario: Mở bảng Cài đặt và chuyển đổi giữa 4 thẻ bằng Remote
- **WHEN** người dùng bấm nút *Cài đặt* từ thanh điều khiển nhanh hoặc nút nổi trên ứng dụng TV gốc rồi di chuyển qua lại giữa 4 thẻ bằng phím mũi tên hoặc con trỏ Magic Remote
- **THEN** slideshow tạm dừng đếm ngược trong suốt thời gian mở bảng, thẻ đang chọn hiển thị đầy đủ các mục cấu hình tương ứng và bấm `Back` đóng bảng (hoặc quay lại từ lưới chọn con) để tiếp tục chiếu

#### Scenario: Chỉnh trực tiếp giá trị và chọn hiệu ứng trong lưới 16 chế độ
- **WHEN** người dùng dùng phím Trái/Phải hoặc OK trên một dòng cấu hình (hoặc mở lưới chọn trực tiếp 16 hiệu ứng chuyển cảnh và bấm chọn một kiểu)
- **THEN** giá trị mới được áp dụng và lưu ngay lập tức lên Media Server mà không cần bấm thêm nút Lưu riêng

### REQ-TV-SLIDESHOW-033: Duyệt và chọn nhiều thư mục ảnh có cuộn trực tiếp trên ứng dụng TV gốc
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị danh sách thư mục ảnh khả dụng từ Media Server trong thẻ *Thư mục & Hệ thống* kèm khả năng cuộn khi có nhiều thư mục, cho phép chọn nhiều thư mục cùng lúc hoặc quay về chế độ *Tất cả thư mục*.

#### Scenario: Chọn nhiều thư mục trong danh sách dài
- **WHEN** USB có hơn 10 thư mục ảnh và người dùng cuộn xuống bằng Remote TV để tích chọn 2 thư mục cụ thể
- **THEN** cả 2 thư mục được đánh dấu chọn rõ ràng, danh sách cuộn mượt không tràn khỏi màn hình và slideshow tự nạp lại chỉ ảnh thuộc 2 thư mục đã chọn

#### Scenario: Chọn lại Tất cả thư mục hoặc USB không có thư mục con
- **WHEN** người dùng chọn mục *Tất cả thư mục* hoặc USB hiện chỉ có ảnh ở thư mục gốc
- **THEN** hệ thống bỏ giới hạn lọc thư mục con để chiếu toàn bộ ảnh (hoặc hiển thị thông báo gọn khi chưa có thư mục con) mà không gây lỗi

### REQ-SETTINGS-SYNC-008: Đồng bộ hai chiều toàn bộ trường cấu hình giữa TV gốc và trang /config
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững và đồng bộ hai chiều trong vòng 2 giây giữa màn hình Cài đặt 4 thẻ trên ứng dụng TV gốc và trang `/config` cho toàn bộ trường cấu hình (thư mục, quét thư mục con, thời gian cố định/ngẫu nhiên, thứ tự ảnh, Live Photo, bố cục, viền, khoảng cách viền, hiệu ứng & tốc độ chuyển cảnh, Ken Burns, hiệu năng, nhạc nền, lớp phủ thông tin và độ phân giải tối đa).

#### Scenario: Thay đổi cấu hình trên màn hình Cài đặt TV gốc
- **WHEN** người dùng đổi bất kỳ tuỳ chọn nào (ví dụ chuyển sang thời gian ngẫu nhiên `15–45s`, chọn hiệu ứng *Vòng tròn Iris*, tắt album hoặc chọn thư mục riêng) ngay trên TV gốc
- **THEN** thay đổi được lưu bền vững trên Media Server, giữ nguyên khi tắt mở lại TV/server và phản ánh trên trang `/config` trong vòng 2 giây

#### Scenario: Thay đổi từ điện thoại /config khi bảng Cài đặt TV đang mở
- **WHEN** bảng Cài đặt trên TV gốc đang mở và người dùng thay đổi cấu hình từ trang `/config`
- **THEN** các giá trị hiển thị trên màn hình Cài đặt TV tự cập nhật trong vòng 2 giây mà không làm mất vị trí con trỏ đang chọn

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
