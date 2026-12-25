#!/bin/sh
# The kiosk browser, full screen in Cage (a Wayland compositor that shows one
# program and nothing else). Run by kiosk.service, which restarts it if it
# ever exits. Cage starts at the same time as the drink server, and the
# browser once the server answers, so nobody sees an error page.
#
# The panel is used as it is, landscape: the page turns itself upright
# (PORTRAIT_ROTATION in ui/src/config.ts).
cage -- sh -c 'until curl -sf "$0/api/version" > /dev/null; do sleep 0.2; done; exec "$@" "$0"' \
  http://localhost:8000 chromium --ozone-platform=wayland --kiosk --incognito --noerrdialogs \
  --no-first-run --disable-infobars --disable-translate --disable-extensions \
  --disable-component-update --disable-background-networking --disable-sync \
  --disable-features=Translate,MediaRouter --password-store=basic \
  --renderer-process-limit=1 --overscroll-history-navigation=0 --disable-pinch \
  --disk-cache-dir=/tmp/chromium-cache &
cage=$!

# The page keeps a connection open to the server (/api/events).
connected() { ss -Htn state established '( sport = :8000 )' | grep -q .; }

# The first load after power-on takes over 20 seconds: the card is slow.
waited=0
until connected; do
  kill -0 $cage 2> /dev/null || exit 1
  waited=$((waited + 1))
  [ $waited -lt 60 ] || { echo "The page never connected, restarting the browser"; exit 1; }
  sleep 1
done
echo "The page is up $(cut -d. -f1 /proc/uptime) s after power-on"

# Chromium sometimes loses the page and would show a grey screen for good:
# without a connection for 20 seconds, start over.
misses=0
while kill -0 $cage 2> /dev/null; do
  sleep 5
  if connected || ! systemctl is-active -q james; then
    misses=0
  else
    misses=$((misses + 1))
    [ $misses -lt 4 ] || { echo "The page is not connected, restarting the browser"; exit 1; }
  fi
done
