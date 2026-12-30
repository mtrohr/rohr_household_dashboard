# shellcheck shell=sh
# Prints the board file name for a device-tree model string.
detect_board() {
  case "$1" in
    *"Orange Pi 3 LTS"* | *"OrangePi 3 LTS"*) echo orangepi3lts ;;
    *"Raspberry Pi"*) echo raspberrypi ;;
    *) return 1 ;;
  esac
}
