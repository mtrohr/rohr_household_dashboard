#!/bin/sh
# Board test recorder.
#   monitor.sh record FILE   one line a minute until stopped
#   monitor.sh report FILE   summary of a recording
set -eu

sample() {
  mem=$(awk '/MemAvailable/ { print int($2 / 1024) }' /proc/meminfo)
  temp=$(cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | sort -n | tail -1)
  pid=$(pgrep -o chromium || echo 0)
  rss=$(ps -C chromium -o rss= | awk '{ total += $1 } END { print int(total / 1024) }')
  echo "$(date +%s),$mem,$((${temp:-0} / 1000)),$pid,$rss"
}

case "${1:-}" in
  record)
    while true; do
      sample >>"$2"
      sleep 60
    done
    ;;
  report)
    awk -F, '
      NR == 1 { start = $1; min = $2; first = $5; pid = $4 }
      { end = $1; last = $5 }
      $2 < min { min = $2 }
      $3 > hot { hot = $3 }
      $4 != pid { restarts++; pid = $4 }
      END {
        printf "Hours recorded: %.1f\n", (end - start) / 3600
        printf "Lowest free memory: %d MB (pass mark 300)\n", min
        printf "Highest temperature: %d C\n", hot
        printf "Chromium restarts: %d\n", restarts
        printf "Chromium memory, first and last: %d MB, %d MB\n", first, last
      }' "$2"
    ;;
  *)
    echo "Usage: $0 record|report FILE" >&2
    exit 1
    ;;
esac
