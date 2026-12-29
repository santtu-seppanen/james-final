// The bottle servos, driven by the kernel's pwm-gpio driver. Every pin in
// servos_config.json (BCM numbers) has its own `dtoverlay=pwm-gpio,gpio=N` in
// /boot/firmware/config.txt, put there by scripts/setup-pi.sh.
const fs = require('fs');

const ROOT = '/sys/class/pwm';
const PERIOD_MS = 20; // 50 Hz, what servos expect
const QUIET_MS = 11; // into the period: every pulse is over long before
const IDLE_MS = 2000; // then the pulses stop, so a servo at rest doesn't buzz
const PAST_MS = 400; // shutting: how long the arm stays past the closed position
const STEP_US = 5; // and then comes back softly, in steps this big,
const STEP_MS = 40; // this far apart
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
  const returning = {}; // BCM pin -> timer of the next step of a soft return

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

  // The driver starts a new period at once when it is changed. In the middle of
  // a pulse that would cut it short, and the servo would twitch: wait for the
  // quiet part between two pulses.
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
  function move(pin, wantedUs, stayOn) {
    clearTimeout(returning[pin]);
    send(pin, wantedUs, stayOn);
  }

  // Closes fast to a little past the closed position, so that the optic surely
  // starts to refill, then eases back to it.
  function shut(pin, closedUs, pastUs) {
    move(pin, pastUs, true);
    const step = Math.sign(closedUs - pastUs) * STEP_US;
    const back = (us) => {
      const last = Math.abs(closedUs - us) <= STEP_US;
      send(pin, last ? closedUs : us, !last);
      if (!last) returning[pin] = wait(() => back(us + step), STEP_MS);
    };
    returning[pin] = wait(() => back(pastUs + step), PAST_MS);
  }

  function send(pin, wantedUs, stayOn, triesLeft) {
    const pulseUs = Math.min(Math.max(wantedUs, MID_US - LIMIT_US), MID_US + LIMIT_US);
    const tries = triesLeft === undefined ? 5 : triesLeft;
    clearTimeout(idle[pin]);
    betweenPulses(pin, () => {
      try {
        const dir = channel(pin);
        files.writeFileSync(dir + '/duty_cycle', String(pulseUs * 1000));
        if (startedAt[pin] === undefined) files.writeFileSync(dir + '/enable', '1');
        startedAt[pin] = now();
      } catch (e) {
        if (tries > 0 && e.code) pending[pin] = wait(() => send(pin, pulseUs, stayOn, tries - 1), 100);
        else console.log('Servo on GPIO ' + pin + ': ' + e.message);
        return;
      }
      if (!stayOn) idle[pin] = wait(() => betweenPulses(pin, () => release(pin)), IDLE_MS);
    });
  }

  function release(pin) {
    clearTimeout(idle[pin]);
    clearTimeout(pending[pin]);
    clearTimeout(returning[pin]);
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

  return {move, shut, release, problem, releaseAll: () => Object.keys(channels).forEach(release)};
}

module.exports = {createServos};
