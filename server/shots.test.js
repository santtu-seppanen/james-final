const {isShotDrink, shotBottles} = require('./shots');

describe('shotBottles', () => {
  const bottles = [
    {name: 'vodka', serving: 25, capacity: 700},
    {name: 'cranberry', serving: '50', capacity: '1000'},
    {name: 'empty', serving: 25, capacity: 1000},
    {name: 'gin', serving: '25', capacity: '125'},
    {name: 'rum', serving: 25, capacity: 100}, // too little for five
    {name: 'tequila', serving: 25, capacity: 124}, // one ml short
  ];

  test('keeps only loaded 25 ml bottles with room for every glass', () => {
    expect(shotBottles(bottles).map((s) => s.bottle.name)).toEqual(['vodka', 'gin']);
  });

  test('reports the servo slot', () => {
    expect(shotBottles(bottles).map((s) => s.slot)).toEqual([0, 3]);
  });
});

test('offers what is drunk as shots, not sweet liqueurs or juices', () => {
  const yes = ['vodka', 'Rum', 'white rum', 'whiskey', 'jaloviina', 'cognac', 'aquavit', 'akvavit', 'salmiakki', 'fernet'];
  const no = ['baileys', 'amaretto', 'triplesec', 'coffee liqueur', 'coconut rum', 'apricot brandy', 'bols', 'aperol', 'sweet vermouth', 'limejuice', 'syrup'];
  expect(yes.filter((name) => !isShotDrink(name))).toEqual([]);
  expect(no.filter(isShotDrink)).toEqual([]);
  expect(shotBottles([{name: 'baileys', serving: 25, capacity: 700}])).toEqual([]);
});
