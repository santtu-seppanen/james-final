// The bottle servos, driven by the kernel's pwm-gpio driver. Every pin in
// servos_config.json (BCM numbers) has its own `dtoverlay=pwm-gpio,gpio=N` in
// /boot/firmware/config.txt, put there by scripts/setup-pi.sh.
const fs = require('fs');

const ROOT = '/sys/class/pwm';
const PERIOD_NS = 20000000; // 50 Hz, what servos expect
const IDLE_MS = 2000; // then the pulses stop, so a servo at rest doesn't buzz

function createServos(options) {
  const files = (options && options.fs) || fs;
  const wait = (options && options.setTimeout) || setTimeout;
  const channels = {}; // BCM pin -> pwm directory
  const idle = {}; // BCM pin -> timer

  // Each overlay instance is a pwmchip of its own; the device tree says which
  // pin it drives: <controller, pin, flags>, 4 bytes each.
  const chips = {};
  function chipFor(pin) {
    if (chips[pin]) return chips[pin];
    const chip = files
      .readdirSync(ROOT)
      .filter((name) => name.startsWith('pwmchip'))
      .find((name) => {
        try {
          return files.readFileSync(ROOT + '/' + name + '/device/of_node/gpios').readUInt32BE(4) === pin;
        } catch (e) {
          return false; // some other PWM
        }
      });
    if (!chip) throw new Error('no PWM on GPIO ' + pin + ': run scripts/setup-pi.sh and reboot');
    chips[pin] = ROOT + '/' + chip;
    return chips[pin];
  }

  function channel(pin) {
    if (channels[pin]) return channels[pin];
    const chip = chipFor(pin);
    if (!files.existsSync(chip + '/pwm0')) files.writeFileSync(chip + '/export', '0');
    files.writeFileSync(chip + '/pwm0/period', String(PERIOD_NS));
    channels[pin] = chip + '/pwm0';
    return channels[pin];
  }

  // Turns the servo to a pulse length in microseconds. A pin just taken into
  // use gets its permissions a moment later, hence the retries.
  function move(pin, pulseUs, triesLeft) {
    const tries = triesLeft === undefined ? 5 : triesLeft;
    try {
      const dir = channel(pin);
      files.writeFileSync(dir + '/duty_cycle', String(pulseUs * 1000));
      files.writeFileSync(dir + '/enable', '1');
    } catch (e) {
      if (tries > 0 && e.code) wait(() => move(pin, pulseUs, tries - 1), 100);
      else console.log('Servo on GPIO ' + pin + ': ' + e.message);
      return;
    }
    clearTimeout(idle[pin]);
    idle[pin] = wait(() => release(pin), IDLE_MS);
  }

  function release(pin) {
    clearTimeout(idle[pin]);
    if (!channels[pin]) return;
    try {
      files.writeFileSync(channels[pin] + '/enable', '0');
    } catch (e) {
      console.log('Servo on GPIO ' + pin + ': ' + e.message);
    }
  }

  // What keeps these pins from working, or null.
  // (Found once, a chip stays: there is no need to look for it every time.)
  function problem(pins) {
    try {
      pins.forEach(chipFor);
      return null;
    } catch (e) {
      return e.message;
    }
  }

  return {move, release, problem, releaseAll: () => Object.keys(channels).forEach(release)};
}

module.exports = {createServos};
