#!/usr/bin/env bash
set -euo pipefail

ACTION="${1:-}"
DEV="${2:-}"
MOUNT_BASE="/media/lg-slideshow"

if [[ ! "$DEV" =~ ^sd[a-z][0-9]+$ ]]; then
  exit 0
fi

DEVICE="/dev/${DEV}"
MOUNT_POINT="${MOUNT_BASE}/${DEV}"

case "$ACTION" in
  mount)
    # Already mounted (e.g., Raspberry Pi OS Desktop auto-mounted under /media/<user>/...)
    if findmnt -rn -S "$DEVICE" >/dev/null 2>&1; then
      exit 0
    fi

    FSTYPE="$(blkid -o value -s TYPE "$DEVICE" 2>/dev/null || true)"
    if [[ -z "$FSTYPE" || "$FSTYPE" == "swap" ]]; then
      exit 0
    fi

    mkdir -p "$MOUNT_POINT"
    case "$FSTYPE" in
      vfat|exfat)
        mount -t "$FSTYPE" -o ro,nosuid,nodev,noexec,utf8 "$DEVICE" "$MOUNT_POINT" \
          || mount -t "$FSTYPE" -o ro,nosuid,nodev,noexec "$DEVICE" "$MOUNT_POINT"
        ;;
      ntfs)
        mount -t ntfs-3g -o ro,nosuid,nodev,noexec,utf8 "$DEVICE" "$MOUNT_POINT" \
          || mount -o ro,nosuid,nodev,noexec "$DEVICE" "$MOUNT_POINT"
        ;;
      *)
        mount -o ro,nosuid,nodev,noexec "$DEVICE" "$MOUNT_POINT"
        ;;
    esac
    ;;

  unmount)
    if mountpoint -q "$MOUNT_POINT" 2>/dev/null; then
      umount -l "$MOUNT_POINT" || true
    fi
    rmdir "$MOUNT_POINT" 2>/dev/null || true
    ;;

  *)
    echo "Usage: $0 {mount|unmount} <sda1>" >&2
    exit 1
    ;;
esac
