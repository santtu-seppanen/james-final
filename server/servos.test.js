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

test('eases from where the arm was, without a jump, and then rests', () => {
  jest.useFakeTimers();
  const fs = sysfs([12]);
  const servos = createServos({fs});
  const duties = () => fs.written.filter((w) => w.includes('duty')).map((w) => Number(w.split('=')[1]) / 1000);
  servos.move(12, 1289, false, 350);
  expect(duties()).toEqual([1289]); // nobody knows where it was
  jest.advanceTimersByTime(3000);
  fs.written.length = 0;
  servos.move(12, 924, true, 350);
  jest.advanceTimersByTime(400);
  const opening = duties();
  expect(opening[0]).toBe(1289);
  expect(opening[opening.length - 1]).toBe(924);
  opening.slice(1).forEach((us, i) => {
    expect(us).toBeLessThanOrEqual(opening[i]);
    expect(opening[i] - us).toBeLessThan(40);
  });
  servos.move(12, 1289, false, 350);
  jest.advanceTimersByTime(100);
  servos.move(12, 924, true, 350); // turned back half way: from there
  const before = duties().pop();
  jest.advanceTimersByTime(40);
  expect(Math.abs(duties().pop() - before)).toBeLessThan(40);
  servos.move(12, 1289, false, 350);
  jest.advanceTimersByTime(2500);
  expect(duties().pop()).toBe(1289);
  expect(fs.written[fs.written.length - 1]).toBe('pwmchip0/pwm0/enable=0');
  jest.useRealTimers();
});

test('goes quiet between two pulses however often it was moved', () => {
  jest.useFakeTimers();
  const fs = sysfs([5]);
  const servos = createServos({fs});
  const start = performance.now();
  let end;
  const write = fs.writeFileSync;
  fs.writeFileSync = (path, value) => {
    if (path.endsWith('enable') && value === '0') end = performance.now();
    write(path, value);
  };
  servos.move(5, 1665, true);
  jest.advanceTimersByTime(2003);
  servos.move(5, 1500, true);
  jest.advanceTimersByTime(1007);
  servos.move(5, 1300);
  jest.advanceTimersByTime(2100);
  expect((end - start) % 20).toBeGreaterThanOrEqual(10);
  jest.useRealTimers();
});
