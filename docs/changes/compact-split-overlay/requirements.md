---
change: compact-split-overlay
---

# Delta requirements

## ADDED Requirements

### REQ-TV-SLIDESHOW-023: Tách riêng đồng hồ và dòng thông tin ảnh gọn sát hai góc dưới màn hình
**Target**: product.tv-slideshow
**Status**: active
**Statement**: Hệ thống PHẢI hiển thị đồng hồ hiện tại và dòng thông tin ảnh dưới dạng hai khối độc lập có nền tối bán trong suốt mỏng gọn vừa khít nội dung từng khối, đặt sát mép ở hai góc dưới đối diện màn hình và tự hoán đổi góc kết hợp dịch chuyển nhẹ theo chu kỳ chống lưu ảnh.

#### Scenario: Bật đồng thời đồng hồ và thông tin ảnh
- **WHEN** slideshow đang chiếu với cả đồng hồ hiện tại và thông tin ảnh (ngày giờ chụp, địa điểm, album hoặc bộ đếm) đang bật
- **THEN** đồng hồ hiển thị trong một khối gọn vừa khít giờ ở một góc dưới sát mép màn hình, còn dòng thông tin ảnh hiển thị trong một khối gọn riêng biệt ở góc dưới đối diện sát mép, không kéo dài nền đen của đồng hồ theo dòng thông tin

#### Scenario: Chỉ bật một trong hai khối hoặc tắt lớp phủ
- **WHEN** người dùng tắt đồng hồ (chỉ giữ thông tin ảnh) hoặc tắt toàn bộ thông tin ảnh (chỉ giữ đồng hồ), hoặc bấm phím ẩn lớp phủ
- **THEN** khối bị tắt biến mất hoàn toàn không để lại khung nền trống, còn khối đang bật vẫn hiển thị gọn sát mép màn hình

#### Scenario: Dịch chuyển chống lưu ảnh theo chu kỳ
- **WHEN** đến chu kỳ dịch chuyển chống lưu ảnh trong khi đang chiếu
- **THEN** khối đồng hồ và khối thông tin ảnh tự hoán đổi góc trái–phải và dịch chuyển nhẹ sát mép mà không chồng lấn nhau

## MODIFIED Requirements

## REMOVED Requirements

## RENAMED Requirements
