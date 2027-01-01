# shellcheck shell=sh disable=SC2034
# Orange Pi 3 LTS on Armbian (Debian based image).
BOARD_NAME="Orange Pi 3 LTS"
BOARD_PACKAGES="chromium"
BOARD_CHROMIUM=/usr/bin/chromium
BOARD_CHROMIUM_FLAGS=""
# Chromium draws in software on this chip. 1080p swipes failed the board test, 720p is accepted.
BOARD_OUTPUT_MODE=1280x720
