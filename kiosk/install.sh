#!/bin/bash
# Turns an Orange Pi 3 LTS (Armbian) or Raspberry Pi (Raspberry Pi OS) into the wall screen.
# Usage: sudo ./install.sh http://SERVER-IP:8080 [--start-path /board-test] [--rotate 90|180|270]
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=detect-board.sh
. "$here/detect-board.sh"

usage() {
  echo "Usage: sudo $0 http://SERVER-IP:8080 [--start-path /?wall=1] [--rotate 90|180|270]" >&2
  exit 1
}

[ $# -ge 1 ] || usage
url=${1%/}
shift
[[ $url =~ ^https?://[A-Za-z0-9.:-]+$ ]] || usage
start_path='/?wall=1'
rotate=normal
while [ $# -gt 0 ]; do
  case "$1" in
    --start-path) start_path=${2:?} ;;
    --rotate) rotate=${2:?} ;;
    *) usage ;;
  esac
  shift 2
done
[[ $start_path =~ ^/[A-Za-z0-9?=\&_/-]*$ ]] || usage
[[ $rotate =~ ^(normal|90|180|270)$ ]] || usage
[ "$(id -u)" = 0 ] || { echo "Run with sudo." >&2; exit 1; }

model=$(tr -d '\0' </proc/device-tree/model)
board=$(detect_board "$model") || { echo "Unknown board: $model" >&2; exit 1; }
# shellcheck disable=SC1090
. "$here/boards/$board.sh"
echo "Installing on $BOARD_NAME"

apt-get update
# shellcheck disable=SC2086
apt-get install -y cage wlr-randr curl usbutils procps python3 fonts-dejavu-core $BOARD_PACKAGES

id kiosk >/dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin kiosk
for group in video input render; do
  getent group "$group" >/dev/null && usermod -aG "$group" kiosk
done

# Some kernels ship without the touch driver. A failure here must not block the kiosk.
sh "$here/touch-driver.sh" || echo "Warning: the touch driver did not install. Touch acts as a mouse until it does."

install -m 755 "$here/session.sh" /usr/local/bin/family-hub-session
install -m 755 "$here/monitor.sh" /usr/local/bin/family-hub-monitor
install -m 644 "$here/family-hub-kiosk.service" /etc/systemd/system/family-hub-kiosk.service
cat >/etc/family-hub-kiosk.conf <<CONF
HUB_URL=$url
START_PATH=$start_path
ROTATE=$rotate
CHROMIUM=$BOARD_CHROMIUM
CHROMIUM_FLAGS=$BOARD_CHROMIUM_FLAGS
OUTPUT_MODE=$BOARD_OUTPUT_MODE
CONF

systemctl daemon-reload
systemctl set-default multi-user.target
systemctl enable family-hub-kiosk.service
systemctl restart family-hub-kiosk.service

curl -fsS --max-time 10 "$url/api/health" >/dev/null ||
  echo "Warning: $url did not answer. Check the address and that the server runs."
echo "Done. Kernel packages are not held yet. After the board test passes, run: sudo sh $here/hold-kernel.sh"
