---
change: initial-slideshow-system
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-001: Quét thư mục ảnh từ USB ở chế độ chỉ đọc
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI quét các tệp ảnh `JPG`, `JPEG`, `PNG` và `WebP` từ thư mục gốc trên USB ở chế độ chỉ đọc, hỗ trợ bật hoặc tắt quét thư mục con.

#### Scenario: Quét thư mục gốc có cả thư mục con
- **WHEN** người dùng chọn một thư mục chứa ảnh và các thư mục con với tuỳ chọn quét thư mục con đang bật
- **THEN** hệ thống trả về toàn bộ ảnh `JPG`, `JPEG`, `PNG`, `WebP` ở cả thư mục đã chọn và các thư mục con bên trong, không ghi thêm hay sửa đổi tệp nào trên USB

#### Scenario: Tắt quét thư mục con và bỏ qua định dạng không hỗ trợ
- **WHEN** tuỳ chọn quét thư mục con đang tắt và thư mục chứa ảnh `JPG`, video `MP4` cùng một thư mục con chứa ảnh `PNG`
- **THEN** hệ thống chỉ trả về ảnh `JPG` trực tiếp trong thư mục đã chọn và bỏ qua video cùng ảnh trong thư mục con

### REQ-MEDIA-SERVER-002: Tự động xoay đúng chiều ảnh theo dữ liệu EXIF
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI tự động xoay đúng chiều hiển thị theo dữ liệu EXIF và trả về siêu dữ liệu hướng ảnh (`portrait` hoặc `landscape`) khớp với chiều sau khi xoay.

#### Scenario: Ảnh chụp dọc có cờ xoay EXIF
- **WHEN** ứng dụng TV yêu cầu một ảnh gốc có kích thước pixel nằm ngang nhưng mang cờ xoay EXIF 90 độ
- **THEN** hệ thống trả về dữ liệu ảnh đã xoay thẳng đứng và đánh dấu hướng ảnh là `portrait`

#### Scenario: Ảnh không có dữ liệu EXIF
- **WHEN** ứng dụng TV yêu cầu một ảnh `PNG` hoặc `WebP` không chứa thông tin EXIF
- **THEN** hệ thống giữ nguyên chiều pixel gốc và xác định hướng ảnh dựa trên tỷ lệ chiều rộng và chiều cao thực tế

### REQ-MEDIA-SERVER-003: Tự động phát hiện thay đổi USB và tệp ảnh
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI tự động phát hiện khi thêm, sửa, xoá tệp ảnh hoặc khi ổ USB bị rút và cắm lại mà không cần khởi động lại tiến trình server.

#### Scenario: Thêm hoặc xoá ảnh trên USB khi đang chạy
- **WHEN** người dùng chép thêm ảnh mới hoặc xoá một ảnh trong thư mục đang theo dõi
- **THEN** danh sách ảnh và thông báo cập nhật từ server phản ánh thay đổi đó mà không cần tắt mở lại server

#### Scenario: Rút USB nóng và cắm lại
- **WHEN** ổ USB bị rút ra khỏi Raspberry Pi 2 rồi được cắm lại
- **THEN** server không dừng hoạt động, chuyển trạng thái nguồn sang tạm ngắt khi thiếu USB, và tự quét lại để khôi phục trạng thái sẵn sàng khi USB được cắm lại

### REQ-MEDIA-SERVER-004: Giảm kích thước và lưu bộ nhớ đệm ảnh phù hợp Raspberry Pi 2
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI giảm kích thước ảnh theo độ phân giải tối đa được cấu hình (`1920px` hoặc `3840px`), giới hạn số tác vụ xử lý ảnh đồng thời để giữ ổn định trên 1GB RAM và tự dọn mục cũ nhất khi bộ nhớ đệm đĩa đạt giới hạn.

#### Scenario: Yêu cầu ảnh gốc dung lượng lớn
- **WHEN** ứng dụng TV yêu cầu một ảnh gốc kích thước 6000×4000 với cấu hình độ phân giải tối đa là `1920px`
- **THEN** server trả về ảnh đã giảm kích thước với cạnh lớn nhất bằng `1920px`, lưu bản đã xử lý vào bộ nhớ đệm và phục vụ trực tiếp từ bộ nhớ đệm ở lần yêu cầu sau

#### Scenario: Xử lý nhiều yêu cầu đồng thời và cache đầy
- **WHEN** có nhiều yêu cầu tạo ảnh chưa có trong bộ nhớ đệm gửi tới cùng lúc và dung lượng cache đĩa vượt ngưỡng cho phép
- **THEN** server xếp hàng giới hạn luồng xử lý để không làm quá tải bộ nhớ Raspberry Pi 2 và tự xoá các bản cache cũ nhất cho đến khi dung lượng trở về dưới ngưỡng

### REQ-MEDIA-SERVER-005: Bỏ qua tệp ảnh hỏng một cách an toàn
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI bỏ qua các tệp ảnh hỏng hoặc không đọc được, ghi nhận lỗi vào nhật ký và tiếp tục phục vụ bình thường các tệp ảnh hợp lệ còn lại.

#### Scenario: Thư mục chứa xen kẽ ảnh hỏng
- **WHEN** server quét hoặc nhận yêu cầu xử lý một tệp có đuôi `.jpg` nhưng nội dung bị hỏng
- **THEN** server ghi lỗi kèm đường dẫn tệp vào nhật ký, loại bỏ hoặc trả trạng thái bỏ qua cho ảnh đó và không làm gián đoạn các ảnh hợp lệ khác

### REQ-MEDIA-SERVER-006: Cung cấp danh sách thư mục, siêu dữ liệu ảnh, trạng thái nguồn và địa chỉ kết nối LAN
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị địa chỉ kết nối `IP:port` trong mạng LAN khi khởi chạy và cung cấp giao diện truy vấn danh sách thư mục, siêu dữ liệu ảnh (hướng ảnh, ngày chụp, tên album) cùng trạng thái kết nối USB.

#### Scenario: Khởi chạy server trong mạng LAN
- **WHEN** người dùng khởi động Media Server trên Raspberry Pi 2
- **THEN** server in rõ địa chỉ `IP:port` nội bộ để nhập vào TV

#### Scenario: Ứng dụng TV truy vấn dữ liệu hiển thị
- **WHEN** ứng dụng TV gửi yêu cầu lấy danh sách thư mục và ảnh trong album đã chọn
- **THEN** server trả về trạng thái nguồn USB hiện tại, danh sách thư mục khả dụng và danh sách ảnh kèm hướng ảnh, ngày chụp (nếu có) và tên album

### REQ-TV-SLIDESHOW-001: Kết nối lần đầu và tự động phát slideshow khi mở ứng dụng
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cho phép nhập và lưu bền vững địa chỉ `IP:port` của Media Server ở lần mở đầu tiên, và tự động phát slideshow ngay bằng nguồn cùng cấu hình gần nhất ở các lần mở sau.

#### Scenario: Lần đầu mở ứng dụng chưa có địa chỉ server
- **WHEN** người dùng mở ứng dụng TV khi chưa lưu địa chỉ Media Server
- **THEN** ứng dụng hiển thị màn hình nhập `IP:port`, kiểm tra kết nối khi xác nhận, lưu bền vững địa chỉ hợp lệ và bắt đầu phát slideshow ngay

#### Scenario: Mở lại ứng dụng ở các lần sau
- **WHEN** người dùng mở lại ứng dụng TV khi đã có địa chỉ server và cấu hình lưu trước đó
- **THEN** ứng dụng tự động kết nối tới server và phát ngay slideshow mà không dừng ở màn hình chọn thư mục

### REQ-TV-SLIDESHOW-002: Tương thích vận hành trên LG UN7350PTD
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị và điều khiển đầy đủ trên TV LG UN7350PTD (firmware `04.64`, webOS 5.0, Chromium 68, 4K UHD) ở cả dạng gói ứng dụng `.ipk` cài qua Developer Mode và khi mở trực tiếp trên trình duyệt web tích hợp của TV.

#### Scenario: Chạy ứng dụng đóng gói trên LG UN7350PTD
- **WHEN** người dùng mở gói `.ipk` của ứng dụng trên LG UN7350PTD
- **THEN** giao diện hiển thị đúng bố cục màn hình 16:9, không lỗi cú pháp hay trắng màn hình và hoạt động đủ chức năng slideshow cùng điều khiển

#### Scenario: Mở dự phòng qua trình duyệt web của TV
- **WHEN** người dùng mở địa chỉ `http://<LAN-IP>:<port>` của Media Server bằng trình duyệt tích hợp trên LG UN7350PTD
- **THEN** trình duyệt tải và trình chiếu slideshow cùng đầy đủ tính năng ghép ảnh, chuyển cảnh và cấu hình

### REQ-TV-SLIDESHOW-003: Ghép nhiều ảnh trong một khung hình
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ ghép nhiều ảnh trong một khung hình với chế độ mặc định *Smart Auto*, các bố cục thủ công (`1 ảnh`, `2 ảnh song song`, `3 ảnh 1+2`, `lưới 2×2`, `Mix ngẫu nhiên`) và tuỳ chọn khoảng cách viền ngăn cách.

#### Scenario: Chế độ Smart Auto với ảnh dọc và ảnh ngang
- **WHEN** slideshow chạy ở chế độ *Smart Auto*
- **THEN** ảnh ngang được hiển thị đơn toàn khung hình, còn các ảnh dọc được tự động nhóm 2 hoặc 3 ảnh cạnh nhau để lấp đầy khung 16:9

#### Scenario: Chọn bố cục thủ công và khoảng cách viền
- **WHEN** người dùng chọn bố cục `lưới 2×2` và chỉnh khoảng cách viền ngăn cách sang mức vừa
- **THEN** mỗi khung slideshow hiển thị tối đa 4 ảnh theo lưới 2×2 với khoảng cách viền tương ứng giữa các ô

### REQ-TV-SLIDESHOW-004: Xử lý tỷ lệ ảnh không khớp khung hiển thị
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp ba chế độ xử lý ảnh không khớp tỷ lệ ô hiển thị gồm *Fit nền mờ* (mặc định), *Fit nền đen* và *Fill*.

#### Scenario: Hiển thị ảnh ở chế độ Fit nền mờ
- **WHEN** một ảnh có tỷ lệ khác với ô khung hình và chế độ xử lý viền là *Fit nền mờ*
- **THEN** toàn bộ nội dung ảnh được giữ nguyên không bị cắt, phần trống xung quanh hiển thị phiên bản làm mờ của chính ảnh đó

#### Scenario: Chuyển sang chế độ Fit nền đen hoặc Fill
- **WHEN** người dùng chuyển chế độ xử lý viền sang *Fit nền đen* hoặc *Fill*
- **THEN** ô khung hình hiển thị đúng phần nền đen quanh ảnh nguyên vẹn (với *Fit nền đen*) hoặc phóng đầy kín ô không để viền (với *Fill*)

### REQ-TV-SLIDESHOW-005: Hiệu ứng chuyển cảnh và chuyển động Ken Burns
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ 6 chế độ chuyển cảnh (*Fade*, *Slide*, *Push*, *Cross-Zoom*, *Cut*, *Random*) với thời lượng tuỳ chỉnh từ `0,5` đến `2` giây, cùng hiệu ứng *Ken Burns* bật hoặc tắt độc lập.

#### Scenario: Thay đổi kiểu và tốc độ chuyển cảnh
- **WHEN** người dùng chọn hiệu ứng *Slide* với thời lượng `1,5` giây
- **THEN** lần chuyển sang khung tiếp theo trượt mượt với thời gian đúng `1,5` giây

#### Scenario: Bật và tắt độc lập hiệu ứng Ken Burns
- **WHEN** người dùng bật *Ken Burns* khi đang dùng hiệu ứng *Fade*, rồi sau đó tắt *Ken Burns*
- **THEN** khi bật, ảnh có chuyển động phóng to và lia chậm nhẹ nhàng trong thời gian hiển thị; khi tắt, ảnh giữ tĩnh hoàn toàn trong khi chuyển cảnh *Fade* vẫn hoạt động

### REQ-TV-SLIDESHOW-006: Thứ tự phát, thời gian mỗi khung và lịch sử khung đã xem
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ lặp vô hạn slideshow theo thời gian mỗi khung do người dùng chọn, theo thứ tự *Tên tệp*, *Ngày chụp* hoặc *Ngẫu nhiên*, và lưu lịch sử khung để quay lại đúng tổ hợp ảnh vừa chiếu.

#### Scenario: Bấm lùi khi đang chiếu chế độ ghép ảnh
- **WHEN** người dùng bấm phím lùi sau khi khung ghép 3 ảnh vừa chuyển sang khung mới
- **THEN** ứng dụng hiển thị lại đúng 3 ảnh và bố cục của khung trước đó

#### Scenario: Lặp vô hạn khi đi hết danh sách ảnh
- **WHEN** slideshow hiển thị xong khung ảnh cuối cùng trong danh sách
- **THEN** hệ thống tự động bắt đầu lại vòng chiếu tiếp theo mà không dừng màn hình

### REQ-TV-SLIDESHOW-007: Điều khiển trình chiếu bằng Remote TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ điều khiển trình chiếu bằng cả phím điều hướng D-pad lẫn con trỏ Magic Remote theo sơ đồ phím thống nhất.

#### Scenario: Sử dụng phím nhanh trong khi chiếu
- **WHEN** người dùng đang xem slideshow toàn màn hình và bấm `Trái`/`Phải`, `OK`/`Play-Pause` hoặc `Lên`/`Xuống`/`Info`
- **THEN** `Trái`/`Phải` chuyển ngay về khung trước/sau; `OK`/`Play-Pause` mở thanh điều khiển nhanh (tạm dừng/tiếp tục, mở cài đặt, đổi nhanh bố cục, hiện mã QR); `Lên`/`Xuống`/`Info` bật hoặc tắt lớp phủ thông tin ảnh

#### Scenario: Bấm Back khi mở menu hoặc đang chiếu
- **WHEN** người dùng bấm nút `Back`
- **THEN** bảng điều khiển/cài đặt đang mở sẽ đóng lại; nếu đang chiếu toàn màn hình thì ứng dụng hiện hộp thoại xác nhận trước khi thoát

### REQ-TV-SLIDESHOW-008: Lớp phủ thông tin tuỳ chọn và dịch chuyển chống lưu ảnh
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cho phép bật hoặc tắt độc lập lớp phủ đồng hồ hiện tại, ngày chụp và tên album ở góc màn hình, đồng thời tự động dịch chuyển nhẹ vị trí lớp phủ theo chu kỳ.

#### Scenario: Bật hiển thị lớp phủ thông tin
- **WHEN** người dùng bật đồng hồ, ngày chụp và tên album trong cài đặt
- **THEN** các thông tin tương ứng hiển thị gọn ở góc màn hình với thông tin đúng của ảnh đang chiếu và tự đổi nhẹ vị trí sau mỗi chu kỳ

### REQ-TV-SLIDESHOW-009: Giữ màn hình sáng và tự phục hồi khi mất mạng LAN hoặc rút USB
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI duy trì cơ chế ngăn screensaver trong khi đang chiếu, và khi mất kết nối mạng LAN hoặc nguồn USB tạm ngắt thì giữ nguyên khung ảnh hiện tại kèm thông báo nhỏ ở góc rồi tự kết nối lại để chiếu tiếp.

#### Scenario: Rút USB hoặc tắt server tạm thời khi đang chiếu
- **WHEN** kết nối tới Media Server bị ngắt hoặc Media Server báo nguồn USB tạm ngắt
- **THEN** TV không bị văng ứng dụng hay chuyển màn hình trắng, giữ khung ảnh hiện tại kèm thông báo trạng thái nhỏ ở góc và tự tiếp tục chuyển khung khi nguồn hoạt động lại

### REQ-SETTINGS-SYNC-001: Lưu trữ bền vững bộ cấu hình slideshow
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững toàn bộ cấu hình trình chiếu gồm thư mục nguồn, quét thư mục con, thời gian mỗi khung, thứ tự phát, bố cục ghép ảnh, xử lý viền, độ rộng viền, hiệu ứng chuyển cảnh, tốc độ chuyển cảnh, Ken Burns, lớp phủ thông tin và độ phân giải tối đa.

#### Scenario: Tắt và mở lại TV cùng server
- **WHEN** người dùng thay đổi nhiều mục cấu hình rồi tắt mở lại cả TV lẫn Media Server
- **THEN** toàn bộ cấu hình đã chỉnh được khôi phục nguyên vẹn ngay khi mở lại ứng dụng

### REQ-SETTINGS-SYNC-002: Chỉnh cấu hình trực tiếp trên TV bằng Remote
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp bảng cấu hình hiển thị ngay trên màn hình TV, điều hướng và chỉnh sửa được toàn bộ tuỳ chọn bằng Remote TV và áp dụng thay đổi ngay lập tức.

#### Scenario: Thay đổi thiết lập từ bảng cài đặt trên TV
- **WHEN** người dùng mở bảng cài đặt trên TV bằng Remote và đổi thời gian mỗi khung từ `10` giây sang `5` giây
- **THEN** thay đổi được lưu lại và áp dụng ngay cho slideshow đang chạy mà không cần khởi động lại ứng dụng

### REQ-SETTINGS-SYNC-003: Trang web cấu hình nhanh trên điện thoại qua mã QR
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI cho phép hiển thị mã QR trên TV trỏ tới trang web cấu hình do Media Server phục vụ trong mạng LAN để người dùng chỉnh đầy đủ các tuỳ chọn trên điện thoại mà không cần đăng nhập.

#### Scenario: Quét mã QR từ màn hình TV
- **WHEN** người dùng chọn mục hiện mã QR trên thanh điều khiển TV và quét mã bằng điện thoại cùng mạng LAN
- **THEN** trình duyệt điện thoại mở thẳng trang cấu hình hiển thị danh sách thư mục ảnh và đầy đủ tuỳ chọn hiện tại mà không yêu cầu đăng nhập

### REQ-SETTINGS-SYNC-004: Đồng bộ cấu hình tức thì hai chiều giữa TV và điện thoại
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI đồng bộ cấu hình hai chiều theo thời gian thực giữa ứng dụng TV và trang web trên điện thoại sao cho thay đổi ở một bên được phản ánh ở bên còn lại trong vòng 2 giây.

#### Scenario: Chỉnh cấu hình trên điện thoại
- **WHEN** người dùng đổi thư mục ảnh và bố cục ghép ảnh trên trang web điện thoại
- **THEN** slideshow trên TV tự động áp dụng thư mục và bố cục mới trong vòng 2 giây mà không cần tải lại ứng dụng

#### Scenario: Chỉnh cấu hình trên TV khi điện thoại đang mở trang cấu hình
- **WHEN** người dùng dùng Remote TV đổi hiệu ứng chuyển cảnh trong lúc điện thoại đang mở trang cấu hình
- **THEN** giao diện trên điện thoại tự cập nhật hiển thị hiệu ứng mới trong vòng 2 giây

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
