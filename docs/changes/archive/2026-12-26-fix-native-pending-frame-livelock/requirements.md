---
change: fix-native-pending-frame-livelock
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-050: Không treo vòng lặp tải khung và tự phục hồi khi khung tiếp theo tải chậm hoặc lỗi
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI giữ yên bộ đếm thời gian ở cuối khung hiện tại (không quay lại từ đầu và không phát sinh yêu cầu chuyển khung lặp vô hạn) trong khi đang chờ tải khung hoặc ô ảnh tiếp theo trên ứng dụng TV gốc, bảo đảm khung ưu tiên chờ hiển thị không bị loại khỏi bộ đệm tải nền, và tự thử lại hoặc bỏ qua khung lỗi kèm thông báo ngắn gọn không che toàn màn hình.

#### Scenario: Khung tiếp theo tải chậm hơn thời lượng slide hoặc tải lỗi
- **WHEN** slideshow hết thời lượng hiển thị và đang hiển thị *"Đang tải khung tiếp theo..."* nhưng khung tiếp theo tải chậm hơn thời lượng khung hoặc giải mã thất bại
- **THEN** bộ đếm thời gian giữ ở mức đầy mà không chạy lại trên cùng slide, khung ưu tiên không bị xoá mất khỏi hàng đợi tải nền, và nếu tải/giải mã thất bại thì ứng dụng tự chuyển sang khung hợp lệ tiếp theo (hoặc hiển thị thông báo lỗi ngắn và thử lại sau vài giây nếu không có khung thay thế)

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
