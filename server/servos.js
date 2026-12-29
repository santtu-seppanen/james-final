// The bottle servos, driven by the kernel's pwm-gpio driver. Every pin in
// servos_config.json (BCM numbers) has its own `dtoverlay=pwm-gpio,gpio=N` in
// /boot/firmware/config.txt, put there by scripts/setup-pi.sh.
const fs = require('fs');

const ROOT = '/sys/class/pwm';
const PERIOD_MS = 20; // 50 Hz, what servos expect
const QUIET_MS = 11; // into the period: every pulse is over long before
const IDLE_MS = 2000; // then the pulses stop, so a servo at rest doesn't buzz
// No servo turns more than 60 degrees from its middle, whatever it is asked. (A 180 degree servo: 2000 us from 500 to 2500.)
const MID_US = 1400;
const LIMIT_US = Math.floor((60 * 2000) / 180);

function createServos(options) {
  const files = (options && options.fs) || fs;
  const wait = (options && options.setTimeout) || ((...args) => setTimeout(...args));
  const now = () => performance.now();
  const channels = {}; // BCM pin -> pwm directory
  const idle = {}; // BCM pin -> timer that ends the pulses
  const pending = {}; // BCM pin -> timer of a change waiting for its moment
  const startedAt = {}; // BCM pin -> when its first pulse began; none while at rest
  const lastUs = {}; // BCM pin -> the pulse last asked for, kept while at rest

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
    files.writeFileSync(chip + '/pwm0/period', String(PERIOD_MS * 1e6));
    channels[pin] = chip + '/pwm0';
    return channels[pin];
  }

  // Switching the pulses off in the middle of one cuts it short, and the servo
  // would twitch: wait for the quiet part between two. (A new pulse length is
  // safe at any time: the driver takes it into use from the next period, and
  // the rhythm goes on as it was. Measured on the pin.)
  function betweenPulses(pin, change) {
    clearTimeout(pending[pin]);
    if (startedAt[pin] === undefined) return change();
    const into = (now() - startedAt[pin]) % PERIOD_MS;
    pending[pin] = wait(change, (QUIET_MS - into + PERIOD_MS) % PERIOD_MS);
  }

  // Turns the servo to a pulse length in microseconds. A pin just taken into
  // use gets its permissions a moment later, hence the retries.
  // With stayOn the pulses go on until the next move: an arm holding an optic
  // open would sink without them.
  // With easeMs the arm speeds up and slows down over that time instead of
  // jumping; the first move after a start always jumps, as nobody knows where
  // the arm is.
  function move(pin, wantedUs, stayOn, easeMs, triesLeft) {
    const pulseUs = Math.min(Math.max(wantedUs, MID_US - LIMIT_US), MID_US + LIMIT_US);
    const tries = triesLeft === undefined ? 5 : triesLeft;
    clearTimeout(idle[pin]);
    let from;
    let began;
    const step = () => {
      if (began === undefined) {
        began = now();
        from = easeMs && lastUs[pin] !== undefined ? lastUs[pin] : pulseUs;
      }
      const part = from === pulseUs ? 1 : Math.min((now() - began) / easeMs, 1);
      const us = Math.round(from + (pulseUs - from) * part * part * (3 - 2 * part));
      try {
        const dir = channel(pin);
        files.writeFileSync(dir + '/duty_cycle', String(us * 1000));
        lastUs[pin] = us;
        if (startedAt[pin] === undefined) {
          files.writeFileSync(dir + '/enable', '1');
          startedAt[pin] = now();
        }
      } catch (e) {
        if (tries > 0 && e.code) pending[pin] = wait(() => move(pin, pulseUs, stayOn, easeMs, tries - 1), 100);
        else console.log('Servo on GPIO ' + pin + ': ' + e.message);
        return;
      }
      if (part < 1) {
        pending[pin] = wait(step, PERIOD_MS);
        return;
      }
      if (!stayOn) idle[pin] = wait(() => betweenPulses(pin, () => release(pin)), IDLE_MS);
    };
    betweenPulses(pin, step);
  }

  function release(pin) {
    clearTimeout(idle[pin]);
    clearTimeout(pending[pin]);
    if (!channels[pin]) return;
    delete startedAt[pin];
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
