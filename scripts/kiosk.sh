#!/bin/sh
# The kiosk browser, full screen in Cage (a Wayland compositor that shows one
# program and nothing else). Run by kiosk.service, which restarts it if it
# ever exits. Waits for the drink server so nobody sees an error page.
#
# The panel is used as it is, landscape: the page turns itself upright
# (PORTRAIT_ROTATION in ui/src/config.ts).
until curl -sf http://localhost:8000/api/version > /dev/null; do sleep 0.2; done

cage -- chromium --ozone-platform=wayland --kiosk --incognito --noerrdialogs \
  --no-first-run --disable-infobars --disable-translate --disable-extensions \
  --disable-component-update --disable-background-networking --disable-sync \
  --disable-features=Translate,MediaRouter --password-store=basic \
  --renderer-process-limit=1 --overscroll-history-navigation=0 --disable-pinch \
  --disk-cache-dir=/tmp/chromium-cache http://localhost:8000 &
cage=$!

# The page keeps a connection open to the server (/api/events). Right after
# power-on Chromium sometimes fails to load it and would show a grey screen
# for good: without a connection for 20 seconds, start over.
misses=0
while kill -0 $cage 2> /dev/null; do
  sleep 5
  if ss -Htn state established '( sport = :8000 )' | grep -q . || ! systemctl is-active -q james; then
    misses=0
  else
    misses=$((misses + 1))
    [ $misses -lt 4 ] || { echo "The page is not connected, restarting the browser"; exit 1; }
  fi
done
