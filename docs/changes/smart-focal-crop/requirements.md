---
change: smart-focal-crop
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-047: Căn khung thông minh ưu tiên khuôn mặt và trọng tâm chủ thể ở chế độ Lấp đầy
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI tự động dịch vùng cắt ảnh theo vị trí khuôn mặt hoặc chủ thể nổi bật ở chế độ *Lấp đầy* cho cả khung đơn lẫn từng ô trong khung ghép nhiều ảnh: khi phát hiện một hoặc nhiều khuôn mặt, hệ thống PHẢI gom khung bao các khuôn mặt và đặt vùng mặt gần đường `1/3` trên của khung hiển thị kèm khoảng thoáng đỉnh đầu hợp lý thay vì cắt cứng ở chính giữa; khi không phát hiện khuôn mặt thì căn theo vùng nổi bật nhất của ảnh, đồng thời thực hiện phân tích nền trên ứng dụng TV gốc mà không làm giảm độ mượt trình chiếu hay phụ thuộc vào việc nâng cấp máy chủ.

#### Scenario: Ảnh dọc có người đứng ở phần dưới hiển thị trên khung ngang 16:9
- **WHEN** một ảnh dọc có khuôn mặt người nằm ở nửa dưới được trình chiếu ở chế độ *Lấp đầy* trên khung ngang `16:9`
- **THEN** khung nhìn tự động dịch xuống để đặt khuôn mặt gần đường `1/3` trên của màn hình với khoảng thoáng đỉnh đầu gọn gàng, giảm diện tích bầu trời/khoảng trống thừa phía trên và giữ lại nhiều phần thân người hơn so với cắt giữa

#### Scenario: Ảnh có nhiều khuôn mặt hoặc ảnh không có khuôn mặt
- **WHEN** hệ thống hiển thị một ảnh có nhiều khuôn mặt ở các vị trí khác nhau hoặc một ảnh phong cảnh/đồ vật không có khuôn mặt
- **THEN** với ảnh nhiều khuôn mặt khung crop bao trọn tối đa nhóm khuôn mặt theo tỷ lệ ô hiển thị; với ảnh không có khuôn mặt hệ thống căn vào vùng chi tiết nổi bật nhất (hoặc giữ chính giữa nếu ảnh đồng nhất) mà không gây lỗi hiển thị

#### Scenario: Áp dụng đồng đều trên các ô của khung ghép nhiều ảnh
- **WHEN** người dùng trình chiếu khung ghép `2`, `3` hoặc `4` ảnh ở chế độ *Lấp đầy*
- **THEN** mỗi ô ảnh được phân tích và căn khung trọng tâm độc lập theo đúng tỷ lệ chiều rộng/cao của ô đó

### REQ-TV-SLIDESHOW-048: Giữ vùng chủ thể trong khung nhìn và không hở viền đen khi chạy Ken Burns
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI phối hợp chuyển động phóng và lia Ken Burns với vùng crop trọng tâm sao cho mọi cạnh ô ảnh vẫn được lấp kín `100%` không xuất hiện viền đen ở chế độ *Lấp đầy*, đồng thời giữ chuyển động bám quanh vùng chủ thể mà không đẩy khuôn mặt đã phát hiện ra khỏi mép hiển thị.

#### Scenario: Chạy Ken Burns đa hướng trên ảnh đã căn khung trọng tâm
- **WHEN** một ảnh đã có toạ độ trọng tâm được trình chiếu ở chế độ *Lấp đầy* trong lúc Ken Burns đang bật
- **THEN** chuyển động phóng/lia bị kẹp an toàn trong phần ảnh còn dư quanh vùng trọng tâm, không để lộ bất kỳ dải đen nào ở các mép và không đẩy khuôn mặt ra ngoài khung hình

### REQ-MEDIA-SERVER-021: Phân tích nền và lưu đệm toạ độ trọng tâm ảnh trên Media Server
**Target**: product.media-server
**Status**: active
**Statement**: Hệ thống PHẢI thực hiện phân tích nền ở chế độ chỉ đọc đối với ổ USB để xác định và lưu đệm bền vững toạ độ trọng tâm chuẩn hoá trong khoảng `[0, 1]` theo định danh ảnh và thời điểm sửa đổi tệp, đồng thời trả kèm toạ độ trọng tâm trong danh sách khung trình chiếu cho ứng dụng TV Web mà không làm chặn quá trình khởi động hay làm chậm việc phục vụ ảnh trực tiếp.

#### Scenario: Trả toạ độ trọng tâm từ bộ nhớ đệm cho danh sách khung trình chiếu
- **WHEN** một ảnh đã được phân tích nền và ứng dụng TV Web yêu cầu danh sách khung trình chiếu từ Media Server
- **THEN** dữ liệu trả về kèm toạ độ trọng tâm hợp lệ trong đoạn `[0, 1]` của ảnh đó và được giữ lại sau khi khởi động lại Media Server chừng nào tệp ảnh gốc chưa thay đổi

#### Scenario: Ảnh chưa kịp phân tích trọng tâm khi vừa cắm USB
- **WHEN** người dùng mở trình chiếu ngay sau khi thêm ảnh mới hoặc cắm USB mà tác vụ phân tích nền chưa hoàn tất
- **THEN** Media Server vẫn trả về danh sách khung và phục vụ ảnh ngay lập tức mà không chờ đợi, còn ứng dụng TV Web hiển thị mặc định ở giữa khung cho tới khi có kết quả phân tích

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
