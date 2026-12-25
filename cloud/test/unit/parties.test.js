import test from 'node:test';
import assert from 'node:assert/strict';
import {partiesFrom, supplies, median} from '../../src/parties.js';

const pour = (pouredAt, friendlyName, ...ingredients) => ({
  pouredAt,
  friendlyName,
  ingredients: ingredients.length ? ingredients.map(([name, serving]) => ({name, serving})) : null,
});

test('weeks apart are two parties, past midnight is still the same one', () => {
  const parties = partiesFrom([
    pour('2026-12-20T00:30:00Z', 'Screwdriver', ['vodka', 50], ['orangejuice', 100]),
    pour('2026-11-14T19:00:00Z', 'Moukku'),
    pour('2026-12-19T20:00:00Z', '5 × vodka', ['vodka', 125]),
    pour('2026-12-19T20:30:00Z', 'Screwdriver', ['vodka', 50], ['orangejuice', 100]),
  ]);
  assert.equal(parties.length, 2);
  assert.equal(parties[0].spiritsPerGlassMl, null, 'not known before ingredients were reported');
  assert.deepEqual(parties[1], {
    start: '2026-12-19T20:00:00.000Z',
    end: '2026-12-20T00:30:00.000Z',
    glasses: 7,
    peakPerHour: 6,
    minutes: 270,
    spiritsPerGlassMl: 32,
    drinks: {'5 × vodka': 1, Screwdriver: 2},
    bottles: {vodka: 225, orangejuice: 200},
    curve: [[0, 5], [30, 6], [270, 7]],
  });
});

test('supplies: what the thirstiest recent party would need, and juice left open', () => {
  const parties = partiesFrom([
    pour('2026-11-01T20:00:00Z', 'A', ['vodka', 300], ['orangejuice', 200]),
    pour('2026-12-01T20:00:00Z', 'A', ['vodka', 100]),
  ]);
  const bottles = [
    {name: 'vodka', capacityMl: 100, originalCapacityMl: 700},
    {name: 'vodka', capacityMl: 100, originalCapacityMl: 700},
    {name: 'orangejuice', capacityMl: 800, originalCapacityMl: 1000},
    {name: 'empty', capacityMl: 0, originalCapacityMl: 0},
  ];
  const [vodka, juice, ...rest] = supplies(parties, bottles, Date.parse('2026-12-25T20:00:00Z'));
  assert.deepEqual(rest, []);
  assert.deepEqual(vodka, {name: 'vodka', levelMl: 200, usualMl: 200, mostMl: 300, missingMl: 100, stale: false});
  assert.deepEqual(juice, {name: 'orangejuice', levelMl: 800, usualMl: 100, mostMl: 200, missingMl: 0, stale: true});
  assert.equal(supplies(parties, bottles, Date.parse('2026-12-02T20:00:00Z'))[1].stale, false);
});

test('nothing poured yet', () => {
  assert.deepEqual(partiesFrom([]), []);
  assert.equal(median([]), null);
  assert.equal(supplies([], [{name: 'gin', capacityMl: 700, originalCapacityMl: 700}])[0].missingMl, null);
});
