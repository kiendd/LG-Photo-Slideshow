---
change: live-photo-transitions-music
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-016: Nhận diện, ghép cặp và phục vụ dữ liệu chuyển động Apple Live Photo
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI tự động ghép cặp tệp `.MOV` cùng tên gốc trong cùng thư mục với ảnh tĩnh (không phân biệt hoa/thường, thời lượng không quá 5 giây) ở chế độ chỉ đọc trên USB và cung cấp dữ liệu chuyển động không tiếng đã tối ưu lưu đệm trong giới hạn tài nguyên của Raspberry Pi 2.

#### Scenario: Thư mục chứa cặp ảnh tĩnh và tệp Live Photo hợp lệ
- **WHEN** thư mục trên USB có cặp tệp cùng tên gốc (ví dụ `IMG_1234.JPG` và `IMG_1234.MOV`) với thời lượng video không quá 5 giây
- **THEN** Media Server gắn cờ ảnh động vào siêu dữ liệu của ảnh tĩnh tương ứng và phục vụ dữ liệu chuyển động không tiếng khi ứng dụng TV yêu cầu, không ghi sửa gì lên USB

#### Scenario: Bỏ qua tệp MOV độc lập, quá dài hoặc hỏng
- **WHEN** USB chứa tệp `.MOV` không có ảnh tĩnh cùng tên, tệp `.MOV` dài hơn 5 giây, tệp ẩn `._*.MOV` hoặc tệp `.MOV` bị hỏng
- **THEN** Media Server bỏ qua tệp đó an toàn, ghi cảnh báo ngắn đối với tệp lỗi đọc được và không làm gián đoạn danh sách ảnh tĩnh hay máy chủ

### REQ-MEDIA-SERVER-017: Quét thư viện nhạc nền MP3 và phục vụ luồng phát chỉ đọc
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI ưu tiên quét tệp `.mp3` hợp lệ bên trong thư mục `music` (không phân biệt hoa/thường, kể cả thư mục con) ở chế độ chỉ đọc khi thư mục này tồn tại trên USB, tự dự phòng quét toàn bộ USB khi không có `music`, bỏ qua tệp ẩn/hệ thống, phản ánh thay đổi nóng khi thêm/xoá tệp hoặc rút/cắm USB và phục vụ danh sách cùng luồng âm thanh `.mp3` qua mạng LAN.

#### Scenario: Phát hiện và cập nhật danh sách nhạc MP3 theo quy hoạch hoặc dự phòng
- **WHEN** USB có thư mục `music/` chứa tệp `.mp3` (kể cả trong thư mục con) hoặc không có `music/` nhưng có tệp `.mp3` nằm rải rác trên USB, xen kẽ tệp ẩn `._*.mp3`
- **THEN** Media Server chỉ quét trong `music/` nếu thư mục này tồn tại (ngược lại quét toàn USB), loại bỏ tệp ẩn `._*.mp3`, thông báo cập nhật thư viện nhạc trong vòng 2 giây khi thêm/xoá tệp và phục vụ luồng phát đọc được cho ứng dụng TV

#### Scenario: USB không có nhạc hoặc chứa tệp MP3 hỏng
- **WHEN** USB không có tệp `.mp3` nào hoặc chứa một tệp `.mp3` bị hỏng không đọc được
- **THEN** Media Server trả danh sách rỗng (khi không có nhạc) hoặc bỏ qua tệp hỏng an toàn mà không làm gián đoạn quá trình phục vụ ảnh

### REQ-MEDIA-SERVER-018: Quy hoạch thư mục thông minh photo/ và music/ trên USB có tương thích ngược
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI sử dụng thư mục `photo` hoặc `photos` (không phân biệt hoa/thường) làm gốc thư viện ảnh khi thư mục đó tồn tại trên USB, chứa ảnh hợp lệ và không có ảnh nằm trực tiếp ngoài gốc USB, đồng thời luôn loại trừ thư mục `music` (nếu tồn tại) khỏi thư viện ảnh và danh sách album.

#### Scenario: USB được quy hoạch theo thư mục photo/ và music/
- **WHEN** USB có `photo/Da Lat/IMG_1.JPG`, `music/song.mp3` cùng `music/cover.jpg` và không có ảnh nằm rời ngoài gốc
- **THEN** thư viện ảnh lấy `photo/` làm gốc với tên album là `Da Lat` (không mang tiền tố `photo/`), loại trừ hoàn toàn `music/` cùng `cover.jpg` khỏi ảnh và danh sách album, còn thư viện nhạc chỉ lấy tệp `.mp3` từ `music/`

#### Scenario: USB để ảnh tự do ngoài gốc
- **WHEN** USB chứa ảnh đặt trực tiếp ở thư mục gốc hoặc nhiều thư mục album ngang cấp mà không gom vào `photo/`
- **THEN** hệ thống vẫn quét đầy đủ toàn bộ ảnh hợp lệ như trước và chỉ loại trừ thư mục `music/` (nếu có)

### REQ-TV-SLIDESHOW-029: Phát chuyển động không tiếng cho ảnh động Apple Live Photo
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI phát chuyển động không tiếng một lần khi hiển thị khung chứa ảnh có kèm Live Photo (khi tuỳ chọn này đang bật) rồi chuyển mượt sang dừng ở ảnh tĩnh sắc nét trong phần thời gian còn lại của khung.

#### Scenario: Hiển thị ảnh Live Photo khi tuỳ chọn đang bật
- **WHEN** khung slideshow chuyển sang một ảnh có cờ Live Photo và tuỳ chọn phát ảnh động đang bật
- **THEN** ứng dụng phát trọn đoạn chuyển động không tiếng một lần đúng theo bố cục hiện tại rồi dừng êm trên ảnh tĩnh sắc nét cho đến hết thời lượng khung

#### Scenario: Tắt Live Photo hoặc tải dữ liệu chuyển động thất bại
- **WHEN** người dùng tắt tuỳ chọn Live Photo hoặc dữ liệu chuyển động không tải/giải mã được
- **THEN** ứng dụng hiển thị ngay ảnh tĩnh sắc nét mà không báo lỗi che màn hình và không làm trễ nhịp chuyển khung

### REQ-TV-SLIDESHOW-030: Mở rộng bộ hiệu ứng chuyển cảnh lên 14 kiểu điện ảnh và hình học
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hỗ trợ đầy đủ 14 hiệu ứng chuyển cảnh hoạt hoạ (*Fade*, *Slide*, *Push*, *Cross-Zoom*, *Fade qua đen*, *Trượt dọc*, *Quét ngang*, *Quét chéo*, *Mở rèm hai bên*, *Vòng tròn Iris*, *Rèm sáo*, *Lật 3D*, *Xoay khối 3D*, *Mờ chuyển tiếp*) cùng *Cut* và *Random* xoay vòng toàn bộ 14 hiệu ứng hoạt hoạ ở thời lượng tuỳ chỉnh `0,5–2` giây trên cả ứng dụng TV gốc lẫn bản Web dự phòng.

#### Scenario: Chọn một trong 10 hiệu ứng chuyển cảnh mới
- **WHEN** người dùng chọn bất kỳ hiệu ứng nào trong 10 kiểu mới với thời lượng chuyển cảnh đã cấu hình (ví dụ `1,2` giây)
- **THEN** lần chuyển sang khung tiếp theo thể hiện đúng hiệu ứng đó một cách mượt mà trong đúng thời lượng đã chọn

#### Scenario: Chế độ ngẫu nhiên xoay vòng toàn bộ hiệu ứng mới
- **WHEN** cấu hình chuyển cảnh được đặt ở chế độ *Random*
- **THEN** các lần chuyển khung liên tiếp sử dụng luân phiên toàn bộ 14 kiểu hiệu ứng hoạt hoạ mà không chỉ giới hạn ở 4 kiểu cũ

### REQ-TV-SLIDESHOW-031: Phát nhạc nền MP3 tự động lặp vòng kèm điều khiển nhanh trên TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tự động phát ngẫu nhiên lặp vô hạn các tệp `.mp3` khả dụng trên USB ở âm lượng mặc định `40%` khi tính năng nhạc nền đang bật, đồng thời cho phép bật/tắt, chỉnh âm lượng và chuyển bài trên thanh điều khiển nhanh của TV mà không làm gián đoạn trình chiếu ảnh.

#### Scenario: Tự động phát nhạc nền khi có tệp MP3 trên USB
- **WHEN** ứng dụng TV kết nối tới Media Server có ít nhất một tệp `.mp3` và tuỳ chọn nhạc nền đang bật
- **THEN** nhạc nền tự phát ngẫu nhiên lặp vòng ở âm lượng cấu hình (mặc định `40%`) đồng thời với slideshow ảnh

#### Scenario: Điều khiển nhạc nền nhanh bằng Remote TV
- **WHEN** người dùng mở thanh điều khiển nhanh trên TV và thao tác bật/tắt nhạc, tăng/giảm âm lượng hoặc chuyển bài tiếp theo
- **THEN** thao tác có hiệu lực ngay lập tức đối với âm thanh nền mà không dừng hay giật slideshow đang chiếu

#### Scenario: Xử lý lỗi tệp MP3 và rút USB nóng
- **WHEN** một tệp `.mp3` không phát được hoặc ổ USB bị rút ra khỏi Raspberry Pi 2 khi nhạc đang phát
- **THEN** ứng dụng tự bỏ qua bài lỗi sang bài hợp lệ tiếp theo, tạm dừng nhạc êm ái khi mất USB và tự phát lại khi USB được cắm lại mà không làm văng ứng dụng

### REQ-SETTINGS-SYNC-007: Lưu trữ và đồng bộ cấu hình Live Photo, hiệu ứng mở rộng và nhạc nền
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững, áp dụng mặc định tương thích ngược và đồng bộ hai chiều trong vòng 2 giây giữa TV và trang `/config` cho các tuỳ chọn phát ảnh động Live Photo, 14 hiệu ứng chuyển cảnh mở rộng và nhạc nền `.MP3` (bật/tắt, âm lượng `0–100%`, chế độ phát ngẫu nhiên/tuần tự và lệnh chuyển bài).

#### Scenario: Thay đổi cấu hình trên trang điện thoại /config
- **WHEN** người dùng bật/tắt Live Photo, chọn một hiệu ứng mới, chỉnh âm lượng nhạc nền hoặc bấm chuyển bài trên trang `/config`
- **THEN** thay đổi được lưu bền vững trên Media Server và ứng dụng TV áp dụng đồng bộ trong vòng 2 giây

#### Scenario: Nạp lại tệp cấu hình phiên bản cũ
- **WHEN** Media Server khởi động với tệp cấu hình đã lưu trước khi có các tuỳ chọn mới
- **THEN** hệ thống giữ nguyên mọi cấu hình cũ và tự điền mặc định hợp lệ (bật Live Photo, bật nhạc nền, âm lượng `40%`, chế độ phát ngẫu nhiên)

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
