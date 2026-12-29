const {createPourer, Stopped} = require('./pourer');

function setUp(extra) {
  const log = [];
  const at = () => Date.now() - start;
  const start = Date.now();
  const servo = (what) => (slot) => log.push(at() + ' ' + what + ' ' + slot);
  const pourer = createPourer({
    slotCount: 2,
    openServo: servo('open'),
    holdServo: servo('hold'),
    closeServo: servo('close'),
    advanceBelt: () => log.push(at() + ' belt'),
    beltMs: 3000,
    onDose: () => {},
    onChange: () => {},
    ...extra,
  });
  return {pourer, log};
}
const stop = (slot, ...openMs) => ({slot, positionMm: 100 * slot, doses: openMs.map((ms) => ({openMs: ms, ml: 25}))});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('one optic at a time, waiting only for the same one to refill', async () => {
  const {pourer, log} = setUp();
  const plan = {stops: [stop(1, 4000, 2000), stop(0, 4000)]};
  expect(pourer.estimateMs(plan)).toBe(18000);
  const done = pourer.pour(plan);
  expect(pourer.busy()).toBe(true);
  await jest.advanceTimersByTimeAsync(18000);
  await done;
  expect(log).toEqual([
    '0 open 1', '2000 hold 1', '4000 close 1',
    '10000 open 1', '11000 hold 1', '12000 close 1',
    '13000 open 0', '15000 hold 0', '17000 close 0',
  ]);
  expect(pourer.busy()).toBe(false);
});

test('the next pour waits for an optic that is still refilling', async () => {
  const {pourer, log} = setUp();
  const plan = {stops: [stop(0, 4000)]};
  const first = pourer.pour(plan);
  await jest.advanceTimersByTimeAsync(5000);
  await first;
  expect(pourer.estimateMs(plan)).toBe(10000);
  const second = pourer.pour(plan);
  await jest.advanceTimersByTimeAsync(10000);
  await second;
  expect(log.filter((l) => /open/.test(l))).toEqual(['0 open 0', '10000 open 0']);
});

test('stopping closes the open optic at once and pours nothing more', async () => {
  const {pourer, log} = setUp();
  const done = pourer.pour({stops: [stop(0, 4000), stop(1, 4000)]}).catch((e) => e);
  await jest.advanceTimersByTimeAsync(1000);
  expect(pourer.stop()).toBe(true);
  expect(await done).toBeInstanceOf(Stopped);
  await jest.advanceTimersByTimeAsync(60000);
  expect(log).toEqual(['0 open 0', '1000 close 0']);
  expect(pourer.stop()).toBe(false);
});

test('shots move the belt between glasses, not after the last one', async () => {
  const {pourer, log} = setUp();
  const plan = {belt: true, stops: [stop(0, 4000), stop(0, 4000)]};
  expect(pourer.estimateMs(plan)).toBe(18000);
  const done = pourer.pour(plan);
  await jest.advanceTimersByTimeAsync(18000);
  await done;
  expect(log.filter((l) => /open|belt/.test(l))).toEqual(['0 open 0', '5000 belt', '10000 open 0']);
});

test('with the carriage, stopping also stops the motor and lets go of it', async () => {
  const sent = [];
  const driver = {send: async (c) => sent.push(c), stop: () => sent.push('stop')};
  const config = {speedMmS: 100, accelMmS2: 100, homeSpeedMmS: 30, travelMm: 800, parkMm: 5, settleMs: 0};
  const {pourer, log} = setUp({carriage: {config, driver}});
  const done = pourer.pour({stops: [stop(1, 4000)]}).catch((e) => e);
  await jest.advanceTimersByTimeAsync(500);
  pourer.stop();
  expect(await done).toBeInstanceOf(Stopped);
  expect(sent).toEqual(['home', 'move 100', 'stop', 'release']);
  expect(log).toEqual(['0 open 1', '500 close 1']);
});
