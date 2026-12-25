---
change: native-webos-tv-app
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-015: Hỗ trợ phát hiện tự động Media Server trong mạng LAN
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI phản hồi tín hiệu dò tìm trong mạng nội bộ LAN kèm địa chỉ `IP:port` truy cập được của Media Server để ứng dụng TV có thể tự kết nối mà không cần người dùng nhập địa chỉ thủ công.

#### Scenario: Ứng dụng TV gửi tín hiệu dò tìm trong mạng LAN
- **WHEN** một thiết bị cùng mạng LAN phát yêu cầu dò tìm Media Server
- **THEN** Media Server phản hồi trong vòng 1 giây với địa chỉ `IP:port` hiện tại và trạng thái nguồn ảnh

#### Scenario: Không làm gián đoạn dịch vụ hiện có
- **WHEN** máy chủ đang phục vụ ảnh và đồng bộ cấu hình
- **THEN** việc lắng nghe tín hiệu dò tìm không làm chậm phản hồi tải ảnh và tự giải phóng khi tắt máy chủ

### REQ-TV-SLIDESHOW-024: Đóng gói và vận hành ứng dụng TV dạng nhị phân gốc trên LG UN7350PTD chưa root
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI đóng gói được ứng dụng TV dạng nhị phân gốc (`native`) cài đặt và chạy trực tiếp qua Developer Mode trên TV LG UN7350PTD (webOS 5.0, firmware `04.64`, chưa root), đồng thời vẫn giữ nguyên bản giao diện Web TV dự phòng tại địa chỉ máy chủ.

#### Scenario: Cài đặt và khởi chạy gói ứng dụng gốc trên TV thật
- **WHEN** người dùng cài đặt gói `.ipk` ứng dụng gốc qua Developer Mode trên LG UN7350PTD và mở ứng dụng
- **THEN** ứng dụng khởi chạy ổn định toàn màn hình 16:9, không phụ thuộc trình duyệt web bên trong TV và không yêu cầu quyền root

#### Scenario: Bản giao diện Web dự phòng vẫn hoạt động
- **WHEN** người dùng truy cập trực tiếp địa chỉ `http://<ip-pi>:3456` bằng trình duyệt web trên TV
- **THEN** bản trình chiếu trên web vẫn hoạt động đầy đủ bình thường như trước

### REQ-TV-SLIDESHOW-025: Tự động dò tìm Media Server trong mạng LAN và hỗ trợ nhập tay dự phòng
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tự động dò tìm Media Server trong mạng LAN khi mở ứng dụng lần đầu để kết nối ngay, lưu bền vững địa chỉ đã kết nối cho các lần mở sau, và cung cấp màn hình nhập `IP:port` bằng Remote khi không tự tìm thấy hoặc khi người dùng chọn đổi máy chủ.

#### Scenario: Tìm thấy máy chủ tự động trong mạng LAN
- **WHEN** người dùng mở ứng dụng lần đầu khi cả TV và Raspberry Pi đang cùng mạng LAN
- **THEN** ứng dụng tự phát hiện Media Server, lưu lại địa chỉ và bắt đầu trình chiếu slideshow ngay mà không cần nhập tay

#### Scenario: Không tự tìm thấy máy chủ trong mạng LAN
- **WHEN** quá thời gian chờ dò tìm mà không nhận được phản hồi từ Media Server
- **THEN** ứng dụng hiển thị màn hình nhập `IP:port` rõ ràng điều khiển được bằng Remote TV để kiểm tra kết nối, lưu lại và phát slideshow ngay

### REQ-TV-SLIDESHOW-026: Kết xuất mượt 60fps bằng phần cứng cho ghép ảnh, chuyển cảnh và Ken Burns cùng giải mã nền
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tải và giải mã ảnh trên luồng nền trước khi hiển thị, kết xuất trực tiếp bằng phần cứng đồ hoạ cho bố cục ghép 1–4 ảnh (gồm *Fit nền mờ* dùng ảnh nền mờ làm tối sẵn từ máy chủ, *Fit nền đen*, *Fill*), 6 kiểu chuyển cảnh và chuyển động *Ken Burns* độc lập từng ô đạt độ mượt ổn định, đồng thời giải phóng bộ nhớ đồ hoạ của khung cũ ngay sau khi chuyển cảnh kết thúc.

#### Scenario: Chuyển cảnh và Ken Burns trên khung ghép nhiều ảnh
- **WHEN** slideshow chuyển giữa hai khung ghép 2–4 ảnh đang bật *Ken Burns* và hiệu ứng chuyển cảnh (*Fade*, *Slide*, *Push*, *Cross-Zoom*)
- **THEN** chuyển cảnh và chuyển động *Ken Burns* riêng từng ô diễn ra trơn tru ở tốc độ khung hình cao, không bị khựng giải mã ảnh ở khung hình đầu tiên

#### Scenario: Duy trì bộ nhớ ổn định qua nhiều vòng chiếu và thời gian ngẫu nhiên
- **WHEN** slideshow chạy liên tục qua hàng trăm khung ảnh với thời gian hiển thị cố định hoặc ngẫu nhiên `min–max` giây
- **THEN** bộ nhớ của ứng dụng TV luôn giữ ở mức ổn định nhờ giải phóng ảnh khung cũ ngay sau chuyển cảnh và mỗi khung nhận đúng thời lượng theo cấu hình

### REQ-TV-SLIDESHOW-027: Hiển thị lớp phủ tiếng Việt tách hai góc dưới sát mép và đồng bộ tức thì với điện thoại
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị đúng dấu tiếng Việt trên lớp phủ đồng hồ hiện tại và dòng thông tin ảnh (ngày giờ chụp, địa điểm, tên album, bộ đếm) tách thành hai khối độc lập mỏng gọn sát mép hai góc dưới đối diện có dịch chuyển chống lưu ảnh, đồng thời tự động cập nhật trong vòng 2 giây khi cấu hình hoặc thư viện ảnh thay đổi từ điện thoại và giữ khung hiện tại êm ái khi mất mạng hoặc ngắt USB.

#### Scenario: Hiển thị đầy đủ tiếng Việt ở hai góc dưới sát mép
- **WHEN** TV hiển thị ảnh chụp có ngày giờ chụp và địa điểm tiếng Việt (ví dụ `Đà Lạt, Lâm Đồng`)
- **THEN** đồng hồ nằm ở một góc dưới sát mép và dòng thông tin ảnh nằm gọn ở góc dưới đối diện sát mép với font chữ tiếng Việt rõ nét, không kéo dài nền đen của đồng hồ

#### Scenario: Đồng bộ cấu hình và phục hồi khi mất mạng hoặc USB
- **WHEN** người dùng đổi bố cục, hiệu ứng, thư mục ảnh trên trang `/config` hoặc rút USB / mất mạng LAN tạm thời
- **THEN** mọi thay đổi được TV áp dụng trong vòng 2 giây; khi gián đoạn mạng hoặc USB, TV giữ nguyên khung đang xem kèm thông báo nhỏ và tự chạy tiếp khi kết nối khôi phục

### REQ-TV-SLIDESHOW-028: Điều khiển nhanh trực quan trên TV bằng Remote và mở cấu hình chi tiết bằng mã QR
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ điều khiển đầy đủ bằng cả phím D-pad lẫn con trỏ Magic Remote với thanh điều khiển nhanh trên TV (Tạm dừng/Tiếp tục, Đổi bố cục, Bật/tắt *Ken Burns*, Đổi hiệu ứng, Hiện mã QR mở trang cấu hình `/config` trên điện thoại, Đổi Server, Thoát), tự hủy hiệu ứng cũ khi bấm chuyển khung liên tiếp, và hiển thị gợi ý ngắn khi mới mở ứng dụng.

#### Scenario: Mở thanh điều khiển nhanh bằng D-pad hoặc con trỏ
- **WHEN** người dùng bấm `OK`/`Play-Pause`, di chuyển hoặc nhấp con trỏ Magic Remote vào màn hình đang chiếu
- **THEN** thanh điều khiển nhanh (hoặc nút nổi tự ẩn) xuất hiện cho phép tạm dừng, đổi nhanh bố cục, bật/tắt *Ken Burns*, đổi hiệu ứng, hiện mã QR mở `/config`, đổi máy chủ hoặc thoát ứng dụng

#### Scenario: Bấm chuyển khung liên tiếp hoặc bấm Back
- **WHEN** người dùng bấm `Phải`/`Trái` liên tiếp hoặc bấm nút `Back`
- **THEN** `Phải`/`Trái` hủy chuyển cảnh đang dở và nhảy gọn tới khung mới nhất (giữ đúng lịch sử bấm lùi), còn `Back` đóng thanh/mã QR đang mở hoặc hỏi xác nhận trước khi thoát

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
