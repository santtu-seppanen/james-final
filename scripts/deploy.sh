#!/bin/sh
# Runs from cron every five minutes: pulls this repo and, if anything
# changed, rebuilds and restarts the drink server. Also starts the server if
# it isn't running. Set up by scripts/setup-pi.sh.
#
# JAMES_DATA_DIR (server/.env) must point outside this checkout, so that
# `git reset --hard` never touches bottle levels, recipes or metrics.
set -e
cd "$(dirname "$0")/.."

# A slow build may still be going when cron comes round again.
exec 9> /tmp/james-deploy.lock
flock -n 9 || exit 0

git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  echo "$(date '+%F %T') deploying $(git rev-parse --short origin/main) (was $(git rev-parse --short HEAD))"
  git reset -q --hard origin/main
fi
# Compared to VERSION, not to git: a build that failed is tried again.
OLD=$(cat server/VERSION 2> /dev/null || true)
if [ -n "$OLD" ] && git diff --quiet "$OLD" HEAD -- server ui cloud/shared 2> /dev/null; then
  : # nothing that runs here has changed
else
  sh scripts/build.sh
  sudo systemctl restart james
fi
if ! systemctl is-active --quiet james; then
  echo "$(date '+%F %T') james was not running, starting it"
  sudo systemctl start james
fi
