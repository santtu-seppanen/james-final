#!/bin/sh
# Runs on the Pi via cron every few minutes. Pulls this repo, and if
# anything changed: rebuilds the UI, reinstalls the backend's deps, and
# restarts it. Self-heals too (restarts the backend if it's not running
# even when nothing changed) - same pattern the old per-repo poll-mirror.sh
# scripts used, just unified into one script for this monorepo.
#
# Needs:
#   - system node (whatever's installed) to run server/ - checked for
#     Node 10 compatibility deliberately (see comments in server/*.js).
#   - nvm with Node 18 installed, to build ui/ (Vite needs newer Node than
#     what's installed system-wide here) - see README.md.
#   - JAMES_DATA_DIR (in server/.env) pointing OUTSIDE this checkout, so
#     `git reset --hard` here never touches live bottle/recipe/metrics data.
#
# Crontab:
#   */5 * * * * sh /home/pi/james-final/scripts/deploy.sh >> /home/pi/james-final/deploy.log 2>&1
#   @reboot sh /home/pi/james-final/scripts/deploy.sh >> /home/pi/james-final/deploy.log 2>&1

set -e
cd "$(dirname "$0")/.."
REPO_DIR="$(pwd)"

# Cron starts this every five minutes, also while a slow build is still going.
exec 9> /tmp/james-deploy.lock
flock -n 9 || exit 0

git fetch
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse @{u})

is_server_running() {
  systemctl is-active --quiet james
}

restart_server() {
  echo "Restarting backend..."
  sudo systemctl restart james
}

if [ "$LOCAL" != "$REMOTE" ]; then
  echo "Deploying $REMOTE (was $LOCAL)"
  git reset --hard HEAD
  git pull origin main

  NEW_SHA=$(git rev-parse HEAD)

  export NVM_DIR="$HOME/.nvm"
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
  nvm use 18

  # Node 18's npm only installs here; the server itself runs on system Node.
  # `npm ci` follows the lockfile exactly and never edits it.
  echo "Installing backend deps..."
  cd "$REPO_DIR/server"
  npm ci --omit=dev --no-audit --no-fund

  echo "Building UI..."
  cd "$REPO_DIR/ui"
  npm ci --no-audit --no-fund
  # Types are checked before pushing (npm run build), not on the Pi.
  APP_VERSION="$NEW_SHA" npx vite build
  cd "$REPO_DIR"

  # The drink server serves ui/build directly. Only now - once the new build
  # is on disk - tell kiosks a new version exists (server/index.js serves
  # this file at /api/version; the UI compares it to the SHA baked into its
  # build and reloads itself from the home screen).
  echo "$NEW_SHA" > "$REPO_DIR/server/VERSION"

  restart_server
else
  echo "No changes from upstream"
  if ! is_server_running; then
    restart_server
  fi
fi
