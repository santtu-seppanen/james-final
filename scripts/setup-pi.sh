#!/bin/sh
# Turns a Raspberry Pi OS Lite (Trixie, 32-bit) into James: installs what is
# missing, sets the pins and starts everything as systemd services. Safe to
# run again. On a new Pi, as the user pi:
#
#   sudo apt install -y git
#   git clone --depth 1 -b live https://github.com/santtu-seppanen/james-final.git
#   cp james-final/server/.env.example james-final/server/.env   # and fill it in
#   sh james-final/scripts/setup-pi.sh && sudo reboot
set -e
cd "$(dirname "$0")/.."
REPO_DIR="$(pwd)"
CONFIG=/boot/firmware/config.txt
CMDLINE=/boot/firmware/cmdline.txt

echo "Installing packages..."
sudo apt-get update -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends \
  cog cage curl git xz-utils fonts-roboto-unhinted logrotate squashfs-tools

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
  echo '# Bluetooth is not used.'
  echo 'dtoverlay=disable-bt'
  echo '# The servos: every pin in server/servos_config.json.'
  for pin in $(grep -o ': *[0-9][0-9]*' server/servos_config.json | tr -dc '0-9\n'); do
    echo "gpio=$pin=op,dl"
    echo "dtoverlay=pwm-gpio,gpio=$pin"
  done
  echo '# <<< James'
} | sudo tee -a $CONFIG > /dev/null
# The kernel has the SD card and ext4 drivers built in, so it needs no
# initramfs (14 MB to load and unpack). There is no camera to look for.
sudo sed -i 's/^auto_initramfs=1/auto_initramfs=0/; s/^camera_auto_detect=1/camera_auto_detect=0/' $CONFIG
# A steady CPU clock: the servo pulses are timed by software, and a changing
# clock makes them jitter, which the servos buzz at.
# (Replaces the system's rule of the same name, which picks "ondemand".)
echo 'KERNEL=="cpu*", SUBSYSTEM=="cpu", ATTR{cpufreq/scaling_governor}="performance"' |
  sudo tee /etc/udev/rules.d/60-ondemand-governor.rules > /dev/null
# Camera and video codec drivers, which nothing here uses.
printf 'blacklist %s\n' bcm2835_codec bcm2835_v4l2 bcm2835_isp | sudo tee /etc/modprobe.d/james.conf > /dev/null
# The boot partition is checked and mounted when something opens it, not at boot.
sudo sed -i '\#[[:space:]]/boot/firmware[[:space:]]#s/[[:space:]]defaults[[:space:]]/ defaults,noauto,x-systemd.automount,x-systemd.idle-timeout=60 /' /etc/fstab
# Swap in compressed memory only: no swap file to prepare, no wear on the card.
sudo mkdir -p /etc/rpi/swap.conf.d
printf '[Main]\nMechanism=zram\n' | sudo tee /etc/rpi/swap.conf.d/james.conf > /dev/null
# No kernel messages or cursor on the guests' screen.
for word in quiet loglevel=3 vt.global_cursor_default=0 logo.nologo; do
  grep -qw -- "$word" $CMDLINE || sudo sed -i "1s/\$/ $word/" $CMDLINE
done

echo "Installing services..."
# Logs survive a power cut, but stay small.
sudo mkdir -p /var/log/journal /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=persistent\nSystemMaxUse=40M\n' | sudo tee /etc/systemd/journald.conf.d/james.conf > /dev/null
sudo cp scripts/systemd/* /etc/systemd/system/
# Every login session, the kiosk's too, waits for this service, and it waits
# for the Wi-Fi. That is for accounts that live on a server: not needed here.
sed '/^After=/s/ network\.target//' /usr/lib/systemd/system/systemd-user-sessions.service |
  sudo tee /etc/systemd/system/systemd-user-sessions.service > /dev/null
sudo systemctl daemon-reload

# Services nothing here uses. cloud-init has done its job on the first boot.
sudo touch /etc/cloud/cloud-init.disabled
for unit in bluetooth hciuart ModemManager NetworkManager-wait-online rpi-eeprom-update udisks2 \
            serial-getty@ttyS0 serial-getty@ttyAMA0 getty@tty1 apt-daily.timer apt-daily-upgrade.timer man-db.timer \
            cloud-init-local cloud-init-main cloud-init-network cloud-config cloud-final \
            cloud-init-hotplugd.socket e2scrub_reap e2scrub_all.timer dpkg-db-backup.timer \
            keyboard-setup console-setup sshswitch; do
  sudo systemctl disable --now "$unit" > /dev/null 2>&1 || true
done
# Started by others, so disabling is not enough.
sudo systemctl mask systemd-binfmt.service proc-sys-fs-binfmt_misc.automount > /dev/null 2>&1 || true
sudo systemctl --global mask mpris-proxy.service > /dev/null 2>&1 || true

# The unused HDMI port (its remote control input) counts as a mouse, which
# puts a pointer in the middle of the kiosk's screen.
echo 'SUBSYSTEM=="input", ATTRS{name}=="vc4-hdmi", ENV{LIBINPUT_IGNORE_DEVICE}="1"' |
  sudo tee /etc/udev/rules.d/99-james-no-pointer.rules > /dev/null
sudo udevadm control --reload
sudo udevadm trigger --subsystem-match=input

# Power saving makes the Wi-Fi slow to answer.
printf '[connection]\nwifi.powersave=2\n' | sudo tee /etc/NetworkManager/conf.d/james.conf > /dev/null

{
  echo 'PATH=/usr/local/bin:/usr/bin:/bin'
  # Anything else in there stays. (grep fails when there is nothing.)
  crontab -l 2> /dev/null | grep -v -e "$REPO_DIR/" -e '^PATH=' || true
  echo "*/5 * * * * sh $REPO_DIR/scripts/deploy.sh >> $REPO_DIR/deploy.log 2>&1"
} | crontab -

sudo tee /etc/logrotate.d/james > /dev/null << EOF
$REPO_DIR/*.log {
  size 1M
  rotate 2
  missingok
  su pi pi
}
EOF

sudo systemctl enable james.service james-sync.service kiosk.service james-fast-image.service james-wifi.service run-jamesfast.mount
sudo systemctl enable --now james-update.timer
sudo systemctl set-default graphical.target > /dev/null 2>&1
echo "Done. Now: sudo reboot"
