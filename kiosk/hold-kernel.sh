#!/bin/sh
# Stops apt from upgrading the kernel, device tree and boot loader that passed the board test.
# Undo with: sudo apt-mark unhold <package>
set -eu
packages=$(dpkg-query -W -f='${db:Status-Abbrev} ${Package}\n' 'linux-image*' 'linux-dtb*' 'linux-u-boot*' 'linux-headers*' 'raspberrypi-kernel*' 2>/dev/null | awk '$1 == "ii" { print $2 }')
[ -n "$packages" ] || { echo "No kernel packages found." >&2; exit 1; }
# shellcheck disable=SC2086
apt-mark hold $packages
