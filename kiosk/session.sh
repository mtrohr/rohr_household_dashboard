#!/bin/sh
# Runs inside the cage compositor. Sets rotation, then starts Chromium full screen.
# Settings come from /etc/family-hub-kiosk.conf through the systemd service.
outputs() { wlr-randr | awk '/^[^ ]/ { print $1 }'; }
if [ "${ROTATE:-normal}" != normal ]; then
  for output in $(outputs); do
    wlr-randr --output "$output" --transform "$ROTATE"
  done
fi
# OUTPUT_MODE=1280x720 draws fewer pixels on a slow board. Page zoom keeps the
# 1920-wide layout, so everything stays the same size on the glass.
zoom=1
if [ -n "${OUTPUT_MODE:-}" ]; then
  for output in $(outputs); do
    wlr-randr --output "$output" --mode "$OUTPUT_MODE" &&
      zoom=$(awk -v w="${OUTPUT_MODE%x*}" 'BEGIN { printf "%.6f", w / 1920 }')
  done
fi
# Chromium ignores its scale factor flag on this setup, so set the default zoom in the profile.
python3 - "$HOME/.config/family-hub/Default/Preferences" "$zoom" <<'PY'
import json, math, os, sys

path, zoom = sys.argv[1], float(sys.argv[2])
try:
    with open(path) as f:
        prefs = json.load(f)
except (OSError, ValueError):
    prefs = {}
partition = prefs.setdefault("partition", {})
if zoom == 1:
    partition.pop("default_zoom_level", None)
else:
    # Chromium stores zoom as a power of 1.2. "x" is the normal, non-incognito profile.
    partition["default_zoom_level"] = {"x": math.log(zoom) / math.log(1.2)}
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path, "w") as f:
    json.dump(prefs, f)
PY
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
  $CHROMIUM_FLAGS \
  "$HUB_URL$START_PATH"
