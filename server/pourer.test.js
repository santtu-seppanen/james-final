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

test('one optic at a time, twelve seconds each, a part dose held shorter', async () => {
  const {pourer, log} = setUp();
  const plan = {stops: [stop(1, 4000, 2000), stop(0, 4000)]};
  expect(pourer.estimateMs(plan)).toBe(36000);
  const done = pourer.pour(plan);
  expect(pourer.busy()).toBe(true);
  await jest.advanceTimersByTimeAsync(36000);
  await done;
  expect(log).toEqual([
    '0 open 1', '2000 hold 1', '4000 close 1',
    '12000 open 1', '13000 hold 1', '14000 close 1',
    '24000 open 0', '26000 hold 0', '28000 close 0',
  ]);
  expect(pourer.busy()).toBe(false);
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
  expect(pourer.estimateMs(plan)).toBe(27000);
  const done = pourer.pour(plan);
  await jest.advanceTimersByTimeAsync(27000);
  await done;
  expect(log.filter((l) => /open|belt/.test(l))).toEqual(['0 open 0', '12000 belt', '15000 open 0']);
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
