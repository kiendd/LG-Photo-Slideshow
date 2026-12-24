# LG Slideshow (TV LG webOS + Raspberry Pi 2)

Ứng dụng trình chiếu ảnh gia đình cho **TV LG UN7350PTD (webOS 5.0 / Chromium 68, chưa root)** lấy ảnh từ **ổ USB gắn trên Raspberry Pi 2** qua mạng LAN.

## Kiến trúc

- **Companion Server (`server/`)**: chạy trên Raspberry Pi 2 (ARMv7, 1GB RAM), đọc ảnh trên USB **chỉ đọc (read-only)**, tự phát hiện rút/cắm USB và thêm/xoá ảnh, xoay đúng chiều theo EXIF, resize theo yêu cầu (`1920px` hoặc `3840px`) với hàng đợi giới hạn luồng (`MAX_CONCURRENCY=1`) và bộ nhớ đệm đĩa LRU (`CACHE_MAX_MB=512`).
- **TV App (`tv-app/`)**: TypeScript không framework, đóng gói IIFE tương thích **Chromium 68**; cài qua gói `.ipk` ở Developer Mode hoặc mở trực tiếp `http://<IP-Pi2>:3456` trên trình duyệt tích hợp TV.
- **Mobile Config UI (`mobile-ui/`)**: phục vụ tại `http://<IP-Pi2>:3456/config`, mở nhanh bằng cách quét mã QR trên màn hình TV, đồng bộ hai chiều tức thì qua SSE.

## 1. Build và đóng gói `.ipk` (trên máy phát triển)

```bash
npm install
npm run build
npm run package:ipk
```

Đầu ra:
- `dist/server/index.js` — Companion Server
- `dist/tv-app/` — TV App (IIFE chuẩn Chromium 68)
- `dist/mobile-ui/` — Trang cấu hình điện thoại
- `dist/com.lgslideshow.app_1.0.0_all.ipk` — Gói cài đặt webOS (đóng gói trực tiếp không cần cài webOS SDK)

## 2. Chạy Companion Server trên Raspberry Pi 2

### Cách A — Cài tự động từ A→Z (tự động mount & detect USB, khuyên dùng)

Chỉ cần clone repo và chạy **1 script duy nhất** trên Raspberry Pi 2:

```bash
git clone https://github.com/kiendd/LG-Photo-Slideshow.git /opt/lg-slideshow
cd /opt/lg-slideshow
sudo bash deploy/install-pi.sh
```

Script sẽ tự:
- Cài `nodejs`, `npm`, `libvips-tools`, `ffmpeg`, `exfatprogs`, `ntfs-3g`.
- Cài rule `udev` + `systemd` để hễ cắm bất kỳ ổ USB nào (FAT32 / exFAT / NTFS / ext4) sẽ tự mount **chỉ đọc (`ro`)** vào `/media/lg-slideshow/<thiết-bị>`. *(Nếu Pi chạy bản Desktop đã tự mount vào `/media/<user>/...` thì giữ nguyên, không mount trùng.)*
- Build và bật dịch vụ nền `lg-slideshow.service` với **`USB_ROOT=auto`** — tự dò ổ USB chứa ảnh và tự chuyển khi rút/cắm USB khác mà không cần gõ lệnh `mount` hay khởi động lại server.

> **Mẹo cho Pi 2 (1GB RAM):** nếu build chậm, bạn có thể chạy `npm run build` trên máy Mac rồi chép thư mục `dist/` sang `/opt/lg-slideshow/` trước khi chạy `sudo bash deploy/install-pi.sh`.

Xem địa chỉ IP LAN và log bất cứ lúc nào:
```bash
sudo journalctl -u lg-slideshow -n 20 --no-pager
```

### Cách B — Chạy thủ công / tuỳ chọn đường dẫn USB

Mặc định `USB_ROOT=auto` tự tìm ổ USB trong `/media/lg-slideshow`, `/media`, `/run/media`, `/mnt` (trên macOS là `/Volumes`):

```bash
node dist/server/index.js
```

Hoặc chỉ định một thư mục ảnh cố định:

```bash
USB_ROOT=/đường/dẫn/thư/mục/ảnh node dist/server/index.js
```

### Cách C — Chạy bằng Docker (`linux/arm/v7`)

```bash
docker build -f deploy/Dockerfile -t lg-slideshow:arm .
docker run -d --name lg-slideshow --restart unless-stopped \
  -p 3456:3456 \
  -v /mnt/usb-photos:/usb:ro \
  -v /var/lib/lg-slideshow:/data \
  -e USB_ROOT=/usb \
  lg-slideshow:arm
```

## 3. Cài đặt lên TV LG UN7350PTD (chưa root)

1. Mở **LG Content Store** trên TV → cài ứng dụng **Developer Mode** → đăng nhập tài khoản LG Developer và bật **Dev Mode Status**.
2. Trên máy tính cùng mạng LAN, dùng **webOS Dev Manager** kết nối tới IP TV.
3. Cài tệp `dist/com.lgslideshow.app_1.0.0_all.ipk`.
4. Mở **LG Slideshow** trên TV → nhập `IP:port` của Raspberry Pi 2 (chỉ nhập 1 lần). Các lần sau TV tự chiếu ngay.

> **Phương án dự phòng không cần Developer Mode:** mở trình duyệt web tích hợp trên TV và truy cập thẳng `http://<IP-Pi2>:3456`.

## 4. Phím điều khiển nhanh trên Remote TV

- **`Trái` / `Phải`**: lùi / tới khung ảnh (bấm lùi giữ nguyên đúng tổ hợp ghép ảnh vừa xem).
- **`OK` / `Play-Pause`**: mở thanh điều khiển nhanh (Tạm dừng, Đổi bố cục, Cài đặt, Mã QR, Đổi Server).
- **`Lên` / `Xuống` / `Info`**: ẩn/hiện lớp phủ đồng hồ, ngày chụp và tên album.
- **`Back`**: đóng bảng đang mở; khi đang chiếu toàn màn hình sẽ hỏi xác nhận thoát.
