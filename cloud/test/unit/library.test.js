import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {DRINKS} from '../../src/catalog.js';
import {LIBRARY} from '../../src/library.js';
import validate from '../../shared/config-validate.js';
import fizzy from '../../shared/fizzy.js';

test('every library drink is a valid recipe with a picture, and all fit in the config', () => {
  const recipes = {...DRINKS, ...LIBRARY};
  const bottles = [...new Set(Object.values(recipes).flatMap((d) => d.ingredients.filter((i) => !i.manual).map((i) => i.name)))];
  const result = validate.validateConfig({bottles: [{name: 'vodka', serving: 25, capacity: 700}], availableBottles: bottles, recipes});
  assert.deepEqual(result.errors, undefined);
  assert.ok(Object.keys(recipes).length <= 190 && bottles.length <= 80);
  for (const d of Object.values(LIBRARY)) {
    assert.ok(existsSync(new URL(`../../../ui/src/assets/drinks/${d.imageUrl}.webp`, import.meta.url)), d.friendlyname);
    for (const i of d.ingredients) assert.ok(i.manual || !fizzy.isFizzy(i.name), `${d.friendlyname}: ${i.name}`);
  }
});
