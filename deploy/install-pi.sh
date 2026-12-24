#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Vui lòng chạy bằng sudo: sudo bash deploy/install-pi.sh" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SERVICE_USER="${SUDO_USER:-pi}"
if ! id "$SERVICE_USER" >/dev/null 2>&1; then
  SERVICE_USER="root"
fi

echo "==> 1/5 Cài gói hệ thống cần thiết (libvips-tools, ffmpeg, exfatprogs, ntfs-3g)..."
apt-get update
apt-get install -y --no-install-recommends git libvips-tools ffmpeg exfatprogs ntfs-3g

# NodeSource nodejs bundles npm and declares Conflicts: npm — install separately only when missing
if ! command -v node >/dev/null 2>&1; then
  apt-get install -y --no-install-recommends nodejs
fi
if ! command -v npm >/dev/null 2>&1; then
  apt-get install -y --no-install-recommends npm
fi
NODE_BIN="$(command -v node)"
NPM_BIN="$(command -v npm)"
echo "    Node: ${NODE_BIN} ($("${NODE_BIN}" -v)) | npm: ${NPM_BIN} ($("${NPM_BIN}" -v))"

echo "==> 2/5 Cài cấu hình tự động mount USB chỉ đọc (udev + systemd)..."
mkdir -p /media/lg-slideshow
install -m 755 "${APP_DIR}/deploy/udev/lg-slideshow-usb-mount.sh" /usr/local/bin/lg-slideshow-usb-mount.sh
install -m 644 "${APP_DIR}/deploy/udev/lg-slideshow-usb@.service" /etc/systemd/system/lg-slideshow-usb@.service
install -m 644 "${APP_DIR}/deploy/udev/99-lg-slideshow-usb.rules" /etc/udev/rules.d/99-lg-slideshow-usb.rules
udevadm control --reload-rules
udevadm trigger --subsystem-match=block --action=add || true

echo "==> 3/5 Build ứng dụng (nếu chưa có dist/server/index.js)..."
if [[ ! -f "${APP_DIR}/dist/server/index.js" ]]; then
  sudo -u "$SERVICE_USER" bash -lc "cd '${APP_DIR}' && '${NPM_BIN}' install && '${NPM_BIN}' run build"
fi

echo "==> 4/5 Tạo thư mục dữ liệu & cài systemd service (USB_ROOT=auto)..."
mkdir -p /var/lib/lg-slideshow
chown -R "${SERVICE_USER}:${SERVICE_USER}" /var/lib/lg-slideshow

sed \
  -e "s|^WorkingDirectory=.*|WorkingDirectory=${APP_DIR}|" \
  -e "s|^ExecStart=.*|ExecStart=${NODE_BIN} ${APP_DIR}/dist/server/index.js|" \
  -e "s|^User=.*|User=${SERVICE_USER}|" \
  "${APP_DIR}/deploy/lg-slideshow.service" > /etc/systemd/system/lg-slideshow.service

echo "==> 5/5 Khởi động dịch vụ LG Slideshow..."
systemctl daemon-reload
systemctl enable --now lg-slideshow.service
sleep 2

echo ""
echo "Hoàn tất! Log khởi chạy mới nhất:"
journalctl -u lg-slideshow.service -n 15 --no-pager
echo ""
echo "Từ giờ bạn chỉ cần cắm USB chứa ảnh vào Raspberry Pi 2 — server sẽ tự phát hiện và chiếu!"
