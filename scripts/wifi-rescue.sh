#!/bin/sh
# Brings the Wi-Fi back when its chip did not start. Now and then loading its
# firmware fails at power-on ("Downloaded RAM image is corrupted"), and then
# there is no wlan0 until the next one. Run by james-wifi.service, as root.
HOST=/sys/bus/platform/drivers/mmc-bcm2835
[ -d $HOST ] || exit 0
DEVICE=$(basename "$(ls -d $HOST/*.mmc* 2> /dev/null | head -1)")

sleep 15 # the normal start takes about ten seconds
failures=0
while :; do
  if [ -e /sys/class/net/wlan0 ]; then
    failures=0
    sleep 10
    continue
  fi
  echo "No Wi-Fi adapter, restarting its chip"
  for module in brcmfmac_cyw brcmfmac_wcc brcmfmac_bca brcmfmac; do rmmod $module 2> /dev/null; done
  echo "$DEVICE" > $HOST/unbind 2> /dev/null
  sleep 2
  echo "$DEVICE" > $HOST/bind
  sleep 1
  modprobe brcmfmac
  sleep 12
  [ -e /sys/class/net/wlan0 ] && echo "The Wi-Fi adapter is back" && continue
  failures=$((failures + 1))
  [ $failures -lt 5 ] || sleep 300
done
