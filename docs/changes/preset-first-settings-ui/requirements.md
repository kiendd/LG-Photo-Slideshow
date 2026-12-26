---
change: preset-first-settings-ui
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-038: Màn hình Cài đặt ưu tiên Chế độ trên TV kèm lối tắt Thư mục và Nhạc nền
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị màn hình chọn chế độ nổi bật đầu tiên mỗi khi người dùng mở Cài đặt trên TV (cả ứng dụng TV gốc lẫn TV Web), gồm 4 thẻ lớn (*Slideshow gia đình*, *Khung tranh kỹ thuật số*, *Tiệc / Trưng bày*, *Tuỳ chỉnh chi tiết…*) với dấu nhận biết rõ chế độ đang dùng và tóm tắt ngắn gọn, kèm hàng lối tắt truy cập nhanh *Thư mục ảnh* và *Nhạc nền* ngay phía dưới; toàn bộ thông số cấu hình sâu chỉ mở ra khi người dùng chủ động chọn *Tuỳ chỉnh chi tiết…* (hoặc bấm vào lối tắt *Thư mục ảnh* để mở thẳng danh sách thư mục), và phím `Back` PHẢI quay lùi đúng từng tầng (cài đặt chi tiết → màn hình chọn chế độ → quay lại trình chiếu).

#### Scenario: Mở Cài đặt lần đầu khi đang dùng một chế độ có sẵn
- **WHEN** người dùng bấm nút *Cài đặt* trên TV trong lúc hệ thống đang ở chế độ *Khung tranh kỹ thuật số*
- **THEN** màn hình Cài đặt mở ra với 4 thẻ chế độ lớn (thẻ *Khung tranh kỹ thuật số* được làm nổi bật rõ trạng thái đang dùng), hiển thị hàng lối tắt *Thư mục ảnh* và *Nhạc nền* ngay phía dưới, và không phơi bày ngay danh sách dài các tuỳ chọn chi tiết

#### Scenario: Đổi nhanh giữa các chế độ có sẵn ngay trên màn hình chính
- **WHEN** người dùng di chuyển bằng Remote TV hoặc con trỏ Magic Remote và chọn *Slideshow gia đình* hoặc *Tiệc / Trưng bày*
- **THEN** hệ thống áp dụng ngay chế độ mới lên trình chiếu và cập nhật dấu *Đang dùng* sang thẻ vừa chọn mà không buộc người dùng đi vào bảng cấu hình chi tiết

#### Scenario: Đi sâu vào Tuỳ chỉnh chi tiết và quay lại bằng phím Back
- **WHEN** người dùng chọn thẻ *Tuỳ chỉnh chi tiết…* để chỉnh lẻ các thông số rồi bấm phím `Back`
- **THEN** lần bấm `Back` đầu tiên đưa người dùng quay về màn hình chọn chế độ nổi bật, và lần bấm `Back` tiếp theo đóng Cài đặt để tiếp tục trình chiếu

### REQ-TV-SLIDESHOW-039: Thu gọn tuỳ chỉnh chi tiết theo chế độ trên trang điện thoại /config
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị 4 thẻ chế độ lớn (*Slideshow gia đình*, *Khung tranh kỹ thuật số*, *Tiệc / Trưng bày*, *Tuỳ chỉnh chi tiết…*) ở đầu trang `/config`, luôn giữ hiển thị hai mục dùng chung *Thư mục nguồn (USB)* và *Nhạc nền (MP3)* ngay phía dưới, đồng thời tự động thu gọn các nhóm thông số chi tiết (*Trình chiếu*, *Khung hình & Ghép ảnh*, *Hiệu ứng chuyển cảnh*, *Lớp phủ thông tin*) khi đang kích hoạt chế độ có sẵn và chỉ mở rộng khi người dùng bấm *Tuỳ chỉnh chi tiết…* hoặc khi cấu hình hiện hành ở trạng thái *Tuỳ chỉnh*.

#### Scenario: Mở trang /config khi đang ở chế độ có sẵn
- **WHEN** người dùng mở trang `/config` trên điện thoại trong lúc hệ thống đang chạy một trong 3 chế độ có sẵn
- **THEN** đầu trang nổi bật 4 thẻ chế độ với chế độ đang chạy được đánh dấu rõ, hai mục *Thư mục nguồn (USB)* và *Nhạc nền (MP3)* vẫn hiển thị đầy đủ để thao tác ngay, còn các nhóm thông số chi tiết được thu gọn gọn gàng

#### Scenario: Mở rộng để chỉnh sâu hoặc khi TV đang ở trạng thái Tuỳ chỉnh
- **WHEN** người dùng bấm vào thẻ *Tuỳ chỉnh chi tiết…* trên `/config` hoặc trang `/config` nhận cấu hình *Tuỳ chỉnh* từ TV
- **THEN** các nhóm thông số chi tiết tự động mở rộng đầy đủ để người dùng chỉnh lẻ từng mục, và khi người dùng bấm lại một trong 3 chế độ có sẵn thì các nhóm chi tiết tự động thu gọn trở lại

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
