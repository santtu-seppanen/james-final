const {isAlcohol, shotBottles} = require('./shots');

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

test('knows the soft bottles from the alcohol', () => {
  const soft = ['syrup', 'orangejuice', 'lime juice', 'cranberry', 'tonic', 'coke', 'grenadine', 'orgeat', 'elderflower cordial', 'raspberry syrup'];
  const alcohol = ['vodka', 'coffee liqueur', 'triplesec', 'raspberry liqueur', 'apricot brandy', 'creme de cacao', 'baileys', 'salmiakki', 'coconut rum'];
  expect(soft.filter(isAlcohol)).toEqual([]);
  expect(alcohol.filter((name) => !isAlcohol(name))).toEqual([]);
  expect(shotBottles([{name: 'applejuice', serving: 25, capacity: 850}])).toEqual([]);
});
