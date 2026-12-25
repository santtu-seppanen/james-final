const {firstPin} = require('./gpio');

const sysfs = (files) => ({
  readdirSync: () => ['export', ...new Set(Object.keys(files).map((f) => f.split('/')[1]))],
  readFileSync: (path) => files[path],
});

it('finds where the Pi numbers its own pins from', () => {
  const chips = {
    '/gpiochip566/label': 'brcmvirt-gpio\n',
    '/gpiochip566/base': '566\n',
    '/gpiochip512/label': 'pinctrl-bcm2835\n',
    '/gpiochip512/base': '512\n',
  };
  expect(firstPin(sysfs(chips), '')).toBe(512);
  expect(firstPin(sysfs({'/gpiochip0/label': 'pinctrl-bcm2835\n', '/gpiochip0/base': '0\n'}), '')).toBe(0);
});

it('falls back to 0 when there is no gpio at all', () => {
  expect(firstPin({readdirSync: () => { throw new Error('ENOENT'); }}, '')).toBe(0);
});
