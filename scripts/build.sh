#!/bin/sh
# Installs the locked dependencies and builds the kiosk page. Types are
# checked before pushing (npm run build in ui/), not on the Pi. Skips what
# hasn't changed, and gives way to the kiosk: guests may be using it.
set -e
cd "$(dirname "$0")/.."
renice -n 19 $$ > /dev/null
ionice -c 3 -p $$
SHA=$(git rev-parse HEAD)
OLD=$(cat server/VERSION 2> /dev/null || true)
changed() { ! git diff --quiet "$OLD" "$SHA" -- "$@" 2> /dev/null; }

# npm writes node_modules/.package-lock.json last: without it the install is not complete.
install() {
  [ -f "$1/node_modules/.package-lock.json" ] && ! changed "$1/package-lock.json" && return
  (cd "$1" && shift && npm ci --no-audit --no-fund "$@")
}
install server --omit=dev
install ui
# The build carries the SHA, so a new one is needed for any change to the page.
(cd ui && APP_VERSION="$SHA" npx vite build --logLevel warn)
# Only now, with the new page on disk, may kiosks learn about it: the page
# compares /api/version to the SHA in its own build and reloads itself.
echo "$SHA" > server/VERSION
