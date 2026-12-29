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
  jest.advanceTimersByTime(1501);
  servos.move(13, 1800); // one ms into a pulse: not now ...
  expect(fs.written).toEqual([]);
  jest.advanceTimersByTime(10); // ... but in the quiet part after it
  expect(fs.written).toEqual(['pwmchip1/pwm0/duty_cycle=1800000']);
  jest.advanceTimersByTime(1990); // the new move started the wait over
  expect(fs.written).toHaveLength(1);
  jest.advanceTimersByTime(40);
  expect(fs.written.slice(1)).toEqual(['pwmchip1/pwm0/enable=0']);
  jest.useRealTimers();
});

test('keeps an open arm powered until it is closed', () => {
  jest.useFakeTimers();
  const fs = sysfs([5]);
  const servos = createServos({fs});
  servos.move(5, 1665, true);
  jest.advanceTimersByTime(6000);
  expect(fs.written).not.toContain('pwmchip0/pwm0/enable=0');
  servos.move(5, 1300);
  jest.advanceTimersByTime(2100);
  expect(fs.written[fs.written.length - 1]).toBe('pwmchip0/pwm0/enable=0');
  jest.useRealTimers();
});

test('shuts past the closed position and eases back', () => {
  jest.useFakeTimers();
  const fs = sysfs([5]);
  const servos = createServos({fs});
  const pulses = () => fs.written.filter((w) => w.includes('duty')).map((w) => Number(w.split('=')[1]) / 1000);
  servos.shut(5, 1300, 1189);
  jest.advanceTimersByTime(399);
  expect(pulses()).toEqual([1189]);
  jest.advanceTimersByTime(2000);
  expect(pulses()[1]).toBe(1194);
  expect(pulses()[pulses().length - 1]).toBe(1300);
  jest.advanceTimersByTime(2100);
  expect(fs.written[fs.written.length - 1]).toBe('pwmchip0/pwm0/enable=0');
  jest.useRealTimers();
});

test('a new move ends the easing back', () => {
  jest.useFakeTimers();
  const fs = sysfs([5]);
  const servos = createServos({fs});
  servos.shut(5, 1300, 1189);
  jest.advanceTimersByTime(600);
  servos.move(5, 1665, true);
  jest.advanceTimersByTime(3000);
  expect(fs.written.filter((w) => w.includes('duty')).pop()).toBe('pwmchip0/pwm0/duty_cycle=1665000');
  jest.useRealTimers();
});

test('only the last of two quick moves counts', () => {
  jest.useFakeTimers();
  const fs = sysfs([5]);
  const servos = createServos({fs});
  servos.move(5, 2000);
  servos.move(5, 1800);
  servos.move(5, 1300);
  jest.advanceTimersByTime(100);
  expect(fs.written.filter((w) => w.includes('duty'))).toEqual(['pwmchip0/pwm0/duty_cycle=2000000', 'pwmchip0/pwm0/duty_cycle=1300000']);
  jest.useRealTimers();
});

test('never turns further than 60 degrees from the start position', () => {
  jest.useFakeTimers();
  const fs = sysfs([5, 6]);
  const servos = createServos({fs});
  servos.move(5, 2500);
  servos.move(6, 500);
  expect(fs.written.filter((w) => w.includes('duty'))).toEqual(['pwmchip0/pwm0/duty_cycle=2066000', 'pwmchip1/pwm0/duty_cycle=734000']);
  jest.useRealTimers();
});

test('says which pin has no PWM', () => {
  const servos = createServos({fs: sysfs([5])});
  expect(servos.problem([5])).toBeNull();
  expect(servos.problem([5, 6])).toMatch('GPIO 6');
});
