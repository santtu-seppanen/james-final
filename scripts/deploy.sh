#!/bin/sh
# Runs from cron every five minutes: takes the latest version that has passed
# its tests, built and ready to run, from the `live` branch
# (.github/workflows/james.yml) and restarts James - never during a pour.
#
# JAMES_DATA_DIR (server/.env) must point outside this checkout, so that
# `git reset --hard` never touches bottle levels, recipes or statistics.
set -e
cd "$(dirname "$0")/.."

# In braces, so the shell has read it all before the update replaces this file.
{
  exec 9> /tmp/james-deploy.lock
  flock -n 9 || exit 0

  git fetch -q --depth 1 origin live
  if [ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ]; then
    while curl -sf -m 5 http://localhost:8000/api/version | grep -q '"pouring":true'; do sleep 5; done
    echo "$(date '+%F %T') $(git log -1 --format=%s FETCH_HEAD)"
    git reset -q --hard FETCH_HEAD
    # The services too, if they have changed.
    if ! (cd scripts/systemd && for unit in *; do cmp -s "$unit" "/etc/systemd/system/$unit" || exit 1; done); then
      sudo cp scripts/systemd/* /etc/systemd/system/
      sudo systemctl daemon-reload
    fi
    sudo systemctl restart james james-sync
  fi
  exit
}
