const {EventEmitter} = require('events');
const {loadConfig, configProblem, shotPositions, moveMs, estimateMs, createDriver, runTrip} = require('./actuator');

const config = Object.assign(loadConfig(), {slotPositionsMm: [100, 200, 300, 400, 500, 600], shotSpacingMm: 50});

describe('config', () => {
  test('ships switched off and refuses to run uncalibrated', () => {
    expect(loadConfig().enabled).toBe(false);
    expect(configProblem(loadConfig(), 6)).toMatch('slotPositionsMm[0]');
    expect(configProblem(config, 6)).toBe(null);
    expect(configProblem(Object.assign({}, config, {slotPositionsMm: [1, 2, 3, 4, 5, 900]}), 6)).toMatch('[5]');
  });

  test('an END switch needs a pin', () => {
    expect(configProblem(Object.assign({}, config, {useEndSwitch: true}), 6)).toMatch('pins.end');
  });

  test('shot positions follow the spacing and stay on the axis', () => {
    expect(shotPositions(config, 0, 3)).toEqual([100, 150, 200]);
    expect(shotPositions(config, 5, 6)).toBe(null);
    expect(shotPositions(Object.assign({}, config, {shotSpacingMm: null}), 0, 3)).toBe(null);
  });
});

test('times moves with the ramps included', () => {
  const c = {speedMmS: 100, accelMmS2: 100};
  expect(moveMs(c, 0, 200)).toBe(3000);
  expect(moveMs(c, 25, 0)).toBe(1000);
  expect(estimateMs(config, [{positionMm: 100, doses: [4000, 4000]}], [16000], true)).toBeGreaterThan(18000);
});

function fakeDriver(failOn) {
  const log = [];
  return {
    log,
    send: (command) => {
      log.push(command);
      return command === failOn ? Promise.reject(new Error('Actuator: stuck')) : Promise.resolve(0);
    },
  };
}

function trip(driver) {
  return runTrip({
    config,
    driver,
    stops: [{slot: 1, positionMm: 200, doses: [4000, 2000]}, {slot: 0, positionMm: 100, doses: [4000]}],
    dose: (stop, ms) => Promise.resolve(driver.log.push('pour ' + stop.slot + ' ' + ms)),
    sleep: () => Promise.resolve(),
  });
}

describe('runTrip', () => {
  test('homes, pours at each optic and brings the glass back', async () => {
    const driver = fakeDriver();
    await trip(driver);
    expect(driver.log).toEqual(['home', 'move 200', 'pour 1 4000', 'pour 1 2000', 'move 100', 'pour 0 4000', 'move 5', 'release']);
  });

  test('pours nothing where the glass did not arrive', async () => {
    const driver = fakeDriver('move 200');
    await expect(trip(driver)).rejects.toThrow('stuck');
    expect(driver.log).toEqual(['home', 'move 200', 'release']);
  });
});

describe('createDriver', () => {
  function fakeChild() {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stdin = Object.assign(new EventEmitter(), {write: jest.fn()});
    child.kill = jest.fn();
    return child;
  }

  test('answers, errors, a crash and a restart', async () => {
    const children = [];
    const driver = createDriver({start: () => (children.push(fakeChild()), children[children.length - 1])});
    let p = driver.send('home', 1000);
    await expect(driver.send('move 5', 1000)).rejects.toThrow('busy');
    children[0].stdout.emit('data', 'ok 5');
    children[0].stdout.emit('data', '.00\n');
    expect(await p).toBe(5);
    p = driver.send('move 9', 1000);
    children[0].stdout.emit('data', 'error not homed\n');
    await expect(p).rejects.toThrow('not homed');
    p = driver.send('home', 1000);
    children[0].emit('exit');
    await expect(p).rejects.toThrow('driver stopped');
    p = driver.send('home', 10);
    await expect(p).rejects.toThrow('no answer');
    expect(children).toHaveLength(2);
    expect(children[1].kill).toHaveBeenCalled();
  });
});
