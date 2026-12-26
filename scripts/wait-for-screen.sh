#!/bin/sh
# Waits until the kiosk has the page open, at most $1 seconds. For what may
# start only after it (james-sync, james-fast-image).
left=$1
until curl -sf -m 2 http://localhost:8000/api/version | grep -q '"screens":[1-9]'; do
  left=$((left - 1))
  [ $left -gt 0 ] || exit 0
  sleep 1
done
