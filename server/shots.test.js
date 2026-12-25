const {shotBottles} = require('./shots');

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
