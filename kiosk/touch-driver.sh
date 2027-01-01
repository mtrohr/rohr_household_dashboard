#!/bin/sh
# Builds the Linux multitouch driver (hid-multitouch) for kernels shipped without it.
# Without it a USB touch panel acts as a mouse: dragging selects text instead of scrolling.
# Does nothing when the driver already exists. Usage: sudo sh touch-driver.sh
set -eu

KERNEL=${KERNEL:-$(uname -r)}
version=${KERNEL%%-*}
# Kernel tags drop a trailing .0, so 7.3.0 is v7.3.
SOURCE_URL=${SOURCE_URL:-https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/plain/drivers/hid}
SOURCE_QUERY=${SOURCE_QUERY-?h=v${version%.0}}

load() {
  if [ "$KERNEL" = "$(uname -r)" ]; then
    modprobe hid_multitouch
    echo "Driver loaded. Unplug the touch cable and plug it back in."
  fi
}

if modinfo -k "$KERNEL" hid_multitouch >/dev/null 2>&1; then
  echo "This kernel already has the multitouch driver."
  load
  exit 0
fi
[ "$(id -u)" = 0 ] || {
  echo "Run with sudo." >&2
  exit 1
}

apt-get update
apt-get install -y dkms build-essential curl

# The headers must match the running kernel exactly, so ask for the installed kernel's package version.
if [ ! -e "/lib/modules/$KERNEL/build/Makefile" ]; then
  flavor=${KERNEL#*-}
  image_version=$(dpkg-query -W -f='${Version}' "linux-image-$flavor")
  apt-get install -y "linux-headers-$flavor=$image_version"
fi

src=/usr/src/hid-multitouch-$version
mkdir -p "$src"
fetch() { curl -fsSL "$SOURCE_URL/$1$SOURCE_QUERY" -o "$src/$1"; }
fetch hid-multitouch.c
# Header names hold no spaces.
# shellcheck disable=SC2013
for header in $(sed -n 's/^#include "\([a-z0-9_.-]*\.h\)".*/\1/p' "$src/hid-multitouch.c"); do
  fetch "$header"
done

echo 'obj-m += hid-multitouch.o' >"$src/Makefile"
cat >"$src/dkms.conf" <<CONF
PACKAGE_NAME="hid-multitouch"
PACKAGE_VERSION="$version"
BUILT_MODULE_NAME[0]="hid-multitouch"
DEST_MODULE_LOCATION[0]="/updates/dkms"
AUTOINSTALL="yes"
CONF

dkms remove -m hid-multitouch -v "$version" --all >/dev/null 2>&1 || true
dkms add -m hid-multitouch -v "$version"
dkms build -m hid-multitouch -v "$version" -k "$KERNEL"
dkms install -m hid-multitouch -v "$version" -k "$KERNEL"
load
