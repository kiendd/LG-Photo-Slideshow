---
change: tv-lifecycle-back-config-reset
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-051: Tắt nhạc nền tức thì khi thoát ứng dụng hoặc đưa xuống nền
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI ngắt tiếng nhạc nền ngay lập tức và tạm dừng trình chiếu khi ứng dụng bị ẩn hoặc người dùng bấm `Home`/chuyển sang ứng dụng khác (tự phát tiếp khi quay lại), đồng thời tắt hoàn toàn âm thanh trong vòng `100ms`, giải phóng tài nguyên âm thanh và kết thúc tiến trình sạch sẽ khi người dùng chọn *Thoát* hoặc đóng cửa sổ mà không bị treo chờ tải mạng.

#### Scenario: Bấm Home hoặc chuyển tạm sang ứng dụng khác trên TV
- **WHEN** slideshow đang phát nhạc nền và người dùng bấm `Home` hoặc chuyển sang ứng dụng khác
- **THEN** nhạc nền tắt tiếng ngay lập tức và bộ đếm chuyển khung tạm dừng; khi người dùng mở lại ứng dụng từ danh sách gần đây thì trình chiếu và nhạc nền tự phát tiếp

#### Scenario: Chọn Thoát ứng dụng hoặc đóng cửa sổ khi đang tải nhạc/ảnh
- **WHEN** người dùng xác nhận *Thoát* trong ứng dụng (hoặc đóng cửa sổ Simulator/đóng ứng dụng từ hệ thống) ngay cả trong lúc đang tải tệp ảnh hoặc MP3
- **THEN** nhạc nền tắt hoàn toàn trong vòng `100ms`, không còn âm thanh chạy ngầm và tiến trình ứng dụng kết thúc sạch sẽ không bị treo chờ

### REQ-TV-SLIDESHOW-052: Tiếp nhận trực tiếp phím Back trên màn hình Cài đặt và các hộp thoại phụ
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tiếp nhận trực tiếp phím `Back` từ điều khiển từ xa trên TV để điều hướng lùi bên trong ứng dụng thay vì để hệ điều hành thoát ứng dụng; trong màn hình *Cài đặt* thì lùi đúng 2 tầng (*Tuỳ chỉnh chi tiết* → *Chế độ trình chiếu* → đóng về trình chiếu), tại các hộp thoại phụ hoặc màn hình nhập máy chủ thì đóng về trình chiếu, và chỉ hiển thị hộp thoại hỏi thoát khi đang xem ảnh toàn màn hình.

#### Scenario: Bấm Back khi đang ở màn hình Cài đặt 2 tầng
- **WHEN** người dùng đang ở tầng *Tuỳ chỉnh chi tiết* của màn hình *Cài đặt* và bấm phím `Back` trên Remote TV
- **THEN** ứng dụng quay về tầng *Chế độ trình chiếu* mà không thoát app; bấm `Back` thêm lần nữa sẽ đóng màn hình *Cài đặt* để quay lại trình chiếu ảnh

#### Scenario: Bấm Back khi đang ở hộp thoại phụ hoặc đang xem ảnh toàn màn hình
- **WHEN** người dùng bấm `Back` tại thanh điều khiển nhanh, hộp thoại mã QR hoặc màn hình đổi máy chủ (khi đã có kết nối trước đó)
- **THEN** ứng dụng đóng hộp thoại hiện tại để quay lại trình chiếu; chỉ khi đang ở chế độ xem ảnh toàn màn hình thì phím `Back` mới mở hộp thoại xác nhận thoát ứng dụng

### REQ-TV-SLIDESHOW-053: Lưu trữ cấu hình bền vững trên môi trường sandbox TV và áp dụng đầy đủ lúc khởi động
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tự chọn vị trí lưu trữ cục bộ có quyền ghi bền vững trên môi trường TV để ghi nhớ ổn định địa chỉ máy chủ, mã định danh thiết bị và toàn bộ cấu hình người dùng qua các lần đóng/mở ứng dụng, đồng thời áp dụng ngay mọi thiết lập đã lưu (bao gồm trạng thái bật/tắt, âm lượng, thứ tự phát nhạc nền và các tuỳ chọn hiển thị) ngay khi khởi động ứng dụng trước khi hoàn tất đồng bộ từ máy chủ.

#### Scenario: Thoát hoàn toàn rồi mở lại ứng dụng trên TV
- **WHEN** người dùng thay đổi bố cục, hiệu ứng, thư mục ảnh và âm lượng nhạc nền, thoát hoàn toàn ứng dụng rồi mở lại trên TV
- **THEN** ứng dụng giữ nguyên mã thiết bị cũ, tự kết nối lại đúng máy chủ trước đó và khôi phục đầy đủ toàn bộ cấu hình đã lưu (gồm cả bật/tắt và âm lượng nhạc nền)

#### Scenario: Khởi động khi thư mục lưu trữ mặc định không có quyền ghi
- **WHEN** thư mục mặc định trong môi trường sandbox trên TV không cho phép ghi tệp
- **THEN** ứng dụng tự chuyển sang vị trí lưu trữ cục bộ dự phòng có quyền ghi hợp lệ mà không làm mất cấu hình giữa các phiên mở lại và không báo lỗi che màn hình

### REQ-SETTINGS-SYNC-015: Khôi phục cấu hình mặc định có xác nhận trên TV và trang /config
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp nút *Khôi phục mặc định* kèm bước xác nhận trên cả ứng dụng TV gốc, ứng dụng TV Web và trang cấu hình điện thoại `/config` để đưa toàn bộ tuỳ chọn trình chiếu, bố cục, hiệu ứng, nhạc nền, lớp phủ và bộ lọc thư mục về bộ mặc định gốc (*Slideshow gia đình*), lưu bền vững và đồng bộ hai chiều trong vòng `2` giây cho đúng thiết bị đang chọn, đồng thời giữ nguyên địa chỉ Media Server và mã định danh thiết bị.

#### Scenario: Xác nhận khôi phục mặc định trên TV hoặc /config
- **WHEN** người dùng bấm *Khôi phục mặc định* trên TV hoặc trang `/config` và xác nhận thực hiện
- **THEN** toàn bộ cấu hình của thiết bị đang chọn trở về mặc định gốc (*Slideshow gia đình*), áp dụng ngay lập tức và đồng bộ sang bên còn lại trong vòng `2` giây, nhưng địa chỉ máy chủ và mã thiết bị vẫn được giữ nguyên (không phải nhập lại IP)

#### Scenario: Hủy bỏ xác nhận hoặc khôi phục trên một thiết bị cụ thể
- **WHEN** người dùng bấm *Hủy* ở bước xác nhận khôi phục mặc định, hoặc xác nhận khôi phục chỉ cho một thiết bị trong khi có thiết bị thứ hai đang kết nối
- **THEN** khi hủy thì cấu hình hiện tại không thay đổi; khi xác nhận cho một thiết bị thì chỉ thiết bị đó trở về mặc định gốc còn thiết bị kia giữ nguyên cấu hình riêng

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
