---
id: tv-lifecycle-back-config-reset
title: Hoàn thiện vòng đời thoát app tắt nhạc, phím Back webOS, lưu bền vững cấu hình và nút Khôi phục mặc định
status: archived
classification: architectural
created: 2026-12-26
archived: 2026-12-26
domains: [tv-slideshow, settings-sync]
---

# Hoàn thiện vòng đời thoát app tắt nhạc, phím Back webOS, lưu bền vững cấu hình và nút Khôi phục mặc định

## Why

Khi sử dụng thực tế trên TV LG webOS 5.0 (và Simulator macOS), 4 vấn đề liên quan trực tiếp tới vòng đời ứng dụng và quản lý cấu hình xảy ra đồng thời:

1. Khi thoát ứng dụng hoặc bấm nút `Home` / chuyển sang ứng dụng khác, nhạc nền MP3 vẫn tiếp tục phát hoặc kéo dài do luồng âm thanh chưa được ngắt ngay khi ẩn/đóng.
2. Khi bấm phím `Back` trên Magic Remote ở màn hình Cài đặt, hệ điều hành chặn phím trước và thoát thẳng ứng dụng thay vì đóng tầng Cài đặt hiện tại.
3. Cấu hình và mã định danh thiết bị trên ứng dụng TV gốc có nguy cơ mất sạch sau mỗi lần mở lại trong môi trường sandbox của TV, đồng thời cấu hình nhạc nền đã lưu chưa được áp dụng ngay khi khởi động.
4. Người dùng chưa có nút *Khôi phục mặc định* để đưa toàn bộ tuỳ chọn trình chiếu về trạng thái gốc nhanh chóng mà không phải nhập lại địa chỉ máy chủ.

## What Changes

- Bổ sung vòng đời tạm dừng trình chiếu và ngắt tiếng tức thì khi ứng dụng bị đưa xuống nền/ẩn (tự phát lại khi quay về), cũng như tắt nhạc nền tức thì (`<= 100ms`) và kết thúc tiến trình sạch sẽ khi chọn thoát hoặc đóng cửa sổ.
- Bổ sung tiếp nhận trực tiếp phím `Back` của Remote LG để lùi đúng 2 tầng trong màn hình Cài đặt (*Tuỳ chỉnh chi tiết* → *Chọn chế độ* → đóng về trình chiếu) và đóng các hộp thoại/màn cài đặt máy chủ thay vì thoát ứng dụng.
- Bổ sung cơ chế chọn vị trí lưu trữ cục bộ có quyền ghi bền vững trên TV để nhớ địa chỉ máy chủ, mã thiết bị và mọi cấu hình qua các lần mở lại, đồng thời áp dụng đầy đủ cấu hình đã lưu (gồm nhạc nền) ngay khi khởi động.
- Bổ sung nút *Khôi phục mặc định* kèm xác nhận 1 bước trên TV gốc, TV Web và trang `/config` để đưa toàn bộ tuỳ chọn về cấu hình gốc (*Slideshow gia đình*) và đồng bộ cho đúng thiết bị đang chọn, giữ nguyên địa chỉ Media Server và mã thiết bị.

## Scope

### In scope

- Ứng dụng TV gốc (và Simulator macOS), ứng dụng TV Web dự phòng, trang cấu hình điện thoại `/config` và Media Server.
- Tắt nhạc nền khi ẩn/chuyển ứng dụng (`Home`) và khi thoát hoàn toàn.
- Xử lý phím `Back` cấp hệ điều hành cho ứng dụng TV gốc và nhất quán phím `Back` trên mọi màn hình/hộp thoại phụ.
- Lưu trữ cục bộ bền vững và nạp áp dụng đầy đủ cấu hình lúc khởi động.
- Nút *Khôi phục mặc định* kèm xác nhận 1 bước (giữ nguyên địa chỉ máy chủ và mã thiết bị).

### Out of scope

- Không tự động kết thúc hẳn tiến trình khi người dùng chỉ bấm nút `Home` hoặc chuyển tạm sang ứng dụng khác (chỉ tạm dừng & ngắt âm thanh, quay lại sẽ phát tiếp).
- Không xoá địa chỉ Media Server hay mã định danh thiết bị khi bấm *Khôi phục mặc định*.
- Không thay đổi thuật toán ghép ảnh, cắt khung khuôn mặt hay định dạng âm thanh/video đang hỗ trợ.

## Impact

- Code dự kiến chạm tới: `tv-native/`, `tv-app/`, `mobile-ui/`, `server/`, `shared/`.
- Kiểm thử dự kiến: `tv-native/tests/core_tests.cpp`, `tests/server/`, `tests/tv/`, `tests/shared/`.
- Tài liệu: cập nhật đồng bộ yêu cầu ở hai miền `product.tv-slideshow` và `product.settings-sync`.

## Design

### Context

Bốn vấn đề được báo cáo trên TV LG webOS 5.0 (và Simulator macOS) nằm ở ranh giới giữa vòng đời hệ điều hành (SDL2 / webOS Wayland / Chromium 68), lưu trữ bền vững trong sandbox `jailer`, và API đặt lại cấu hình trên Pi Media Server. Giải pháp cần giữ nguyên tương thích Chromium 68 cho `tv-app/`, không thêm `.so` mới vào `tv-native/`, và không xoá `serverUrl` / `deviceId` khi reset.

### Decisions

1. **Ngắt âm thanh tức thì & huỷ HTTP có kiểm soát (`REQ-TV-SLIDESHOW-051`)**:
   - *Chọn*: Thêm `AudioPlayer::setSuspended(bool)` tạm dừng thiết bị SDL audio ngay khi nhận `SDL_APP_WILLENTERBACKGROUND` / `SDL_WINDOWEVENT_HIDDEN` / `SDL_WINDOWEVENT_MINIMIZED` và mở lại khi `FOREGROUND` / `SHOWN` / `RESTORED`. Trong `AudioPlayer::shutdown()`, đặt `stop_ = true`, đóng ngay thiết bị audio SDL trước khi `worker_.join()`, đồng thời truyền cờ huỷ `cancel` vào `httpGet`/`httpPutJson`/`httpPostJson` (poll mỗi `100ms`). Cài đặt signal handler cho `SIGTERM`, `SIGINT`, `SIGHUP`, và đảo thứ tự tắt để `audio.shutdown()` chạy đầu tiên. Trên Web TV, bắt `visibilitychange`, `pagehide`, `beforeunload` và gọi `audioEl.removeAttribute('src'); audioEl.load();`.
   - *Loại*: Đợi `worker_.join()` hoàn tất rồi mới đóng thiết bị âm thanh (có thể kẹt tải MP3 tới 30s khiến nhạc vẫn phát khi thoát), hoặc kill tiến trình ngay khi bấm `Home` (mất trải nghiệm resume nhanh).

2. **Tiếp nhận trực tiếp phím `Back` trên webOS SDL2 (`REQ-TV-SLIDESHOW-052`)**:
   - *Chọn*: Đặt `SDL_SetHint("SDL_WEBOS_ACCESS_POLICY_KEYS_BACK", "true")` và `SDL_SetHint("SDL_WEBOS_REGISTER_APP", "true")` trước khi tạo cửa sổ trên Linux/webOS. Tách hàm thuần `isBackKeyCode(sym, scancode)` nhận diện `SDL_SCANCODE_WEBOS_BACK` (`482`), `SDLK_AC_BACK`, `SDLK_ESCAPE`, `SDLK_BACKSPACE`, `461`, `KEY_BACK` (`158`), `XF86Back` (`0x1008FF26`), cùng `isExitKeyCode` cho `SDL_SCANCODE_WEBOS_EXIT` (`505`). Trên Web TV, map phím `Back` ở chế độ `setup` thành `'close'` để ngăn hành vi thoát mặc định.
   - *Loại*: Chỉ dựa vào mã Web DOM `461` (không được phát ra trên SDL-webOS nếu thiếu hint và không khớp scancode `482`).

3. **Chọn đường dẫn cấu hình ghi được & áp dụng đầy đủ lúc khởi động (`REQ-TV-SLIDESHOW-053`)**:
   - *Chọn*: Thêm `resolveWritableConfigPath(candidates)` kiểm tra ưu tiên tệp đã tồn tại ở thư mục ghi được, sau đó đến thư mục đầu tiên tạo được & qua write-probe (`<appDir>/data/lg-slideshow-native.json` khi `$HOME` không ghi được dưới jailer). Gọi `audio.applySettings(settings.music)` và `renderer.applyLiveSettings(...)` ngay lúc khởi động và ở cả nhánh `KeepLocal` / `PushLocal`.
   - *Loại*: Ghi cứng duy nhất vào `$HOME/.lg-slideshow-native.json` mà không kiểm tra quyền ghi.

4. **Khôi phục mặc định 1 bước có xác nhận (`REQ-SETTINGS-SYNC-015`)**:
   - *Chọn*: Thêm `SettingsStore.resetForDevice` và `POST /api/settings/reset` (xoá `extras`, đưa `settings` về `DEFAULT_SETTINGS`, giữ `deviceId`/`deviceName`, tăng `updatedAt` và broadcast SSE `settings:updated`). Thêm UI xác nhận 1 bước trên TV Native (thẻ 4 `reset_defaults` + `AppMode::ResetConfirm`), TV Web (`TvControlsUi` modal xác nhận) và `/config` (khối xác nhận inline), luôn giữ `serverUrl` và `deviceId`.
   - *Loại*: Reset xoá cả `serverUrl`/`deviceId` (buộc người dùng nhập lại IP và sinh thiết bị trùng trên Pi) hoặc reset trực tiếp không có bước xác nhận.

### Risks & Trade-offs

- **Rủi ro `jailer` chặn thư mục ứng dụng**: Fallback chuỗi nhiều đường dẫn (`$LGS_CONFIG_PATH`, `$XDG_CONFIG_HOME`, `$HOME`, `<appDir>/data`, `/media/internal/appdata/com.lgslideshow.app`, `/tmp`) giảm thiểu tối đa trường hợp mất quyền ghi; `/tmp` chỉ là phương án cuối vì không bền sau reboot.
- **Polling `100ms` trong HTTP**: Thêm chi phí CPU không đáng kể trong khi bảo đảm thoát ứng dụng trong `<= 100ms` kể cả khi đang tải MP3/ảnh lớn.
- **Tương thích ngược**: Web TV fallback sang `PUT /api/settings` nếu Pi cũ chưa có `POST /api/settings/reset`.

### Migration

Không yêu cầu migrate dữ liệu cũ. Tệp cấu hình `settings.json` và `devices.json` giữ nguyên cấu trúc; `POST /api/settings/reset` chỉ reset riêng thiết bị được yêu cầu.

### Open Questions

Không có.

## Outcome

### Shipped

Tắt nhạc nền tức thì khi ẩn/thoát app, bắt phím `Back` trên webOS không làm thoát app khi ở Cài đặt, lưu bền vững cấu hình trên thư mục ghi được kèm áp dụng lúc khởi động, và nút Khôi phục mặc định 1 bước có xác nhận trên TV gốc, TV Web và `/config`.

### Requirements merged

- `REQ-TV-SLIDESHOW-051` → `product.tv-slideshow`
- `REQ-TV-SLIDESHOW-052` → `product.tv-slideshow`
- `REQ-TV-SLIDESHOW-053` → `product.tv-slideshow`
- `REQ-SETTINGS-SYNC-015` → `product.settings-sync`

### Deviations from plan

Không có.

### Commits

- `d599b46`
- `622035d`
- `d7e6f25`
- `784d36d`
- `7068ff4`
- `2dcdaa0`
- `43a07fc`

### Follow-ups

- Cài lại gói `com.lgslideshow.app_2.0.0_arm.ipk` lên TV LG UN7350PTD và kiểm thử thực tế phím Back/Home/lưu cấu hình (owner: user).
