---
change: random-effects-options
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-043: Nhóm chuyển cảnh Ngẫu nhiên êm dịu và ghi chú giới hạn của chế độ Siêu mượt
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI đưa lựa chọn chuyển cảnh *Ngẫu nhiên* lên đầu danh sách lựa chọn trên cả TV gốc, TV Web và trang `/config`, bổ sung lựa chọn *Ngẫu nhiên êm dịu* (chỉ quay vòng 5 hiệu ứng mượt gồm *Fade*, *Fade qua đen*, *Cross-Zoom*, *Mở rèm hai bên*, *Mờ chuyển tiếp* và tránh lặp cùng một hiệu ứng ở hai lần chuyển khung liên tiếp), đồng thời hiển thị ghi chú rõ ràng ngay trong màn hình Cài đặt khi chế độ hiệu năng *Siêu mượt* đang khoá hiệu ứng chuyển cảnh về mờ nhẹ và tắt chuyển động Ken Burns.

#### Scenario: Chọn chế độ chuyển cảnh Ngẫu nhiên êm dịu
- **WHEN** người dùng đang ở chế độ hiệu năng *Cân bằng* và chọn kiểu chuyển cảnh *Ngẫu nhiên êm dịu* trên TV hoặc trên `/config`
- **THEN** các lần chuyển khung liên tiếp chỉ sử dụng ngẫu nhiên trong nhóm 5 hiệu ứng mượt (*Fade*, *Fade qua đen*, *Cross-Zoom*, *Mở rèm hai bên*, *Mờ chuyển tiếp*) mà không phát sinh hiệu ứng xoay 3D hay quét gắt, và hai khung kề nhau không lặp lại cùng một hiệu ứng

#### Scenario: Cảnh báo rõ ràng khi chế độ hiệu năng Siêu mượt đang bật
- **WHEN** người dùng mở mục cấu hình hiệu ứng trên TV gốc, TV Web hoặc trang `/config` trong lúc chế độ hiệu năng đang đặt là *Siêu mượt*
- **THEN** giao diện hiển thị ghi chú rõ ràng cho biết chế độ *Siêu mượt* đang tạm khoá các hiệu ứng chuyển cảnh đa dạng và chuyển động Ken Burns về dạng mờ nhẹ để giữ độ mượt, kèm gợi ý chuyển sang *Cân bằng* để dùng đầy đủ

### REQ-TV-SLIDESHOW-044: Chuyển động Ken Burns đa hướng kèm chế độ Ngẫu nhiên
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI nâng cấp tuỳ chọn chuyển động Ken Burns trên cả ứng dụng TV gốc lẫn TV Web thành 6 chế độ rõ ràng gồm *Tắt*, *Ngẫu nhiên* (tự động chọn trong 6 kiểu phóng và lia đa hướng và tránh lặp cùng một hướng ở hai khung liên tiếp), *Zoom vào*, *Zoom ra*, *Lia ngang* và *Lia dọc*, đồng thời bảo đảm trong mọi kiểu chuyển động ảnh vẫn bao phủ kín ô hiển thị mà không lộ viền đen khi đang ở chế độ *Lấp đầy*.

#### Scenario: Bật chuyển động Ken Burns ở chế độ Ngẫu nhiên
- **WHEN** người dùng chọn chế độ Ken Burns là *Ngẫu nhiên* trong lúc chế độ hiệu năng là *Cân bằng*
- **THEN** mỗi khung trình chiếu mới áp dụng một kiểu phóng hoặc lia trong 6 hướng chuyển động khả dụng, không lặp lại đúng hướng của khung liền trước, và không để hở cạnh đen nào trên màn hình ở chế độ *Lấp đầy*

#### Scenario: Chọn một hướng Ken Burns cố định hoặc tắt hẳn
- **WHEN** người dùng chọn một chế độ cố định như *Lia ngang*, *Zoom ra* hoặc *Tắt*
- **THEN** ứng dụng TV áp dụng đúng hướng chuyển động đã chọn (hoặc đứng yên hoàn toàn khi chọn *Tắt*) ngay trên khung đang xem hoặc từ khung tiếp theo

### REQ-TV-SLIDESHOW-045: Chế độ Ngẫu nhiên cho thời lượng chuyển cảnh
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp tuỳ chọn *Ngẫu nhiên* cho thời lượng chuyển cảnh bên cạnh các mức cố định `0,5`–`2,0` giây trên TV gốc, TV Web và trang `/config`; khi bật chế độ *Ngẫu nhiên*, mỗi lần chuyển khung PHẢI tự chọn một thời lượng hợp lệ trong khoảng `0,7`–`1,5` giây.

#### Scenario: Kích hoạt thời lượng chuyển cảnh Ngẫu nhiên
- **WHEN** người dùng chuyển chế độ thời lượng chuyển cảnh sang *Ngẫu nhiên* và xem qua nhiều khung ảnh liên tiếp
- **THEN** mỗi lần chuyển khung hoàn tất với thời lượng nằm trong khoảng `0,7`–`1,5` giây và không bị giật về giá trị ngoài khoảng cho phép

### REQ-TV-SLIDESHOW-046: Đổi ảnh từng ô trên khung ghép nhiều ảnh kèm chế độ Ngẫu nhiên
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp tuỳ chọn *Kiểu đổi ảnh khung ghép* gồm *Đổi cả khung*, *Đổi từng ô* và *Ngẫu nhiên* trên cả ứng dụng TV gốc, TV Web và trang `/config`; khi khung hiện tại có từ 2 ô ảnh trở lên và hệ thống thực hiện lượt *Đổi từng ô*, chỉ duy nhất 1 ô được chuyển hiệu ứng sang một ảnh mới chưa trùng với bất kỳ ô nào đang hiển thị trong khi các ô còn lại giữ nguyên (không lặp lại đúng vị trí ô ở hai lượt đổi liên tiếp và bảo toàn lịch sử khi bấm lùi `Back`), còn ở bố cục hỗn hợp (*Smart Auto* hoặc *Mix*), sau một chuỗi ngắn các lượt đổi từng ô hệ thống PHẢI chuyển sang khung/bố cục tiếp theo để các khung đơn toàn màn hình vẫn tiếp tục xuất hiện tự nhiên.

#### Scenario: Đổi từng ô trên khung ghép từ 2 ảnh trở lên
- **WHEN** khung đang trình chiếu chia từ 2 ảnh trở lên và người dùng chọn *Kiểu đổi ảnh khung ghép* là *Đổi từng ô*
- **THEN** đến lượt chuyển ảnh tiếp theo chỉ có duy nhất 1 ô ảnh chuyển mượt sang một ảnh mới không trùng với các ảnh ở những ô còn lại, các ô khác đứng yên ổn định, lượt kế tiếp chọn một vị trí ô khác với lượt ngay trước đó, và bấm phím lùi `Back` khôi phục lại đúng tổ hợp ảnh trước lượt đổi

#### Scenario: Chế độ Ngẫu nhiên xen kẽ giữa đổi từng ô và đổi cả khung
- **WHEN** người dùng chọn *Kiểu đổi ảnh khung ghép* là *Ngẫu nhiên* và xem qua nhiều khung ảnh ghép liên tiếp
- **THEN** hệ thống xen kẽ ngẫu nhiên giữa việc chỉ thay ảnh vào 1 ô của khung ghép hiện tại và việc chuyển sang toàn bộ khung ảnh mới

#### Scenario: Kết hợp đổi từng ô với bố cục Smart Auto hoặc Mix
- **WHEN** người dùng dùng bố cục *Smart Auto* hoặc *Mix* kết hợp với chế độ *Đổi từng ô* hoặc *Ngẫu nhiên*
- **THEN** sau một chuỗi ngắn lượt đổi từng ô trên cùng một khung ghép, hệ thống tự chuyển sang khung kế tiếp với bố cục mới (bao gồm cả khung đơn toàn màn hình) thay vì giữ cố định một bố cục lưới duy nhất

### REQ-SETTINGS-SYNC-013: Lưu trữ, đồng bộ và tương thích ngược cho các tuỳ chọn hiệu ứng ngẫu nhiên
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững theo từng thiết bị và đồng bộ hai chiều trong vòng 2 giây giữa Media Server, TV gốc, TV Web và trang `/config` cho các tuỳ chọn nhóm chuyển cảnh *Ngẫu nhiên êm dịu*, chế độ Ken Burns đa hướng, chế độ thời lượng chuyển cảnh *Ngẫu nhiên* và *Kiểu đổi ảnh khung ghép*, đồng thời tương thích ngược hoàn toàn với tệp cấu hình cũ (tự ánh xạ giá trị bật/tắt Ken Burns cũ thành *Ngẫu nhiên* hoặc *Tắt*, giữ nguyên giá trị thời lượng chuyển cảnh cố định đã lưu, và đặt mặc định tương thích ngược cho *Kiểu đổi ảnh khung ghép* là *Đổi cả khung* khi tệp cấu hình cũ chưa có trường này mà không làm mất cấu hình hoặc làm sai lệch trạng thái nhận diện chế độ trình chiếu cài sẵn).

#### Scenario: Đồng bộ tuỳ chọn hiệu ứng ngẫu nhiên giữa TV và trang /config
- **WHEN** người dùng chọn chuyển cảnh *Ngẫu nhiên êm dịu*, Ken Burns *Ngẫu nhiên*, thời lượng chuyển cảnh *Ngẫu nhiên* hoặc *Kiểu đổi ảnh khung ghép* trên một thiết bị TV hoặc trên trang `/config`
- **THEN** cấu hình mới được lưu riêng cho đúng thiết bị đó trên Media Server, giữ nguyên khi khởi động lại và phản ánh đầy đủ trên đầu kia trong vòng 2 giây

#### Scenario: Nạp tệp cấu hình cũ chỉ có cờ bật/tắt Ken Burns và số thời lượng cố định
- **WHEN** hệ thống đọc tệp cấu hình phiên bản cũ lưu trạng thái Ken Burns dạng bật/tắt, thời lượng chuyển cảnh cố định và chưa có tuỳ chọn *Kiểu đổi ảnh khung ghép*
- **THEN** trạng thái bật Ken Burns được hiểu tương đương là *Ngẫu nhiên*, trạng thái tắt được hiểu là *Tắt*, thời lượng chuyển cảnh cố định cũ được giữ nguyên, *Kiểu đổi ảnh khung ghép* mặc định là *Đổi cả khung*, và chế độ trình chiếu cài sẵn vẫn được nhận diện chính xác

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
