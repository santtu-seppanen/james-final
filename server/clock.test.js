const {timeOf} = require('./clock');

const clock = (set) => ({bootId: () => 'b2', isSet: () => set, uptime: () => 7200, now: () => Date.parse('2026-12-25T22:00:00Z')});
const pour = {ts: '2026-11-30T23:10:00.000Z', boot: 'b2', up: 600};

test('a pour made before the clock was right gets its real time afterwards', () => {
  expect(timeOf(pour, clock(false))).toBeNull();
  expect(timeOf(pour, clock(true))).toBe('2026-12-25T20:10:00.000Z');
});

test('a time that was right, or can no longer be worked out, stays', () => {
  expect(timeOf({ts: 'x'}, clock(false))).toBe('x');
  expect(timeOf({...pour, boot: 'b1'}, clock(true))).toBe(pour.ts);
});
