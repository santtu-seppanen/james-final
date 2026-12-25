#!/bin/sh
# The kiosk browser, full screen in Cage (a Wayland compositor that shows one
# program and nothing else). Run by kiosk.service, which restarts it if it
# ever exits. Waits for the drink server so nobody sees an error page.
#
# The panel is used as it is, landscape: the page turns itself upright
# (PORTRAIT_ROTATION in ui/src/config.ts).
until curl -sf http://localhost:8000/api/version > /dev/null; do sleep 0.5; done

exec cage -- chromium --ozone-platform=wayland --kiosk --incognito --noerrdialogs \
  --no-first-run --disable-infobars --disable-translate --disable-extensions \
  --disable-component-update --disable-background-networking --disable-sync \
  --disable-features=Translate,MediaRouter --password-store=basic \
  --renderer-process-limit=1 --overscroll-history-navigation=0 --disable-pinch \
  --disk-cache-dir=/tmp/chromium-cache http://localhost:8000
