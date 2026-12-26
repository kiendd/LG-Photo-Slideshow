---
change: fix-settings-header-dpad-focus
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-042: Điều hướng D-pad tới các nút tiêu đề trong màn hình Cài đặt TV gốc
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI cho phép người dùng di chuyển tiêu điểm bằng phím mũi tên D-pad lên vùng tiêu đề của màn hình Cài đặt trên ứng dụng TV gốc (cả tầng *Chế độ trình chiếu* lẫn tầng *Tuỳ chỉnh chi tiết*) để chọn và kích hoạt nút *Đóng* hoặc nút *← Chế độ* bằng phím `OK`, đồng thời hiển thị viền tiêu điểm rõ ràng trên duy nhất nút đang được chọn và quay lại đúng vùng điều khiển phía dưới khi bấm phím mũi tên xuống.

#### Scenario: Di chuyển bằng phím mũi tên lên nút Đóng và nút ← Chế độ
- **WHEN** người dùng đang ở hàng thẻ trên cùng của tầng *Chế độ trình chiếu* (hoặc thanh thẻ của tầng *Tuỳ chỉnh chi tiết*) rồi bấm phím mũi tên lên (`Up`)
- **THEN** tiêu điểm chuyển lên nút *Đóng* với viền nổi bật rõ ràng (và trong tầng *Tuỳ chỉnh chi tiết* có thể bấm `Left`/`Right` để chuyển qua lại giữa *← Chế độ* và *Đóng*), bấm `OK` thực thi đúng thao tác đóng hộp thoại hoặc quay về tầng *Chế độ trình chiếu*, còn bấm `Down` đưa tiêu điểm trở lại đúng vị trí phía dưới

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
