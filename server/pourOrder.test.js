const {isSpirit, pourOrder, planPour, pourProblem} = require('./pourOrder');

const bottles = [
  {name: 'cranberry', serving: 50},
  {name: 'vodka', serving: 25},
  {name: 'sprite', serving: 50},
];

describe('pourOrder', () => {
  it('knows spirits, not ginger beer', () => {
    expect(isSpirit('Vodka')).toBe(true);
    expect(isSpirit('gin')).toBe(true);
    expect(isSpirit('ginger beer')).toBe(false);
    expect(isSpirit('cranberry')).toBe(false);
  });

  it('puts spirits first and keeps the recipe order inside each group', () => {
    const names = pourOrder([{name: 'cranberry'}, {name: 'vodka'}, {name: 'orangejuice'}, {name: 'rum'}]).map((i) => i.name);
    expect(names).toEqual(['vodka', 'rum', 'cranberry', 'orangejuice']);
  });
});

describe('planPour', () => {
  it('pours one ingredient at a time, spirit first', () => {
    const plan = planPour([{name: 'cranberry', serving: 100}, {name: 'vodka', serving: 50}], bottles);
    expect(plan.steps).toEqual([
      {slot: 1, pours: 2, startSlot: 0},
      {slot: 0, pours: 2, startSlot: 2},
    ]);
    expect(plan.totalSlots).toBe(4);
  });

  it('leaves out by-hand ingredients, even when a bottle of it is loaded', () => {
    const plan = planPour([{name: 'vodka', serving: 25}, {name: 'sprite', serving: 100, manual: true}], bottles);
    expect(plan.steps).toHaveLength(1);
    expect(plan.totalSlots).toBe(1);
  });

  it('counts a part shot as a whole slot and never plans zero', () => {
    expect(planPour([{name: 'vodka', serving: 10}], bottles).totalSlots).toBe(1);
    expect(planPour([], bottles).totalSlots).toBe(1);
  });
});

describe('pourProblem', () => {
  const loaded = [{name: 'gin', serving: 50, capacity: 100}, {name: 'orangejuice', serving: 50, capacity: 0}];
  it('lets through what the bottles can give', () => {
    expect(pourProblem([{name: 'Gin', serving: 100}, {name: 'soda', serving: 50, manual: true}], loaded)).toBeNull();
  });
  it('refuses what is missing, dry or nothing at all', () => {
    expect(pourProblem([{name: 'rum', serving: 50}], loaded)).toMatch('Unknown bottle');
    expect(pourProblem([{name: 'gin', serving: 150}], loaded)).toMatch('not enough left');
    expect(pourProblem([{name: 'orange juice', serving: 50}], loaded)).toMatch('not enough left');
    expect(pourProblem([{name: 'soda', serving: 50, manual: true}], loaded)).toMatch('Nothing');
    expect(pourProblem(undefined, loaded)).toMatch('Nothing');
  });
});

describe('the same bottle in two slots', () => {
  const rack = (first, second) => [
    {name: 'vodka', serving: 50, capacity: first},
    {name: 'vodka', serving: 50, capacity: second},
  ];
  const drink = [{name: 'vodka', serving: 100}];

  it('pours from the second once the first is dry', () => {
    expect(pourProblem(drink, rack(0, 700))).toBeNull();
    expect(planPour(drink, rack(0, 700)).steps).toEqual([{slot: 1, pours: 2, startSlot: 0}]);
  });

  it('shares a serving neither holds alone', () => {
    expect(planPour(drink, rack(60, 50)).steps).toEqual([
      {slot: 0, pours: 1, startSlot: 0},
      {slot: 1, pours: 1, startSlot: 1},
    ]);
    expect(pourProblem(drink, rack(60, 40))).toMatch('not enough left');
  });
});

describe('measures', () => {
  it('never gives 25 ml from a 50 ml measure, but twice 25 for 50', () => {
    const rack = [{name: 'syrup', serving: 50, capacity: 500}];
    expect(pourProblem([{name: 'syrup', serving: 25}], rack)).not.toBeNull();
    expect(planPour([{name: 'cranberry', serving: 50}], [{name: 'cranberry', serving: 25, capacity: 500}]).steps[0].pours).toBe(2);
    const both = [{name: 'vodka', serving: 25, capacity: 700}, {name: 'vodka', serving: 50, capacity: 700}];
    expect(planPour([{name: 'vodka', serving: 50}], both).steps).toEqual([{slot: 1, pours: 1, startSlot: 0}]);
  });
});
