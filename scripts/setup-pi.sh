#!/bin/sh
# Turns a Raspberry Pi OS Lite (Trixie, 32-bit) into James: installs what is
# missing, sets the pins and starts the drink server and the kiosk as systemd
# services. Safe to run again. Run on the Pi from the repo, then reboot:
#   sh scripts/setup-pi.sh && sudo reboot
#
# Needs server/.env (see server/.env.example) for the cloud and the AI drinks.
set -e
cd "$(dirname "$0")/.."
REPO_DIR="$(pwd)"
CONFIG=/boot/firmware/config.txt
CMDLINE=/boot/firmware/cmdline.txt

echo "Installing packages..."
sudo apt-get update -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends \
  chromium cage curl git xz-utils python3-rpi-lgpio fonts-roboto-unhinted

# Node 22 is the last one nodejs.org builds for 32-bit ARM.
if ! node -v 2> /dev/null | grep -q '^v22'; then
  echo "Installing Node 22..."
  dir=$(mktemp -d)
  url=https://nodejs.org/dist/latest-v22.x
  sum=$(curl -fsS $url/SHASUMS256.txt | grep 'linux-armv7l.tar.xz$')
  curl -fsS -o "$dir/${sum##* }" "$url/${sum##* }"
  (cd "$dir" && echo "$sum" | sha256sum -c)
  sudo tar xJf "$dir/${sum##* }" -C /usr/local --strip-components=1 --no-same-owner \
    --exclude='*/CHANGELOG.md' --exclude='*/README.md' --exclude='*/LICENSE'
  rm -r "$dir"
fi

echo "Setting the pins..."
# Everything James needs is between these two marks and rewritten every time.
sudo sed -i '/^# >>> James/,/^# <<< James/d; /^# Keeps the stepper driver/d; /^gpio=22=op,dh/d' $CONFIG
{
  echo '# >>> James (written by scripts/setup-pi.sh)'
  echo '[all]'
  echo 'disable_splash=1'
  echo 'boot_delay=0'
  echo "# The stepper driver's EN is active low: high keeps the motor off."
  echo 'gpio=22=op,dh'
  echo '# Shutdown button between pins 18 (GPIO 24) and 20 (GND).'
  echo 'dtoverlay=gpio-shutdown,gpio_pin=24,active_low=1,gpio_pull=up,debounce=200'
  echo '# The servos: every pin in server/servos_config.json.'
  for pin in $(grep -o ': *[0-9][0-9]*' server/servos_config.json | tr -dc '0-9\n'); do
    echo "gpio=$pin=op,dl"
    echo "dtoverlay=pwm-gpio,gpio=$pin"
  done
  echo '# <<< James'
} | sudo tee -a $CONFIG > /dev/null
# No kernel messages or cursor on the guests' screen.
for word in quiet loglevel=3 vt.global_cursor_default=0 logo.nologo; do
  grep -qw -- "$word" $CMDLINE || sudo sed -i "1s/\$/ $word/" $CMDLINE
done

echo "Installing services..."
sudo cp scripts/systemd/james.service scripts/systemd/kiosk.service /etc/systemd/system/
sudo systemctl daemon-reload

# Services nothing here uses. cloud-init has done its job on the first boot.
sudo touch /etc/cloud/cloud-init.disabled
for unit in bluetooth hciuart ModemManager NetworkManager-wait-online rpi-eeprom-update udisks2 \
            serial-getty@ttyS0 getty@tty1 apt-daily.timer apt-daily-upgrade.timer man-db.timer; do
  sudo systemctl disable --now "$unit" > /dev/null 2>&1 || true
done

# Power saving makes the Wi-Fi slow to answer.
printf '[connection]\nwifi.powersave=2\n' | sudo tee /etc/NetworkManager/conf.d/james.conf > /dev/null

{
  crontab -l 2> /dev/null | grep -v "$REPO_DIR/"
  echo "*/5 * * * * sh $REPO_DIR/scripts/deploy.sh >> $REPO_DIR/deploy.log 2>&1"
  echo "* * * * * node $REPO_DIR/server/cloud-sync.js >> $REPO_DIR/cloud-sync.log 2>&1"
} | sed '1{/^$/d}' > /tmp/james-cron
sed -i '1iPATH=/usr/local/bin:/usr/bin:/bin' /tmp/james-cron
awk '!/^PATH=/ || !seen++' /tmp/james-cron | crontab -
rm /tmp/james-cron

[ -f ui/build/index.html ] || sh scripts/build.sh
sudo systemctl enable james.service kiosk.service
sudo systemctl set-default graphical.target > /dev/null 2>&1
echo "Done. Now: sudo reboot"
