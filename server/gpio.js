// Output pins through the kernel's /sys/class/gpio.
//
// Newer kernels number the Pi's own pins from 512 up instead of from 0, so
// the first number is looked up from the chip rather than assumed.
const fs = require('fs');

const ROOT = '/sys/class/gpio';
let base = null;

function firstPin(files, root) {
  try {
    const chip = files
      .readdirSync(root)
      .filter((name) => name.startsWith('gpiochip'))
      .find((name) => /^pinctrl-bcm/.test(files.readFileSync(root + '/' + name + '/label', 'utf8')));
    return chip ? Number(files.readFileSync(root + '/' + chip + '/base', 'utf8')) : 0;
  } catch (e) {
    return 0; // not a Pi
  }
}

// Sets a pin (BCM number) high or low, making it an output first. Throws if
// it can't: a pin just exported gets its permissions a moment later, so the
// caller tries again.
function write(pin, value) {
  if (base === null) base = firstPin(fs, ROOT);
  const dir = ROOT + '/gpio' + (base + pin);
  if (!fs.existsSync(dir)) fs.writeFileSync(ROOT + '/export', String(base + pin));
  // "high"/"low" set the direction and the level in one go.
  fs.writeFileSync(dir + '/direction', value ? 'high' : 'low');
}

module.exports = {firstPin, write};
