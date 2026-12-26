---
id: smart-auto-live-balance
title: Cân bằng ghép ảnh Smart Auto cho ảnh dọc Live Photo kèm tuỳ chọn mật độ ghép
status: implemented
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

- **Media Server (`server/src/layout-planner.ts`)**: quy tắc cũ `ar >= 1.9 || Boolean(photo.livePhoto)` ép 100% ảnh dọc Apple Live Photo ra khung đơn `single`, dẫn tới 74% khung là 1 ảnh trên thư viện iCloud thực tế (`337/700` Live Photo, `512/700` dọc).
- **Đồng bộ cấu hình**: `smartAutoBalance` cần đồng bộ theo từng thiết bị qua `shared/`, `server/`, `tv-app/`, `mobile-ui/` và `tv-native/`, nhưng phải nằm **ngoài** `DisplayPresetSpec` để người dùng chỉnh mật độ ghép mà không làm nhảy nhãn chế độ cài sẵn sang *Tuỳ chỉnh*.

### Decisions

1. **Thêm `SmartAutoBalance = 'balanced' | 'collage-first' | 'single-first'` (mặc định `'balanced'`)**:
   - *Chọn*: Đặt ngoài `DisplayPresetSpec`, mặc định `'balanced'` khi tệp cấu hình cũ chưa có trường này.
   - *Loại bỏ*: Đưa vào `DisplayPresetSpec` — sẽ làm thay đổi nhãn chế độ trình chiếu cài sẵn khi người dùng chỉ muốn chỉnh mật độ ghép ảnh.

2. **Quy tắc *Smart Auto* linh hoạt theo PA1**:
   - *Chọn*: Chỉ phân loại `panoramas` theo tỷ lệ khung hình (`ar >= 1.9`); ảnh dọc có Live Photo đi vào nhóm dọc (`tallPortraits`/`portraitsOrSquares`) để ghép vào `trio-cols`, `pair`, `trio` (TV Native & TV Web đều phát Live Photo ngay trong từng ô). Tính hạn mức khung đơn `heroTarget` cho ảnh ngang theo `smartAutoBalance`:
     - `'collage-first'`: `landscapes.length > 4 ? Math.max(1, Math.floor(landscapes.length * 0.15)) : 0`
     - `'balanced'`: `landscapes.length > 4 ? Math.round(landscapes.length * 0.35) : 0`
     - `'single-first'`: `landscapes.length >= 2 ? Math.round(landscapes.length * 0.65) : 0`
     Trong hạn mức `heroTarget`, **ưu tiên** ảnh ngang có `livePhoto` trước (chọn rải đều nếu số Live Photo ngang nhiều hơn hạn mức), sau đó bù bằng ảnh ngang tĩnh; phần dư tiếp tục vào khung ghép `trio`/`grid4`.
   - *Loại bỏ*: Ép 100% ảnh Live Photo ra `single` — làm quá tải khung đơn trên thư viện iPhone.

3. **Xen kẽ chống dồn khung đơn khi `sortOrder === 'random'`**:
   - *Chọn*: Tách riêng `singles` và `collages` sau khi trộn ngẫu nhiên, sau đó xen kẽ sao cho chuỗi khung `single` liên tiếp không vượt quá `2` chừng nào còn `collages` chưa xếp.

### Risks & Trade-offs

- Khi một thư viện rất nhỏ (chỉ có 1–3 ảnh ngang), công thức `heroTarget` cho phép `0` khung đơn ở mức `'balanced'` / `'collage-first'` để giữ trọn bộ ghép `trio`/`grid4` gọn đẹp; ở mức `'single-first'` vẫn giữ khung đơn ngay khi có từ 2 ảnh ngang.

### Migration

- Mở rộng thuần bổ sung (`smartAutoBalance` mặc định `'balanced'`), tương thích ngược 100% với cấu hình cũ.

### Open Questions

Không còn câu hỏi mở.

#### File Map

| File | Responsibility |
|---|---|
| `shared/types.ts` | Thêm `SmartAutoBalance` và trường `smartAutoBalance` trên `Settings` |
| `shared/settings-schema.ts` | Export `SMART_AUTO_BALANCES`, default `'balanced'` và normalize ngoài `DisplayPresetSpec` |
| `server/src/settings-store.ts` | Thêm `'smartAutoBalance'` vào `KNOWN_KEYS` |
| `server/src/layout-planner.ts` | Cân bằng ghép ảnh dọc Live Photo, ưu tiên Live Photo ngang theo hạn mức và xen kẽ chống dồn khung đơn |
| `server/src/app.ts` | Đưa `smartAutoBalance` vào khoá memo của `getPlannedSlides` |
| `tv-app/src/main.ts` | Kích hoạt refetch `/api/slides` khi đổi `smartAutoBalance` |
| `tv-app/src/ui-controls.ts` | Hiển thị dòng *Cân bằng Smart Auto* trên TV Web |
| `mobile-ui/public/index.html` | Thêm `#smartAutoBalance` ngay dưới `#layoutMode` |
| `mobile-ui/src/main.ts` | Đồng bộ `#smartAutoBalance` trên `/config` |
| `tv-native/src/models.hpp` | Khai báo `SmartAutoBalance` và helper label/wire |
| `tv-native/src/models.cpp` | Parse/serialize tương thích ngược cho `smartAutoBalance` |
| `tv-native/src/settings_panel.cpp` | Thêm dòng `smart_auto_balance` trong thẻ 1 kèm `requiresSlidesReload` |
| `tv-native/src/main.cpp` | Kích hoạt tải lại slides khi nhận SSE đổi `smartAutoBalance` |
| `tests/shared/settings-schema.test.ts` | Kiểm chứng default, normalize và độc lập preset |
| `tests/server/layout-planner.test.ts` | Kiểm chứng ảnh dọc Live Photo ghép được, 3 mức mật độ và xen kẽ <= 2 khung đơn |
| `tests/server/api-sync.test.ts` | Kiểm chứng đồng bộ API/SSE và DOM `/config` |
| `tests/tv/remote-overlay.test.ts` | Kiểm chứng nhãn & dòng *Cân bằng Smart Auto* trên TV Web |
| `tv-native/tests/core_tests.cpp` | Kiểm chứng lõi C++ cho `SmartAutoBalance` và `SettingsPanelState` |

## Outcome

### Shipped

### Requirements merged

### Deviations from plan

### Commits

### Follow-ups
