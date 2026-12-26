---
id: smart-auto-live-balance
title: Cân bằng ghép ảnh Smart Auto cho ảnh dọc Live Photo kèm tuỳ chọn mật độ ghép
status: draft
classification: architectural
created: 2026-12-26
domains: [media-server, tv-slideshow, settings-sync]
---

# Cân bằng ghép ảnh Smart Auto cho ảnh dọc Live Photo kèm tuỳ chọn mật độ ghép

## Why

Trên thư viện ảnh gia đình chụp từ iPhone, tỷ lệ ảnh dọc và Apple Live Photo rất cao (thực tế: 512/700 ảnh dọc và 337/700 ảnh Live Photo). Quy tắc hiện tại ép toàn bộ ảnh có Live Photo ra khung đơn `single` khiến chế độ *Smart Auto* trong *Slideshow gia đình* xuất hiện tới ~74% khung 1 ảnh và liên tục cắt ảnh dọc trên khung ngang `16:9`. Yêu cầu được nâng cấp phân loại từ **Bounded** lên **Architectural** vì người dùng muốn bổ sung thêm một tuỳ chọn cấu hình đồng bộ qua cả Media Server, TV gốc, TV Web và trang `/config` (*Cân bằng Smart Auto*: *Cân bằng* / *Ưu tiên ghép nhiều ảnh* / *Ưu tiên 1 ảnh lớn*).

## What Changes

- Điều chỉnh thuật toán *Smart Auto* theo hướng PA1 linh hoạt:
  - Ảnh dọc (kể cả ảnh dọc có Apple Live Photo) **không còn bị ép ra khung đơn**; chúng tham gia ghép tự nhiên vào các bố cục dọc (`pair`, `trio-cols`, `trio`) và vẫn phát chuyển động Live Photo ngay bên trong ô ghép.
  - Ảnh ngang có Apple Live Photo được **ưu tiên** (chứ không ép 100%) vào hạn mức khung đơn `single` theo mức mật độ người dùng chọn; phần ảnh ngang vượt hạn mức vẫn tham gia ghép `trio`/`grid4`.
  - Ảnh panorama siêu rộng giữ ở khung đơn `single`.
  - Khi trộn ngẫu nhiên (`sortOrder = random`), xen kẽ các khung để không xuất hiện quá 2 khung đơn liên tiếp miễn là vẫn còn khung ghép.
- Bổ sung tuỳ chọn *Cân bằng Smart Auto* 3 mức: *Cân bằng* (~35% khung đơn từ ảnh ngang, mặc định), *Ưu tiên ghép nhiều ảnh* (~15%), *Ưu tiên 1 ảnh lớn* (~65%), hiển thị trên TV gốc, TV Web và trang `/config`, đồng bộ hai chiều theo từng thiết bị và nằm ngoài nhận diện chế độ cài sẵn (`DisplayPreset`).

## Scope

### In scope

- Nâng cấp bộ lập kế hoạch *Smart Auto* trên Media Server (`server/`) cho ảnh dọc Live Photo, ưu tiên (không ép buộc) ảnh ngang Live Photo vào hạn mức khung đơn theo 3 mức mật độ và xen kẽ chống dồn khung đơn.
- Thêm tuỳ chọn *Cân bằng Smart Auto* trong lược đồ dùng chung (`shared/`), lưu trữ theo từng thiết bị và đồng bộ hai chiều (`server/`, `tv-native/`, `tv-app/`, `mobile-ui/`).

### Out of scope

- Không thay đổi hành vi của các bố cục thủ công (`single`, `pair`, `trio`, `grid4`, `mix`).
- Không làm ảnh hưởng tới nhận diện các chế độ trình chiếu cài sẵn (*Slideshow gia đình*, *Khung tranh kỹ thuật số*, *Tiệc / Trưng bày*).

## Impact

- Lược đồ cấu hình dùng chung (`shared/`), bộ lập bố cục & đồng bộ theo thiết bị trên Media Server (`server/`).
- Giao diện Cài đặt trên TV gốc (`tv-native/`), TV Web (`tv-app/`) và trang điện thoại `/config` (`mobile-ui/`).
- Bộ kiểm thử đơn vị và tích hợp cho layout planner, schema và đồng bộ API.

## Design

### Context

### Decisions

### Risks & Trade-offs

### Migration

### Open Questions

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
