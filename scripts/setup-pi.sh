#!/bin/sh
# One-time (idempotent) setup of the Pi as a single-purpose kiosk: the
# drink server and the kiosk browser run as supervised systemd services,
# and everything else that isn't needed is switched off so it boots fast.
# Run on the Pi from the repo: sh scripts/setup-pi.sh
# Originals are kept next to the edited files as *.bak-james.
set -e
cd "$(dirname "$0")/.."
REPO_DIR="$(pwd)"

backup() { [ -f "$1" ] && [ ! -f "$1.bak-james" ] && sudo cp "$1" "$1.bak-james"; return 0; }

echo "Installing services..."
sudo cp scripts/systemd/james.service scripts/systemd/kiosk.service /etc/systemd/system/
sudo systemctl daemon-reload

# ServoBlaster must only drive the servo pins. Its default pin list includes
# P1-11/13/15 (stepper) and P1-16/18 (limit switches), so give it exactly the
# pins in servos_config.json.
SERVO_INIT=/etc/init.d/servoblaster
P1PINS=$(grep -o 'P1-[0-9]*' server/servos_config.json | cut -d- -f2 | paste -sd, -)
if [ -f "$SERVO_INIT" ] && grep -q '^OPTS="' "$SERVO_INIT"; then
  echo "Setting ServoBlaster pins: $P1PINS"
  # Backed up outside init.d so it isn't picked up as a second service.
  [ -f /etc/servoblaster-init.bak-james ] || sudo cp "$SERVO_INIT" /etc/servoblaster-init.bak-james
  sudo sed -i -e '/^OPTS="/s/ *--p1pins=[^ "]*//' -e "/^OPTS=\"/s/\"\$/ --p1pins=$P1PINS\"/" "$SERVO_INIT"
  sudo systemctl daemon-reload
  sudo systemctl stop servoblaster || true
  sleep 1
  sudo systemctl start servoblaster
else
  echo "ERROR: could not set the servo pins in $SERVO_INIT." >&2
  echo "Start servod with --p1pins=$P1PINS before connecting the stepper or limit switches." >&2
  exit 1
fi

# Services nothing here uses: web server (the drink server now serves the UI
# itself), Bluetooth, printing, VNC, USB automount, package-update timers...
for unit in apache2 nghttpx nginx bluetooth hciuart cups.path cups.socket cups cups-browsed \
            triggerhappy.socket triggerhappy vncserver-x11-serviced udisks2 rsync \
            apt-daily.timer apt-daily-upgrade.timer man-db.timer rpi-eeprom-update gldriver-test; do
  sudo systemctl disable --now "$unit" > /dev/null 2>&1 || true
done

# The desktop session only has to provide X: no panel, no desktop, no
# screensaver, and the kiosk browser is started by kiosk.service instead.
for f in /etc/xdg/lxsession/LXDE-pi/autostart /etc/xdg/lxsession/LXDE/autostart; do
  [ -f "$f" ] || continue
  backup "$f"
  sudo sed -i '/^@lxpanel/d; /^@pcmanfm/d; /^@xscreensaver/d; /^@chromium-browser/d; /exited_cleanly/d' "$f"
done

# Skip the boot splash and delay.
backup /boot/config.txt
grep -q '^disable_splash=' /boot/config.txt || echo 'disable_splash=1' | sudo tee -a /boot/config.txt > /dev/null
grep -q '^boot_delay=' /boot/config.txt || echo 'boot_delay=0' | sudo tee -a /boot/config.txt > /dev/null

# Hold the stepper driver's EN (GPIO 22, active low) high from power-on, so the
# motor stays off until server/actuator.py wants it.
grep -q '^gpio=22=op,dh' /boot/config.txt || printf '[all]\ngpio=22=op,dh\n' | sudo tee -a /boot/config.txt > /dev/null
# Shutdown button between pins 18 (GPIO 24) and 20 (GND). Handled by the kernel
# and systemd, so it works even if the kiosk or the drink server is stuck.
SHUTDOWN_OVERLAY='dtoverlay=gpio-shutdown,gpio_pin=24,active_low=1,gpio_pull=up,debounce=200'
if ! grep -qxF "$SHUTDOWN_OVERLAY" /boot/config.txt; then
  sudo sed -i '/^dtoverlay=gpio-shutdown/d' /boot/config.txt
  printf '[all]\n%s\n' "$SHUTDOWN_OVERLAY" | sudo tee -a /boot/config.txt > /dev/null
fi
python3 -c 'import RPi.GPIO' 2> /dev/null || sudo apt-get install -y python3-rpi.gpio ||
  echo "WARNING: python3-rpi.gpio is missing, the glass carriage will not work" >&2

echo "Starting the drink server and the kiosk..."
pkill -f "node $REPO_DIR/server/index.js" || true
pkill -f chromium-browser || true
sudo systemctl enable james.service kiosk.service
sudo systemctl restart james.service
sudo systemctl restart kiosk.service
echo "Done. Reboot once to check a cold start: sudo reboot"
