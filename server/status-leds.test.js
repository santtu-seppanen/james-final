const fs = require('fs');
const os = require('os');
const path = require('path');
const {ledsFor, start} = require('./status-leds');

test('ready is steady, pouring blinks, a fault wins over both', () => {
  expect([0, 1].map((t) => ledsFor({pouring: false, fault: null}, t).ready)).toEqual([1, 1]);
  expect([0, 1].map((t) => ledsFor({pouring: true, fault: null}, t).ready)).toEqual([1, 0]);
  expect(ledsFor({pouring: true, fault: 'x'}, 0)).toEqual({ready: 0, fault: 1});
});

test('waits for the pins to appear, shows changes and goes dark on stop', () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gpio-'));
  const read = (gpio, file) => fs.readFileSync(path.join(root, 'gpio' + gpio, file), 'utf8');
  const status = {pouring: false, fault: null};
  const leds = start(() => status, {root});
  [9, 26].forEach((gpio) => fs.mkdirSync(path.join(root, 'gpio' + gpio)));
  leds.update();
  expect([read(9, 'direction'), read(26, 'direction')]).toEqual(['high', 'low']);
  status.fault = 'stuck';
  leds.update();
  expect([read(9, 'value'), read(26, 'value')]).toEqual(['0', '1']);
  leds.stop();
  expect(read(26, 'value')).toBe('0');
});
