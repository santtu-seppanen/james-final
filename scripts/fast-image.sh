#!/bin/sh
# Keeps a compressed copy of the big files the kiosk starts from: Node, the
# browser and the graphics libraries. The SD card gives 22 MB/s, but the processor
# unpacks much faster than that, so they load in less than half the time.
#
# run-jamesfast.mount puts the copy in /run/jamesfast, and james.service and
# kiosk.service use it instead of the originals. Only they see it, so updating
# the system works as usual; without a copy they simply use the originals.
#
# Makes a new copy if the originals have changed. Used from the next start on.
# Run as root by james-fast-image.service and update-os.sh.
set -e
IMAGE=/var/lib/james/fast.sqfs
LIB=/usr/lib/arm-linux-gnueabihf
LIBS=$(ls $LIB/libLLVM.so.* $LIB/libgallium-*.so $LIB/libWPEWebKit-2.0.so.1 $LIB/libicudata.so.* 2> /dev/null | grep -v 'icudata.*\..*\..*\.' || true)

stamp=$(stat -L -c '%n %s %Y' /usr/local/bin/node $LIBS)
[ -f $IMAGE ] && [ "$stamp" = "$(cat $IMAGE.stamp 2> /dev/null)" ] && exit 0

echo "Making a new $IMAGE..."
mkdir -p /var/lib/james
rm -f $IMAGE.new $IMAGE.stamp
# In the order they are needed, so that they are read in one go.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/root" "$work/root/lib"
ln -s /usr/local/bin/node "$work/root/node"
for lib in $LIBS; do ln -s "$(readlink -f "$lib")" "$work/root/lib/${lib##*/}"; done
tar chf - -C "$work/root" node lib |
  nice -n 19 mksquashfs - $IMAGE.new -tar -noappend -comp zstd -Xcompression-level 12 -b 128K \
    -no-xattrs -processors 2 -mem 128M -quiet -no-progress
sync
mv $IMAGE.new $IMAGE
echo "$stamp" > $IMAGE.stamp
ls -l $IMAGE
