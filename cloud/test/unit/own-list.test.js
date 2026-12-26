import {shoppingList} from '../../src/profiles.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DRINKS} from '../../src/catalog.js';
import {bottlesOf, checkDrink, parseOwnList} from '../../src/own-list.js';
import {customSpec, profileView} from '../../src/profiles.js';
import validate from '../../shared/config-validate.js';

// Six bottles: vodka, cranberry, limejuice, gin, syrup, orangejuice.
const full = [DRINKS.cosmopolitan, DRINKS.gimlet, DRINKS.screwdriver];
const drink = (friendlyname, ...ingredients) => ({friendlyname, ingredients: ingredients.map(([name, serving, manual]) => ({name, serving, manual}))});

// Every suggestion must go through, apart from ones that only need the next fix.
function assertAllWork(list, result) {
  assert.ok(result.suggestions.length, result.problem);
  for (const s of result.suggestions) {
    const rest = list.filter((_, i) => i !== s.remove);
    const again = checkDrink(rest, s.drink);
    assert.ok(again.ok, `${s.label}: ${again.problem}`);
  }
}

test('every ready-made drink can start a list', () => {
  for (const d of Object.values(DRINKS)) assert.ok(checkDrink([], d).ok, d.friendlyname);
});

test('a seventh bottle is turned down, and every way around it works', () => {
  assert.equal(bottlesOf(full).length, 6);
  const result = checkDrink(full, DRINKS.daiquiri);
  assert.equal(result.ok, false);
  assert.match(result.problem, /rum/);
  assertAllWork(full, result);
  const labels = result.suggestions.map((s) => s.label).join('\n');
  assert.match(labels, /Pour rum by hand/);
  assert.match(labels, /vodka instead of rum/);
  assert.match(labels, /Drop /);
});

test('using a bottle of the list can turn out to be a ready-made drink', () => {
  const result = checkDrink(full, drink('Rum cranberry', ['rum', 50], ['cranberry', 100]));
  assert.equal(result.ok, false);
  assert.ok(result.suggestions.some((s) => /that is Cape Codder/.test(s.label)), result.suggestions.map((s) => s.label).join());
});

test('cream does not go in a bottle, and amounts follow the pourer', () => {
  const cream = checkDrink([], drink('Creamy', ['vodka', 50], ['cream', 30]));
  assert.equal(cream.ok, false);
  assert.equal(checkDrink([], cream.suggestions[0].drink).ok, true);
  const odd = checkDrink([], drink('Odd', ['vodka', 40]));
  assert.equal(odd.ok, false);
  assert.equal(checkDrink([], odd.suggestions[0].drink).drink.ingredients[0].serving, 50);
  assert.equal(checkDrink([], drink('Water', ['tonic', 100])).ok, false); // fizzy goes by hand
});

test('a list of one or two drinks is kept, and gives a config James accepts', () => {
  const {profile, error} = parseOwnList({name: 'Mine', drinks: [DRINKS.gintonic, DRINKS.screwdriver]});
  assert.equal(error, undefined);
  assert.deepEqual(profile.bottles, ['gin', 'vodka', 'orangejuice']);
  const view = profileView(customSpec('own-x', profile), undefined, {}, 30);
  assert.equal(validate.validateConfig({bottles: view.bottles, availableBottles: view.availableBottles, recipes: view.recipes}).errors, undefined);
  assert.match(parseOwnList({name: 'Too much', drinks: [...full, DRINKS.daiquiri]}).error, /rum/);
});

test('a spare slot may hold a second bottle, and the shopping list counts it', () => {
  const drinks = [{friendlyname: 'V', ingredients: [{name: 'vodka', serving: 50}]}];
  const {profile} = parseOwnList({name: 'Pari', drinks, extra: ['vodka']});
  assert.deepEqual(profile.bottles, ['vodka', 'vodka']);
  const [vodka] = shoppingList(profile.drinks, 1, {}, profile.bottles).bottles;
  assert.equal(vodka.slots, 2);
  assert.equal(vodka.buy, 2);
  assert.match(parseOwnList({name: 'x', drinks, extra: ['gin']}).error, /no drink uses/);
  assert.match(parseOwnList({name: 'x', drinks, extra: Array(6).fill('vodka')}).error, /slots/);
});
