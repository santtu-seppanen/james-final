const {watchNetwork} = require('./network');

test('tells when the network comes and goes, but not about a single miss', async () => {
  jest.useFakeTimers();
  const seen = [];
  const world = {address: false, up: true, tries: 0};
  watchNetwork('cloud', (online) => seen.push(online), {
    hasAddress: () => world.address,
    reach: async () => (world.tries++, world.up),
  });
  await jest.advanceTimersByTimeAsync(10000);
  expect(seen).toEqual([false]);
  expect(world.tries).toBe(0);

  world.address = true;
  await jest.advanceTimersByTimeAsync(3000);
  expect(seen).toEqual([false, true]);
  await jest.advanceTimersByTimeAsync(60000);
  expect(world.tries).toBeLessThan(5); // seldom while all is well

  world.up = false;
  await jest.advanceTimersByTimeAsync(31000);
  expect(seen).toHaveLength(2);
  await jest.advanceTimersByTimeAsync(6000);
  expect(seen).toEqual([false, true, false]);
  jest.useRealTimers();
});
