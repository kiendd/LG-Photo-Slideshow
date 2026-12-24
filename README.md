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

### Gắn USB ở chế độ chỉ đọc (khuyến nghị)

```bash
sudo mkdir -p /mnt/usb-photos
sudo mount -o ro /dev/sda1 /mnt/usb-photos
```

### Cách A — Chạy trực tiếp bằng Node.js + `systemd`

1. Cài công cụ xử lý ảnh siêu nhẹ trên Raspberry Pi OS:
   ```bash
   sudo apt update && sudo apt install -y libvips-tools ffmpeg
   ```
2. Chép `package.json`, `package-lock.json` và `dist/` lên `/opt/lg-slideshow/`, chạy `npm ci --omit=dev`.
3. Chép [lg-slideshow.service](deploy/lg-slideshow.service) vào `/etc/systemd/system/lg-slideshow.service` và khởi chạy:
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now lg-slideshow
   sudo journalctl -u lg-slideshow -n 20
   ```
   Trong log sẽ hiện rõ địa chỉ LAN, ví dụ:
   - TV URL: `http://192.168.1.10:3456`
   - Config: `http://192.168.1.10:3456/config`

### Cách B — Chạy bằng Docker (`linux/arm/v7`)

```bash
docker build -f deploy/Dockerfile -t lg-slideshow:arm .
docker run -d --name lg-slideshow --restart unless-stopped \
  -p 3456:3456 \
  -v /mnt/usb-photos:/usb:ro \
  -v /var/lib/lg-slideshow:/data \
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
