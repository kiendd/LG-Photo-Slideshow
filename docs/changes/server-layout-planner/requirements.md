---
change: server-layout-planner
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-009: Lập danh sách khung khớp tỷ lệ thực với hình dáng từng ô ghép
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI phân tích tỷ lệ khung hình thực (`width/height` sau xoay EXIF) của toàn bộ ảnh đã lọc để ghép ảnh vào các bố cục có hình dáng ô tương thích nhất trên màn hình 16:9.

#### Scenario: Ảnh panorama và ảnh ngang đơn lẻ
- **WHEN** kho ảnh có ảnh tỷ lệ siêu rộng (`≥ 1,9`) trong chế độ *Smart Auto*
- **THEN** Media Server phân bổ ảnh đó vào khung đơn toàn màn hình thay vì ghép chung vào ô nhỏ

#### Scenario: Ảnh dọc chuẩn và ảnh dọc cao
- **WHEN** kho ảnh có 2 ảnh dọc chuẩn (`3:4` hoặc `2:3`) hoặc 3 ảnh dọc cao (`aspect ≤ 0,68`) trong chế độ *Smart Auto*
- **THEN** 2 ảnh dọc chuẩn được ghép vào bố cục `2 ảnh song song` và 3 ảnh dọc cao được ghép vào bố cục `3 cột đứng`

#### Scenario: Kết hợp ảnh dọc và ảnh ngang kiểu tạp chí
- **WHEN** kho ảnh có 1 ảnh dọc hoặc vuông đi kèm 2 ảnh ngang trong chế độ *Smart Auto*
- **THEN** Media Server tạo bố cục `3 ảnh (1 lớn + 2 nhỏ)` với ảnh dọc/vuông đặt ở ô lớn bên trái và 2 ảnh ngang đặt ở hai ô nhỏ chồng bên phải

#### Scenario: Bốn ảnh ngang tỷ lệ 16:9
- **WHEN** kho ảnh có 4 ảnh ngang cùng nhóm phù hợp trong chế độ *Smart Auto*
- **THEN** Media Server CÓ THỂ ghép thành `lưới 2×2` với độ lệch tỷ lệ thấp nhất

### REQ-MEDIA-SERVER-010: Ưu tiên gom ảnh cùng album hoặc gần ngày chụp và bảo toàn đủ ảnh
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI ưu tiên ghép các ảnh cùng album hoặc gần ngày chụp vào chung một khung ở chế độ *Smart Auto*, tôn trọng đúng bố cục ở chế độ thủ công nhưng vẫn gán ảnh vào ô khớp tỷ lệ nhất và không bỏ sót ảnh nào trong một vòng chiếu.

#### Scenario: Ưu tiên ảnh cùng album khi lập khung Smart Auto
- **WHEN** kho ảnh gồm nhiều ảnh từ hai album khác nhau có cả ảnh dọc và ảnh ngang xen kẽ
- **THEN** Media Server ưu tiên ghép các ảnh trong cùng một album và gần ngày chụp với nhau vào chung khung, đồng thời mỗi ảnh xuất hiện đúng một lần trong vòng chiếu

#### Scenario: Gán vị trí ô tốt nhất cho bố cục thủ công
- **WHEN** người dùng chọn bố cục thủ công `3 ảnh (1+2)` với nhóm ảnh gồm 2 ảnh ngang và 1 ảnh dọc
- **THEN** Media Server giữ đúng bố cục `3 ảnh (1+2)` và đặt ảnh dọc vào ô lớn bên trái cùng 2 ảnh ngang ở bên phải

### REQ-MEDIA-SERVER-011: Cung cấp điểm truy vấn danh sách khung kèm độ phân giải đề xuất
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI cung cấp điểm truy vấn trả về danh sách khung trình chiếu đã lập bố cục kèm mức độ phân giải đề xuất cho từng ô, và tự động tính lại khi thư viện ảnh hoặc cấu hình liên quan thay đổi.

#### Scenario: Truy vấn danh sách khung trình chiếu
- **WHEN** ứng dụng TV gửi yêu cầu lấy danh sách khung đã lập bố cục
- **THEN** Media Server trả về danh sách khung có định danh bố cục, danh sách ảnh theo đúng thứ tự ô và mức độ phân giải đề xuất cho từng ô (`960px`, `1280px`, `1920px` hoặc `3840px`)

#### Scenario: Tự tính lại khi đổi cấu hình hoặc cập nhật USB
- **WHEN** danh sách ảnh trên USB thay đổi hoặc người dùng đổi thư mục, thứ tự phát hay chế độ bố cục
- **THEN** lần truy vấn tiếp theo trả về danh sách khung mới phản ánh đúng thay đổi đó

### REQ-TV-SLIDESHOW-014: Trình chiếu trực tiếp theo danh sách khung từ Media Server
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI trình chiếu trực tiếp theo thứ tự và bố cục danh sách khung do Media Server cung cấp, giữ lịch sử bấm lùi đúng tổ hợp ảnh và lặp vô hạn khi hết danh sách.

#### Scenario: Trình chiếu và bấm lùi đúng tổ hợp ảnh từ server
- **WHEN** ứng dụng TV nhận danh sách khung từ Media Server và người dùng bấm phím lùi sau khi chuyển khung
- **THEN** TV hiển thị lại chính xác bố cục và vị trí từng ảnh của khung trước đó

#### Scenario: Lặp vô hạn khi hết vòng chiếu
- **WHEN** TV trình chiếu xong khung cuối cùng trong danh sách khung do server trả về
- **THEN** TV tự động quay lại đầu vòng chiếu tiếp theo mà không dừng màn hình

### REQ-TV-SLIDESHOW-015: Tự làm mới danh sách khung khi thư viện hoặc cấu hình thay đổi
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tự động tải lại danh sách khung từ Media Server trong vòng 2 giây khi nhận thông báo thay đổi thư viện ảnh, thư mục nguồn, quét thư mục con, thứ tự phát hoặc chế độ bố cục.

#### Scenario: Đổi chế độ bố cục trên điện thoại
- **WHEN** người dùng đổi bố cục ghép ảnh hoặc thứ tự phát trên trang `/config`
- **THEN** TV nhận sự kiện cập nhật, tải lại danh sách khung mới từ Media Server và áp dụng lên màn hình trong vòng 2 giây

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
