#!/bin/sh
# Runs the app as PUID:PGID so files on the data volume belong to your user.
set -e
if [ "$(id -u)" = "0" ]; then
  PUID="${PUID:-1000}"
  PGID="${PGID:-1000}"
  mkdir -p "$DATA_DIR"
  chown -R "$PUID:$PGID" "$DATA_DIR"
  exec setpriv --reuid "$PUID" --regid "$PGID" --clear-groups -- "$@"
fi
exec "$@"
