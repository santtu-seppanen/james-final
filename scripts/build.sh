#!/bin/sh
# Installs the locked dependencies and builds the kiosk page. Types are
# checked before pushing (npm run build in ui/), not on the Pi.
set -e
cd "$(dirname "$0")/.."
SHA=$(git rev-parse HEAD)
(cd server && npm ci --omit=dev --no-audit --no-fund)
(cd ui && npm ci --no-audit --no-fund && APP_VERSION="$SHA" npx vite build)
# Only now, with the new page on disk, may kiosks learn about it: the page
# compares /api/version to the SHA in its own build and reloads itself.
echo "$SHA" > server/VERSION
