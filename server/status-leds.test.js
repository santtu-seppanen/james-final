const {ledsFor, start} = require('./status-leds');

test('ready is steady, pouring blinks, a fault wins over both', () => {
  expect([0, 1].map((t) => ledsFor({pouring: false, fault: null}, t).ready)).toEqual([1, 1]);
  expect([0, 1].map((t) => ledsFor({pouring: true, fault: null}, t).ready)).toEqual([1, 0]);
  expect(ledsFor({pouring: true, fault: 'x'}, 0)).toEqual({ready: 0, fault: 1});
});

test('tries again until the pins work, shows changes and goes dark on stop', () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  const pins = {};
  let ready = false;
  const write = (gpio, value) => {
    if (!ready) throw new Error('EACCES');
    pins[gpio] = value;
  };
  const status = {pouring: false, fault: null};
  const leds = start(() => status, {write});
  expect(pins).toEqual({});
  ready = true;
  leds.update();
  expect(pins).toEqual({9: 1, 26: 0});
  status.fault = 'stuck';
  leds.update();
  expect(pins).toEqual({9: 0, 26: 1});
  leds.stop();
  expect(pins).toEqual({9: 0, 26: 0});
});
