# LG Slideshow (TV LG webOS Native + Raspberry Pi 2)

Ứng dụng trình chiếu ảnh gia đình 60fps cho **TV LG UN7350PTD (webOS 5.0, firmware `04.64`, chưa root)** lấy ảnh, **Apple Live Photo (`.MOV`)** và **nhạc nền (`.MP3`)** từ ổ USB gắn trên **Raspberry Pi 2** qua mạng LAN.

## Kiến trúc

- **Media Server (`server/`)**: chạy trên Raspberry Pi 2 (ARMv7, 1GB RAM), đọc USB **chỉ đọc (read-only)**, tự mount & dò ổ USB (`USB_ROOT=auto`), quy hoạch thông minh `photo/` + `music/`, ghép ảnh thông minh, xoay EXIF, giải mã toạ độ GPS ra địa điểm tiếng Việt, trích xuất Apple Live Photo (`.MOV` ≤ 5 giây) không tiếng, phát luồng nhạc `.MP3`, lưu đệm LRU (`CACHE_MAX_MB=512`, `MAX_CONCURRENCY=1`) và tự phản hồi dò tìm LAN qua UDP cổng `41234`.
- **Ứng dụng TV Native (`tv-native/` — khuyến nghị)**: C++17 / SDL2 / OpenGL ES 2.0 (`dist/com.lgslideshow.app_2.0.0_arm.ipk`), kết xuất GPU 60fps, **14 hiệu ứng chuyển cảnh hoạt hoạ** (+ `Cut` & `Random`), phát Live Photo không tiếng, phát nhạc nền `.MP3` (không phát sinh phụ thuộc `.so` mới), **bảng Cài đặt đầy đủ 4 thẻ**, thanh điều khiển nhanh và mã QR mở `/config`.
- **Bản Web TV dự phòng (`tv-app/`)**: tương thích Chromium 68 (`dist/com.lgslideshow.app_1.0.0_all.ipk` hoặc mở trực tiếp `http://<IP-Pi>:3456` trên trình duyệt tích hợp TV).
- **Trang cấu hình điện thoại (`mobile-ui/`)**: phục vụ tại `http://<IP-Pi>:3456/config`, đồng bộ hai chiều tức thì qua SSE.

---

## 1. Chuẩn bị ổ USB (khuyên dùng)

Khuyến nghị chia 2 thư mục gốc trên USB (không phân biệt hoa/thường):

```text
USB/
├── photo/                  # Ảnh (.jpg, .jpeg, .png, .webp) & Live Photo (.mov ≤ 5s cùng tên gốc)
│   ├── Da Lat/
│   │   ├── IMG_1234.JPG
│   │   └── IMG_1234.MOV    # Tự ghép làm ảnh động không tiếng
│   └── Tet 2025/
└── music/                  # Nhạc nền (.mp3) — tự loại trừ khỏi thư viện ảnh (bỏ qua cover.jpg)
    ├── chill.mp3
    └── Acoustic/
```

> Hệ thống vẫn **tương thích ngược**: nếu bạn để ảnh/nhạc tự do ngoài gốc USB mà không tạo `photo/` hay `music/`, server vẫn tự quét đầy đủ bình thường.

---

## 2. Cài đặt mới từ đầu

### 2.1. Cài Media Server trên Raspberry Pi 2

SSH vào Raspberry Pi 2 và chạy:

```bash
git clone https://github.com/kiendd/LG-Photo-Slideshow.git /opt/lg-slideshow
cd /opt/lg-slideshow
sudo bash deploy/install-pi.sh
```

Script sẽ tự:
- Cài `git`, `libvips-tools`, `ffmpeg`, `exfatprogs`, `ntfs-3g`, và `nodejs`/`npm` (nếu chưa có).
- Cài rule `udev` + `systemd` để hễ cắm bất kỳ ổ USB nào (FAT32 / exFAT / NTFS / ext4) sẽ tự mount **chỉ đọc (`ro`)** vào `/media/lg-slideshow/<thiết-bị>`.
- Build ứng dụng và bật dịch vụ nền `lg-slideshow.service` với **`USB_ROOT=auto`**.

Xem log khởi động và địa chỉ IP LAN:
```bash
sudo journalctl -u lg-slideshow -n 25 --no-pager
```

> **Lưu ý:** lần đầu khởi động (hoặc khi có nhiều ảnh), hãy chờ server quét xong USB rồi mới gọi `curl http://localhost:3456/api/status`.

### 2.2. Build & đóng gói `.ipk` (trên máy Mac/PC có Node 20+ & Docker)

```bash
npm install
npm run build
npm run build:native
npm run package:ipk
npm run package:ipk:native
```

Đầu ra trong thư mục `dist/`:
- **`dist/com.lgslideshow.app_2.0.0_arm.ipk`** — Bản **Native ARMv7** 60fps (khuyên dùng cho LG UN7350PTD).
- **`dist/com.lgslideshow.app_1.0.0_all.ipk`** — Bản **Web dự phòng** (Chromium 68).

> Nếu build trên Pi 2 chậm (1GB RAM), bạn có thể chạy `npm run build` trên máy Mac rồi chép `dist/` sang `/opt/lg-slideshow/` trước khi chạy `sudo bash deploy/install-pi.sh`.

### 2.3. Cài đặt lên TV LG UN7350PTD (chưa root)

1. Trên TV, mở **LG Content Store** → cài **Developer Mode** → đăng nhập tài khoản LG Developer và bật **Dev Mode Status**.
2. Trên máy tính cùng mạng LAN, mở **webOS Dev Manager** → kết nối tới IP TV.
3. Chọn file **`dist/com.lgslideshow.app_2.0.0_arm.ipk`** → bấm **Install**.
4. Mở **LG Slideshow** trên TV — app sẽ **tự dò tìm Raspberry Pi 2 trong mạng LAN** (nếu không tự thấy thì nhập `IP:3456` bằng bàn phím trên màn hình, chỉ nhập 1 lần).

> **Dự phòng không cần Developer Mode:** mở trình duyệt web tích hợp trên TV và truy cập thẳng `http://<IP-Pi>:3456`.

---

## 3. Hướng dẫn Cập nhật (Update)

### 3.1. Cập nhật Media Server trên Raspberry Pi 2

```bash
cd /opt/lg-slideshow
git pull
npm install
npm run build
sudo systemctl restart lg-slideshow
sudo journalctl -u lg-slideshow -n 20 --no-pager
```

*(Nếu chỉ cập nhật giao diện/tính năng phía TV Native thì không cần cập nhật lại Pi 2. Chỉ cần chạy lại `sudo bash deploy/install-pi.sh` khi có thay đổi ở rule `udev` hoặc file `systemd` service.)*

### 3.2. Cập nhật ứng dụng trên TV LG

1. Nếu tự build lại trên máy Mac/PC:
   ```bash
   git pull
   npm run build
   npm run build:native
   npm run package:ipk:native
   ```
2. Mở **webOS Dev Manager** → chọn file **`dist/com.lgslideshow.app_2.0.0_arm.ipk`** → bấm **Install** để cài đè (mọi cấu hình lưu trên Pi 2 đều được giữ nguyên).
   > Nếu TV báo lỗi khi cài đè từ bản Web `1.0.0` cũ sang bản Native `2.0.0`, hãy gỡ bản cũ trên TV trước rồi cài lại bản `2.0.0`.

---

## 4. Điều khiển trên Remote TV & Điện thoại

- **`Trái` / `Phải`**: lùi / tới khung ảnh (bấm lùi giữ nguyên tổ hợp ghép ảnh trước đó).
- **`OK` / `Play-Pause` / click màn hình**: mở thanh điều khiển nhanh (12 nút tự xếp 2 hàng: *Tạm dừng*, *Cài đặt*, *Bố cục*, *Ken Burns*, *Hiệu ứng*, *Live Photo*, *Nhạc*, *Âm lượng*, *Bài tiếp*, *Mã QR `/config`*, *Đổi Server*, *Thoát*).
- **Di chuyển con trỏ Magic Remote → bấm `Cài đặt` góc trên phải**: mở thẳng **bảng Cài đặt đầy đủ 4 thẻ** (*Trình chiếu*, *Bố cục & Hiệu ứng*, *Nhạc & Lớp phủ*, *Thư mục & Hệ thống*):
  - `◀` / `▶`: chỉnh trực tiếp giá trị.
  - `OK`: mở lưới `4×4` chọn nhanh 16 hiệu ứng chuyển cảnh, tích chọn thư mục hoặc bật/tắt mục đang chọn.
  - `Back`: quay lại / đóng bảng.
- **`Lên` / `Xuống` / `Info`**: ẩn/hiện lớp phủ đồng hồ & thông tin ảnh.
- **Điện thoại**: quét mã QR trên màn hình TV hoặc mở `http://<IP-Pi>:3456/config`.

---

## 5. Xem log & Xử lý sự cố

- **Theo dõi log trực tiếp trên Pi 2**:
  ```bash
  sudo journalctl -u lg-slideshow -f
  ```
- **Kiểm tra trạng thái USB & API trên Pi 2**:
  ```bash
  curl http://localhost:3456/api/status
  ```
- **Debug app Native trực tiếp qua SSH trên TV LG** (nếu cần xem log chạy trong `jailer`):
  ```bash
  XDG_RUNTIME_DIR=/tmp/xdg /usr/bin/jailer -t native_devmode -i com.lgslideshow.app -p /media/developer/apps/usr/palm/applications/com.lgslideshow.app /media/developer/apps/usr/palm/applications/com.lgslideshow.app/lg-slideshow '{"@system_native_app":true,"nid":"com.lgslideshow.app"}'
  ```
