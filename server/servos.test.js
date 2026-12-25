const {createServos} = require('./servos');

// A pretend /sys/class/pwm with one chip for each pin.
function sysfs(pins) {
  const written = [];
  return {
    written,
    readdirSync: () => pins.map((pin, i) => 'pwmchip' + i),
    existsSync: () => false,
    readFileSync: (path) => {
      const gpios = Buffer.alloc(12);
      gpios.writeUInt32BE(pins[Number(/pwmchip(\d+)/.exec(path)[1])], 4);
      return gpios;
    },
    writeFileSync: (path, value) => written.push(path.replace('/sys/class/pwm/', '') + '=' + value),
  };
}

test('turns the servo on the right pin and stops the pulses after a while', () => {
  jest.useFakeTimers();
  const fs = sysfs([5, 13]);
  const servos = createServos({fs});
  servos.move(13, 2000);
  expect(fs.written).toEqual([
    'pwmchip1/export=0',
    'pwmchip1/pwm0/period=20000000',
    'pwmchip1/pwm0/duty_cycle=2000000',
    'pwmchip1/pwm0/enable=1',
  ]);
  fs.written.length = 0;
  jest.advanceTimersByTime(1500);
  servos.move(13, 1800); // a new move starts the wait over
  jest.advanceTimersByTime(1500);
  expect(fs.written).toEqual(['pwmchip1/pwm0/duty_cycle=1800000', 'pwmchip1/pwm0/enable=1']);
  jest.advanceTimersByTime(500);
  expect(fs.written.pop()).toBe('pwmchip1/pwm0/enable=0');
  jest.useRealTimers();
});

test('says which pin has no PWM', () => {
  const servos = createServos({fs: sysfs([5])});
  expect(servos.problem([5])).toBeNull();
  expect(servos.problem([5, 6])).toMatch('GPIO 6');
});
