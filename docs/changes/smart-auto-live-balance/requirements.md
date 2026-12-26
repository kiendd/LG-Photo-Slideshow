---
change: smart-auto-live-balance
---

# Delta requirements

## ADDED Requirements

### REQ-MEDIA-SERVER-022: Cân bằng ghép ảnh Smart Auto với tuỳ chọn mật độ khung đơn và ưu tiên Live Photo ngang
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI cho phép bộ lập lịch *Smart Auto* ghép tự nhiên các ảnh dọc (bao gồm cả ảnh dọc có Apple Live Photo) vào bố cục nhiều cột hoặc tạp chí (`2 ảnh`, `3 cột đứng`, `3 ảnh 1+2`), chỉ *ưu tiên* (không ép buộc `100%`) các ảnh ngang có Live Photo vào hạn mức khung đơn theo mức mật độ đang chọn (*Cân bằng*: xấp xỉ `35%` ảnh ngang làm khung đơn; *Ưu tiên ghép nhiều ảnh*: xấp xỉ `15%`; *Ưu tiên 1 ảnh lớn*: xấp xỉ `65%`), giữ ảnh panorama siêu rộng ở khung đơn toàn màn hình, và khi phát ngẫu nhiên PHẢI xen kẽ khung để không xuất hiện quá `2` khung đơn liên tiếp chừng nào vẫn còn khung ghép khả dụng.

#### Scenario: Thư viện có nhiều ảnh dọc Live Photo ở mức Cân bằng
- **WHEN** thư viện ảnh chứa phần lớn ảnh dọc kèm Apple Live Photo và người dùng dùng bố cục *Smart Auto* ở mức *Cân bằng*
- **THEN** các ảnh dọc Live Photo được ghép gọn vào khung nhiều ảnh thay vì bị ép thành khung đơn, tỷ lệ khung đơn toàn màn hình giảm rõ rệt (tập trung vào panorama và nhóm ảnh ngang được ưu tiên), và mỗi ảnh vẫn xuất hiện đúng một lần trong vòng chiếu

#### Scenario: Chuyển đổi giữa Ưu tiên ghép nhiều ảnh và Ưu tiên 1 ảnh lớn
- **WHEN** người dùng đổi tuỳ chọn *Cân bằng Smart Auto* từ *Ưu tiên ghép nhiều ảnh* sang *Ưu tiên 1 ảnh lớn*
- **THEN** danh sách khung được lập lại ngay lập tức với số khung đơn toàn màn hình tăng tương ứng rõ rệt (ưu tiên ảnh ngang có Live Photo trước khi dùng ảnh ngang tĩnh)

#### Scenario: Chống dồn khung đơn liên tiếp khi phát ngẫu nhiên
- **WHEN** thứ tự phát là ngẫu nhiên và danh sách khung có cả khung đơn lẫn khung ghép nhiều ảnh
- **THEN** thứ tự trình chiếu xen kẽ đều giữa khung ghép và khung đơn sao cho không xuất hiện chuỗi quá `2` khung đơn liên tiếp chừng nào vẫn còn khung ghép chưa xếp

### REQ-TV-SLIDESHOW-049: Tuỳ chọn điều chỉnh mật độ ghép Smart Auto trên TV và trang /config
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị tuỳ chọn *Cân bằng Smart Auto* gồm 3 mức (*Cân bằng*, *Ưu tiên ghép nhiều ảnh*, *Ưu tiên 1 ảnh lớn*) trong màn hình Cài đặt của ứng dụng TV gốc, TV Web và trang `/config`; khi người dùng thay đổi tuỳ chọn này, hệ thống PHẢI tự động nạp lại danh sách khung trình chiếu theo mật độ mới mà không làm đổi trạng thái nhận diện chế độ trình chiếu cài sẵn hiện hành.

#### Scenario: Đổi mức Cân bằng Smart Auto ngay trên TV hoặc /config
- **WHEN** người dùng đang xem *Slideshow gia đình* ở chế độ *Smart Auto* và đổi *Cân bằng Smart Auto* sang *Ưu tiên ghép nhiều ảnh*
- **THEN** danh sách khung trên TV được nạp lại theo mức mật độ mới trong khi nhãn chế độ *Slideshow gia đình* vẫn được giữ nguyên

### REQ-SETTINGS-SYNC-014: Lưu trữ, đồng bộ và mặc định tương thích ngược cho tuỳ chọn Cân bằng Smart Auto
**Target**: product.settings-sync
**Status**: active
**Statement**: Hệ thống PHẢI lưu trữ bền vững theo từng thiết bị và đồng bộ hai chiều trong vòng 2 giây giữa Media Server, TV gốc, TV Web và trang `/config` cho tuỳ chọn *Cân bằng Smart Auto*, đồng thời tự động đặt mặc định tương thích ngược là *Cân bằng* khi đọc tệp cấu hình cũ chưa có trường này mà không làm mất dữ liệu hay sai lệch nhận diện chế độ trình chiếu cài sẵn.

#### Scenario: Đồng bộ hai chiều tuỳ chọn Cân bằng Smart Auto theo từng thiết bị
- **WHEN** người dùng chọn một mức *Cân bằng Smart Auto* trên một thiết bị TV hoặc trên trang `/config`
- **THEN** giá trị mới được lưu bền vững riêng cho đúng thiết bị đó trên Media Server, giữ nguyên khi khởi động lại và phản ánh trên đầu kia trong vòng 2 giây

#### Scenario: Nạp tệp cấu hình cũ chưa có trường Cân bằng Smart Auto
- **WHEN** hệ thống nạp một tệp cấu hình phiên bản cũ chưa chứa tuỳ chọn *Cân bằng Smart Auto*
- **THEN** hệ thống tự hiểu là mức *Cân bằng* và giữ nguyên toàn bộ các thiết lập khác đã lưu

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
