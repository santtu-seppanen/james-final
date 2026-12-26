#!/bin/sh
# Installs system and browser updates. Run once a week, as root, by
# james-update.timer (scripts/setup-pi.sh); if James was off then, soon after
# the next start. Never reboots: a new kernel waits for the next power-on.
set -e
export DEBIAN_FRONTEND=noninteractive

browser() { dpkg-query -W -f '${Version}' cog libwpewebkit-2.0-1; }
BEFORE=$(browser)

dpkg --configure -a # if the power went during the last update
apt-get update -q
apt-get -yq -o Dpkg::Options::=--force-confold upgrade
apt-get -yq autoremove
apt-get clean

# A browser whose files were replaced under it breaks sooner or later. Start
# the new one, but not in the middle of somebody's drink.
if [ "$(browser)" != "$BEFORE" ]; then
  sh "$(dirname "$0")/fast-image.sh"
  umount -l /run/jamesfast 2> /dev/null || true
  systemctl start run-jamesfast.mount || true
  while curl -sf http://localhost:8000/api/version | grep -q '"pouring":true'; do sleep 10; done
  systemctl restart kiosk
fi
