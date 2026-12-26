---
change: smart-layout-fill-and-live-settings
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-019: Cân bằng khung đơn toàn màn hình và khung ghép trong chế độ Smart Auto
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI phân bổ xen kẽ hài hoà giữa khung đơn toàn màn hình và khung ghép nhiều ảnh trong chế độ *Smart Auto* theo hướng phòng trưng bày: toàn bộ ảnh panorama siêu rộng, ảnh động Apple Live Photo và xấp xỉ một nửa số ảnh ngang chuẩn được trình chiếu ở khung đơn toàn màn hình, trong khi ảnh dọc được ghép thành `2 ảnh song song` hoặc `3 cột đứng`, phần ảnh còn lại được xen kẽ vào `3 ảnh (1+2)` và `lưới 2×2` mà không bỏ sót bất kỳ ảnh nào.

#### Scenario: Thư viện gồm ảnh ngang và ảnh dọc xen kẽ trong chế độ Smart Auto
- **WHEN** Media Server lập danh sách khung cho một thư viện ảnh có cả ảnh ngang chuẩn và ảnh dọc trong chế độ *Smart Auto*
- **THEN** danh sách khung chứa một tỷ lệ rõ rệt các khung đơn toàn màn hình từ ảnh ngang (xấp xỉ một nửa số ảnh ngang chuẩn), ảnh dọc được ghép gọn vào bố cục nhiều cột hoặc kết hợp với ảnh ngang ở `3 ảnh (1+2)` và `lưới 2×2`, và mỗi ảnh xuất hiện đúng một lần trong vòng chiếu

#### Scenario: Ảnh panorama và ảnh động Apple Live Photo trong chế độ Smart Auto
- **WHEN** thư viện ảnh trong chế độ *Smart Auto* có ảnh panorama siêu rộng hoặc ảnh có kèm chuyển động Apple Live Photo
- **THEN** Media Server ưu tiên tách các ảnh đó thành khung đơn toàn màn hình để thể hiện trọn vẹn nội dung và chuyển động ảnh

### REQ-TV-SLIDESHOW-034: Hiển thị tràn toàn màn hình không viền đen ở chế độ Lấp đầy và khung đơn
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị ảnh bao phủ `100%` diện tích ô chứa mà không để hở bất kỳ dải viền đen nào ở chế độ *Lấp đầy* (`fill`) ngay cả khi đang bật chuyển động Ken Burns trên cả ứng dụng TV gốc lẫn TV Web, đồng thời luôn hiển thị khung đơn 1 ảnh tràn sát mép màn hình với lề ngoài bằng `0px` bất kể tuỳ chọn khoảng cách viền đang chọn.

#### Scenario: Chế độ Lấp đầy kết hợp chuyển động Ken Burns trên khung đơn và khung ghép
- **WHEN** người dùng trình chiếu khung đơn hoặc khung ghép nhiều ảnh ở chế độ *Lấp đầy* khi Ken Burns đang bật
- **THEN** trong suốt chu kỳ phóng/trượt của Ken Burns, mọi cạnh ô ảnh đều được lấp kín bởi hình ảnh và không xuất hiện viền hay dải đen nào ở các mép

#### Scenario: Khung đơn khi khoảng cách viền đặt là Mỏng hoặc Vừa
- **WHEN** ứng dụng TV hiển thị một khung đơn 1 ảnh trong lúc khoảng cách viền ngăn cách đang đặt ở mức *Mỏng* hoặc *Vừa*
- **THEN** khung đơn vẫn hiển thị tràn kín màn hình với lề ngoài bằng `0px`, trong khi khoảng cách viền đã chọn vẫn áp dụng bình thường cho các khung ghép nhiều ảnh

### REQ-TV-SLIDESHOW-035: Giữ thanh tiến trình rõ ràng và cập nhật tức thì khi chỉnh thời gian khung
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tuân thủ tuỳ chọn *Hiện thanh tiến trình*: khi đang bật thì hiển thị thanh tiến trình thời gian ở cạnh dưới rõ ràng (độ dày đủ nhìn rõ trên màn hình TV, tránh bị cắt bởi overscan và luôn duy trì hiển thị trên ứng dụng TV gốc ngay cả ở chế độ *Siêu mượt*), đồng thời tính lại ngay thời lượng và phần trăm tiến độ của khung đang chiếu mỗi khi người dùng thay đổi cài đặt thời gian mà không làm thanh tiến trình biến mất trong lúc mở hoặc sau khi đóng bảng Cài đặt; khi đang tắt (chẳng hạn ở chế độ *Khung tranh kỹ thuật số*) thì ẩn gọn thanh tiến trình.

#### Scenario: Thay đổi thời gian cố định hoặc ngẫu nhiên khi đang xem hoặc đang mở Cài đặt
- **WHEN** tuỳ chọn *Hiện thanh tiến trình* đang bật và người dùng chỉnh thời gian hiển thị cố định hoặc khoảng thời gian ngẫu nhiên từ bảng Cài đặt trên TV hoặc từ trang `/config`
- **THEN** thời lượng và bộ đếm của khung đang chiếu được cập nhật ngay lập tức, thanh tiến trình tiếp tục hiển thị đúng tỷ lệ tương ứng cả khi đóng bảng Cài đặt lẫn khi nhận đồng bộ từ xa trên TV gốc và TV Web

#### Scenario: Chuyển sang chế độ Siêu mượt trên ứng dụng TV gốc
- **WHEN** tuỳ chọn *Hiện thanh tiến trình* đang bật và người dùng chọn chế độ hiệu năng *Siêu mượt* trên ứng dụng TV gốc
- **THEN** ứng dụng TV gốc vẫn tắt Ken Burns và chuyển hiệu ứng về dạng chuyển mờ nhẹ nhưng vẫn giữ hiển thị thanh tiến trình thời gian ở cạnh dưới màn hình

#### Scenario: Tắt tuỳ chọn Hiện thanh tiến trình
- **WHEN** người dùng tắt tuỳ chọn *Hiện thanh tiến trình* hoặc chọn chế độ *Khung tranh kỹ thuật số*
- **THEN** thanh tiến trình thời gian ở cạnh dưới màn hình được ẩn gọn trên cả ứng dụng TV gốc lẫn TV Web

### REQ-TV-SLIDESHOW-036: Áp dụng tức thì thay đổi hiển thị lên khung đang chiếu trên TV
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI áp dụng ngay lập tức các thay đổi về chế độ trình chiếu có sẵn, chế độ tỷ lệ hiển thị, khoảng cách viền, chuyển động Ken Burns, chế độ hiệu năng, ẩn/hiện thanh tiến trình và lớp phủ thông tin lên khung đang hiển thị trên TV mà không phải chờ chuyển sang khung tiếp theo, bao gồm việc tự tải nền mờ cho khung hiện tại nếu người dùng chuyển sang *Fit nền mờ*.

#### Scenario: Đổi chế độ tỷ lệ, khoảng cách viền, thanh tiến trình hoặc chế độ có sẵn khi đang xem ảnh
- **WHEN** người dùng chọn một chế độ trình chiếu có sẵn hoặc đổi chế độ tỷ lệ hiển thị, khoảng cách viền, Ken Burns, ẩn/hiện thanh tiến trình hay lớp phủ thông tin ngay trên TV hoặc từ trang `/config`
- **THEN** khung ảnh đang hiển thị phản ánh ngay thay đổi mới trên màn hình mà không cần chờ hết thời gian của khung

#### Scenario: Chuyển từ Lấp đầy sang Fit nền mờ trên khung hiện tại
- **WHEN** khung hiện tại đang hiển thị ở chế độ *Lấp đầy* và người dùng chuyển sang chế độ *Fit nền mờ*
- **THEN** ứng dụng TV tự nạp ảnh nền mờ cho khung đang chiếu và hiển thị đúng nền mờ thay vì để nền đen

### REQ-TV-SLIDESHOW-037: Chuyển nhanh giữa 3 chế độ trình chiếu có sẵn và tự nhận diện Tuỳ chỉnh
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cho phép người dùng chọn nhanh 1 chạm giữa 3 chế độ trình chiếu có sẵn (*Slideshow gia đình*, *Khung tranh kỹ thuật số*, *Tiệc / Trưng bày*) từ thanh điều khiển nhanh trên TV, đầu thẻ *Trình chiếu* trong bảng Cài đặt TV (TV gốc & TV Web) và đầu trang `/config`; khi chọn một chế độ thì toàn bộ nhóm tuỳ chọn thời gian, bố cục, tỷ lệ hiển thị, chuyển cảnh, Ken Burns, Live Photo, thanh tiến trình và lớp phủ thuộc chế độ đó được áp dụng ngay lập tức nhưng KHÔNG ghi đè thư mục ảnh, tuỳ chọn quét thư mục con, thứ tự phát ảnh, độ phân giải tối đa hoặc cài đặt nhạc nền; nếu người dùng chỉnh lẻ bất kỳ tuỳ chọn nào thuộc phạm vi chế độ sau đó thì nhãn chế độ tự động chuyển sang *Tuỳ chỉnh*.

#### Scenario: Chọn chế độ Khung tranh kỹ thuật số từ Remote TV hoặc điện thoại
- **WHEN** người dùng chọn chế độ *Khung tranh kỹ thuật số* trên thanh điều khiển nhanh, trong bảng Cài đặt TV hoặc trên `/config`
- **THEN** hệ thống tự đặt thời gian cố định `60` giây, bố cục *1 ảnh toàn màn hình*, tỷ lệ *Lấp đầy*, chuyển cảnh *Mờ dần* `1,5` giây, tắt Ken Burns, tắt Live Photo, ẩn thanh tiến trình, chỉ giữ *Đồng hồ* (tắt ngày chụp, địa điểm và album), đồng thời giữ nguyên thư mục ảnh, thứ tự phát ảnh, độ phân giải tối đa và trạng thái nhạc nền hiện tại

#### Scenario: Chuyển sang Tiệc / Trưng bày hoặc quay về Slideshow gia đình
- **WHEN** người dùng chọn *Tiệc / Trưng bày* hoặc *Slideshow gia đình*
- **THEN** hệ thống áp dụng ngay bộ thông số tương ứng (*Tiệc / Trưng bày*: cố định `8` giây, *Smart Auto*, *Lấp đầy*, chuyển cảnh *Ngẫu nhiên* `0,7` giây, bật Ken Burns & Live Photo, hiện thanh tiến trình, tắt toàn bộ lớp phủ; *Slideshow gia đình*: ngẫu nhiên `10–30` giây, *Smart Auto*, *Lấp đầy*, chuyển cảnh *Ngẫu nhiên* `0,9` giây, bật Ken Burns & Live Photo, hiện thanh tiến trình, bật đủ lớp phủ) mà không chạm tới thư mục hay nhạc nền

#### Scenario: Chỉnh lẻ một tuỳ chọn sau khi đã chọn chế độ có sẵn
- **WHEN** người dùng đang ở chế độ *Khung tranh kỹ thuật số* rồi chủ động chỉnh lẻ thời gian khung hoặc bật thêm ngày chụp
- **THEN** thay đổi lẻ vẫn được lưu và áp dụng bình thường, còn nhãn chế độ hiển thị tự động chuyển thành *Tuỳ chỉnh* mà không làm thay đổi các tuỳ chọn khác

### REQ-SETTINGS-SYNC-009: Đặt chế độ Lấp đầy làm mặc định và tự chuyển đổi cấu hình mặc định cũ một lần
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI đặt chế độ *Lấp đầy (cắt gọn)* (`fill`) làm giá trị mặc định cho tỷ lệ hiển thị ảnh trên Media Server, trang `/config` và ứng dụng TV, đồng thời thực hiện chuyển đổi một lần từ `fit-blur` sang `fill` đối với tệp cấu hình cũ chưa có dấu chuyển đổi nhưng giữ nguyên mọi tuỳ chọn khác và tôn trọng nếu người dùng chủ động chuyển lại *Fit nền mờ* về sau.

#### Scenario: Khởi chạy lần đầu chưa có tệp cấu hình lưu sẵn
- **WHEN** hệ thống khởi động lần đầu mà chưa có tệp cấu hình nào được lưu trên máy chủ
- **THEN** chế độ tỷ lệ hiển thị ảnh mặc định là *Lấp đầy (cắt gọn)* (`fill`) trên cả Media Server, `/config` và ứng dụng TV

#### Scenario: Nâng cấp từ tệp cấu hình cũ và người dùng đổi lại sau đó
- **WHEN** Media Server nạp tệp cấu hình cũ chưa có dấu chuyển đổi mặc định và đang lưu `fit-blur`
- **THEN** hệ thống tự chuyển đổi một lần sang `fill`, lưu dấu đã chuyển đổi cùng toàn bộ các thiết lập khác, và nếu sau đó người dùng chủ động chọn lại *Fit nền mờ* thì giá trị mới được giữ nguyên qua các lần khởi động lại

### REQ-SETTINGS-SYNC-010: Lưu trữ và đồng bộ tuỳ chọn ẩn/hiện thanh tiến trình cùng trạng thái chế độ trình chiếu
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững tuỳ chọn *Hiện thanh tiến trình* (mặc định bật và tự đặt là bật khi đọc tệp cấu hình cũ chưa có trường này), đồng thời đồng bộ hai chiều trong vòng 2 giây giữa Media Server, trang `/config`, ứng dụng TV gốc và TV Web cho cả tuỳ chọn ẩn/hiện thanh tiến trình lẫn trạng thái chế độ trình chiếu hiện hành (*Slideshow gia đình*, *Khung tranh kỹ thuật số*, *Tiệc / Trưng bày* hoặc *Tuỳ chỉnh*).

#### Scenario: Chọn chế độ trình chiếu hoặc ẩn thanh tiến trình trên trang /config
- **WHEN** người dùng chọn một chế độ trình chiếu có sẵn hoặc bật/tắt *Hiện thanh tiến trình* trên trang `/config`
- **THEN** Media Server lưu bền vững cấu hình và ứng dụng TV nhận đủ các tuỳ chọn mới kèm nhãn chế độ đang kích hoạt trong vòng 2 giây

#### Scenario: Khởi động lại với tệp cấu hình cũ chưa có tuỳ chọn ẩn/hiện thanh tiến trình
- **WHEN** Media Server nạp tệp cấu hình phiên bản cũ chưa chứa tuỳ chọn ẩn/hiện thanh tiến trình
- **THEN** hệ thống tự đặt mặc định *Hiện thanh tiến trình* là bật mà không làm mất bất kỳ cấu hình nào đã lưu

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
