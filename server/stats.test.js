const fs = require('fs');
const os = require('os');
const path = require('path');
const {createStats} = require('./stats');

let dir;
jest.mock('./clock', () => ({stamp: () => ({})}));
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(dir, {recursive: true});
});

test('logs what was poured, counts only spirits as alcohol, goes on after a restart', () => {
  const poured = [{name: 'gin', ml: 50}, {name: 'cranberry', ml: 50}, {name: 'cranberry', ml: 50}];
  createStats(dir).add({id: 'x', name: 'Fizz'}, poured, new Date(0));
  const line = JSON.parse(fs.readFileSync(path.join(dir, 'pours.jsonl'), 'utf8'));
  expect(line).toEqual({
    ts: '1970-01-01T00:00:00.000Z', recipeId: 'x', friendlyname: 'Fizz', alcoholMl: 50,
    ingredients: [{name: 'gin', serving: 50}, {name: 'cranberry', serving: 100}],
  });
  const again = createStats(dir);
  again.add({name: 'Shots'}, [{name: 'vodka', ml: 25}]);
  expect(again.totals).toEqual({drinksServed: 2, alcoholServedMl: 75});
});

test('starts even if the power went in the middle of a write', () => {
  fs.writeFileSync(path.join(dir, 'metrics.json'), '{"drinksSer');
  expect(createStats(dir).totals.drinksServed).toBe(0);
});

test('a pour stopped before the first drop is not a drink', () => {
  const stats = createStats(dir);
  stats.add({name: 'Nothing'}, []);
  expect(stats.totals.drinksServed).toBe(0);
});
