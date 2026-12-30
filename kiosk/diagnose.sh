#!/bin/sh
# Collects board, display and touch details into one file. Changes nothing.
# Usage: sudo sh diagnose.sh > hub-diagnose.txt
section() { printf '\n== %s ==\n' "$1"; }

section "Board"
tr -d '\0' </proc/device-tree/model 2>/dev/null
echo
section "OS and kernel"
cat /etc/os-release /etc/armbian-release 2>/dev/null
uname -a
section "USB devices (the touch panel should be listed)"
lsusb 2>/dev/null || echo "lsusb not installed: apt install usbutils"
section "Input devices"
grep -E '^(N|H):' /proc/bus/input/devices
section "Kernel messages for USB and touch"
dmesg | grep -i -E 'usb|hid|touch' | tail -60
section "Video outputs"
for f in /sys/class/drm/*/status; do echo "$f: $(cat "$f")"; done
cat /sys/class/drm/*/modes 2>/dev/null | head -5
section "GPU driver"
ls -l /dev/dri 2>/dev/null
lsmod | grep -E 'panfrost|lima|vc4|v3d|sun4i'
section "Memory"
free -m
