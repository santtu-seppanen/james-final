import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {DRINKS} from '../../src/catalog.js';
import {PROFILES, arrange, profilesFor, shoppingList} from '../../src/profiles.js';
import validate from '../../shared/config-validate.js';
import fizzy from '../../shared/fizzy.js';

const rack = (servings) => servings.map((serving) => ({name: 'empty', serving, capacity: 0}));
const root = new URL('../../../', import.meta.url);

test('every drink has a picture, on the kiosk and in the config UI', () => {
  for (const id of Object.keys(DRINKS)) {
    assert.ok(existsSync(new URL(`ui/src/assets/drinks/${id}.webp`, root)), id);
    assert.ok(existsSync(new URL(`cloud/public/drinks/${id}.webp`, root)), id);
  }
});

test('a fizzy bottle put in the rack anyway is poured by James', () => {
  const ingredients = [{name: 'gin', serving: 50}, {name: 'tonic', serving: 150, manual: true}];
  assert.equal(fizzy.inRack(ingredients, [{name: 'tonic'}])[1].manual, undefined);
  assert.equal(fizzy.inRack(ingredients, [{name: 'gin'}])[1].manual, true);
});

test('the ready-made drinks expect fizzy mixers by hand', () => {
  for (const d of Object.values(DRINKS)) {
    for (const ing of d.ingredients) assert.equal(Boolean(ing.manual), fizzy.isFizzy(ing.name), `${d.friendlyname}: ${ing.name}`);
  }
});

test('every profile gives a valid config, on any pour sizes, with all its drinks pourable', () => {
  for (const servings of [[50, 50, 50, 50, 50, 50], [25, 25, 25, 25, 25, 25], [25, 50, 50, 25, 50, 50]]) {
    for (const p of profilesFor({bottles: rack(servings), recipes: {}, availableBottles: []}, {}, 30)) {
      const result = validate.validateConfig({bottles: p.bottles, availableBottles: p.availableBottles, recipes: p.recipes});
      assert.deepEqual(result.errors, undefined, p.id);
      const loaded = new Set(p.bottles.map((b) => b.name));
      for (const d of Object.values(p.recipes)) {
        for (const ing of d.ingredients) assert.ok(ing.manual || loaded.has(ing.name), `${p.id}: ${d.friendlyname} needs ${ing.name}`);
      }
    }
  }
});

test('a shopping list always has six bottles for James, and the fruit', () => {
  for (const p of profilesFor({bottles: [], recipes: {}, availableBottles: []}, {}, 30)) {
    assert.equal(p.shopping.bottles.length, 6, p.id);
    assert.ok(p.shopping.garnishes.length, p.id);
  }
  assert.ok(PROFILES.every((p) => p.bottles.length === 6));
});

test('the measures are always four 25 and two 50, moved to what is poured most', () => {
  for (const p of profilesFor({bottles: rack([25, 50, 50, 25, 50, 50]), recipes: {}, availableBottles: []}, {}, 30)) {
    assert.deepEqual(p.bottles.map((b) => b.serving).sort(), [25, 25, 25, 25, 50, 50], p.id);
    assert.ok(p.bottles.every((b) => !['limejuice', 'syrup'].includes(b.name) || b.serving === 25), p.id);
  }
  const current = rack([25, 25, 25, 25, 50, 50]);
  current[2] = {name: 'vodka', serving: 25, capacity: 700};
  const {bottles, changes} = arrange(['vodka', 'cranberry', 'limejuice'], current, {cranberry: 900, vodka: 500, limejuice: 100});
  assert.equal(bottles[2].name, 'vodka');
  assert.equal(bottles[2].serving, 50);
  assert.equal(bottles.find((b) => b.name === 'cranberry').serving, 50);
  assert.equal(bottles.find((b) => b.name === 'limejuice').serving, 25);
  assert.ok(changes.length);
});

test('the shopping list takes off what the rack already holds', () => {
  const list = shoppingList([DRINKS.gintonic, DRINKS.screwdriver], 40, {vodka: 700, gin: 200});
  const by = Object.fromEntries([...list.bottles, ...list.mixers].map((i) => [i.name, i]));
  assert.equal(by.gin.needMl, 1000);
  assert.equal(by.gin.buy, 2);
  assert.equal(by.vodka.buy, 1);
  assert.equal(by.orangejuice.buy, 2);
  assert.equal(by.tonic.buy, 2); // 3 l in 1.5 l bottles
});
