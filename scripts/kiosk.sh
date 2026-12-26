#!/bin/sh
# The kiosk: one page, full screen. Cog is a bare window for WPE WebKit, the
# WebKit for small devices: up in half the time Chromium takes, in less than
# half the memory. Cage puts it on the screen and passes the touches on. Run by
# kiosk.service, which starts it again if it ever exits.
#
# The panel is used as it is, landscape: the page turns itself upright
# (PORTRAIT_ROTATION in ui/src/config.ts).
#
# The browser waits for the drink server, so nobody sees an error page. Its
# sandbox is off: it needs more helpers, and the only page here is our own.
export WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1
cage -- sh -c 'until curl -sf "$0/api/version" > /dev/null; do sleep 0.2; done; exec cog --platform=wl "$0"' \
  http://localhost:8000 &
cage=$!

# The server knows when the page is open: it keeps listening to /api/events.
connected() { curl -sf -m 2 http://localhost:8000/api/version | grep -q '"screens":[1-9]'; }

waited=0
until connected; do
  kill -0 $cage 2> /dev/null || exit 1
  waited=$((waited + 1))
  [ $waited -lt 60 ] || { echo "The page never connected, restarting the browser"; exit 1; }
  sleep 1
done
echo "The page is up"

# Should the browser ever lose the page, it would show an empty screen for
# good: without a connection for 20 seconds, start over.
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
