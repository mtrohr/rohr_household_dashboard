#!/bin/sh
# Runs inside the cage compositor. Sets rotation, then starts Chromium full screen.
# Settings come from /etc/family-hub-kiosk.conf through the systemd service.
outputs() { wlr-randr | awk '/^[^ ]/ { print $1 }'; }
if [ "${ROTATE:-normal}" != normal ]; then
  for output in $(outputs); do
    wlr-randr --output "$output" --transform "$ROTATE"
  done
fi
# OUTPUT_MODE=1280x720 draws fewer pixels on a slow board. The scale factor keeps the
# 1920-wide layout, so everything stays the same size on the glass.
scale=
if [ -n "${OUTPUT_MODE:-}" ]; then
  for output in $(outputs); do
    wlr-randr --output "$output" --mode "$OUTPUT_MODE" &&
      scale=--force-device-scale-factor=$(awk -v w="${OUTPUT_MODE%x*}" 'BEGIN { printf "%.4f", w / 1920 }')
  done
fi
# The flags below block pinch zoom and swipe navigation, and trust your server's address
# so the offline cache works over plain http on your home network.
# shellcheck disable=SC2086
exec "$CHROMIUM" \
  --kiosk \
  --ozone-platform=wayland \
  --no-first-run \
  --noerrdialogs \
  --disable-infobars \
  --disable-session-crashed-bubble \
  --disable-pinch \
  --overscroll-history-navigation=0 \
  --disable-features=Translate \
  --password-store=basic \
  --user-data-dir="$HOME/.config/family-hub" \
  --unsafely-treat-insecure-origin-as-secure="$HUB_URL" \
  $scale $CHROMIUM_FLAGS \
  "$HUB_URL$START_PATH"
