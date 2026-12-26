// A list put together by hand, one drink at a time. What James can't make is
// turned down with ways around it: pour something by hand, use another bottle,
// take another drink or drop one from the list.

import {DRINKS} from './catalog.js';
import {NEEDS_25} from './profiles.js';
import validate from '../shared/config-validate.js';
import fizzy from '../shared/fizzy.js';

const {bottleKey, MAX_SLOTS} = validate;

export const MAX_DRINKS = 12;
const BOTTLE_NAME = /^[A-Za-z0-9 _&().+'-]{1,40}$/; // as in config-validate.js
// What no optic can pour.
const UNPOURABLE = /\b(ice|sugar|salt|egg|mint|basil|honey|cream|milk|puree|fruit|berr(y|ies)|leaf|leaves|slice|wedge)\b|j(ää|aa)|sokeri|suola|muna|minttu|hunaja|kerma|maito|marja/i;
// What can stand in for what.
const KINDS = [
  ['spirit', ['vodka', 'gin', 'rum', 'tequila', 'whiskey', 'jaloviina']],
  ['juice', ['cranberry', 'orangejuice', 'pineapplejuice', 'applejuice']],
  ['sour', ['limejuice', 'lemonjuice']],
  ['sweet', ['syrup', 'grenadine']],
];

const key = (name) => bottleKey(String(name).trim().replace(/\s+/g, ' '));
const kind = (name) => KINDS.find(([, names]) => names.some((n) => key(n) === key(name)))?.[0];
const unit = (name) => ([...NEEDS_25].some((n) => key(n) === key(name)) ? 25 : 50);
const rounded = (name, ml) => Math.min(500, Math.max(unit(name), Math.round(ml / unit(name)) * unit(name)));
const poured = (drink) => drink.ingredients.filter((i) => !i.manual).map((i) => i.name);
const signature = (drink) => drink.ingredients.map((i) => key(i.name)).sort().join();
const text = (value) => (typeof value === 'string' ? value.trim() : '');

export function bottlesOf(drinks) {
  const byKey = new Map(drinks.flatMap(poured).map((n) => [key(n), n]));
  return [...byKey.values()];
}

const copy = (id, d) => ({friendlyname: d.friendlyname, garnish: d.garnish ?? '', picture: id, ingredients: d.ingredients.map((i) => ({...i}))});
const catalog = () => Object.entries(DRINKS).map(([id, d]) => copy(id, d));

// Names as the ready-made drinks write them, fizzy ones by hand. Returns
// {drink} or {error}.
function clean(input) {
  const friendlyname = text(input?.friendlyname).slice(0, 60);
  if (!friendlyname) return {error: 'The drink needs a name.'};
  if (!Array.isArray(input.ingredients) || !input.ingredients.length || input.ingredients.length > 10) {
    return {error: 'A drink has 1-10 ingredients.'};
  }
  const known = new Map(catalog().flatMap((d) => d.ingredients).map((i) => [key(i.name), i.name]));
  const seen = new Set();
  const ingredients = [];
  for (const ing of input.ingredients) {
    const raw = text(ing?.name).slice(0, 60);
    const ml = Math.round(Number(ing?.serving));
    if (!raw) return {error: 'Every ingredient needs a name.'};
    if (!(ml > 0) || ml > 500) return {error: `${raw}: the amount must be 1-500 ml.`};
    const name = known.get(key(raw)) ?? raw.toLowerCase();
    if (seen.has(key(name))) return {error: `${name} is there twice.`};
    seen.add(key(name));
    ingredients.push({name, serving: ml, ...(ing.manual || fizzy.isFizzy(name) ? {manual: true} : {})});
  }
  const picture = DRINKS[input.picture] ? input.picture : Object.keys(DRINKS)[0];
  return {drink: {friendlyname, garnish: text(input.garnish).slice(0, 60), picture, ingredients}};
}

const change = (drink, names, edit) => ({
  ...drink,
  ingredients: drink.ingredients.map((i) => (names.includes(i.name) ? edit(i) : i)),
});
const byHand = (drink, names) => change(drink, names, (i) => ({...i, manual: true}));

function combinations(items, n) {
  if (n === 0) return [[]];
  return items.flatMap((item, i) => combinations(items.slice(i + 1), n - 1).map((rest) => [item, ...rest]));
}

// Ready-made drinks that fit beside the list, the most alike first.
function others(list, drink) {
  const taken = new Set([...list, drink].map((d) => d.friendlyname.toLowerCase()));
  const want = new Set(drink.ingredients.map((i) => key(i.name)));
  const have = bottlesOf(list).length;
  return catalog()
    .filter((d) => !taken.has(d.friendlyname.toLowerCase()) && bottlesOf([...list, d]).length <= MAX_SLOTS)
    .map((d) => ({d, alike: d.ingredients.filter((i) => want.has(key(i.name))).length, more: bottlesOf([...list, d]).length - have}))
    .sort((a, b) => b.alike - a.alike || a.more - b.more)
    .slice(0, 3)
    .map(({d}) => ({label: `Take ${d.friendlyname} instead`, drink: d}));
}

// Too many bottles: `fresh` are the ones only the new drink needs.
function waysToFit(list, drink, fresh, over) {
  const picks = combinations(fresh, over);
  const manual = picks
    .filter((names) => poured(drink).length > names.length)
    .slice(0, 3)
    .map((names) => ({label: `Pour ${names.join(' and ')} by hand`, drink: byHand(drink, names)}));

  const inDrink = new Set(drink.ingredients.map((i) => key(i.name)));
  const swaps = [];
  for (const names of picks) {
    // For each name, the bottles of the list that could take its place.
    let choices = [[]];
    for (const name of names) {
      const stand = bottlesOf(list).filter((b) => kind(name) && kind(b) === kind(name) && !inDrink.has(key(b)));
      choices = choices.flatMap((c) => stand.filter((b) => !c.some(([, used]) => used === b)).map((b) => [...c, [name, b]]));
    }
    for (const pairs of choices) {
      const to = new Map(pairs);
      const swapped = change(drink, names, (i) => ({...i, name: to.get(i.name), serving: rounded(to.get(i.name), i.serving)}));
      const what = pairs.map(([from, b]) => `${b} instead of ${from}`).join(', ');
      const same = catalog().find((d) => signature(d) === signature(swapped));
      if (same && list.some((d) => d.friendlyname === same.friendlyname)) continue;
      swaps.push(same
        ? {label: `Use ${what}: that is ${same.friendlyname}`, drink: same}
        : {label: `Use ${what}: a new drink`, drink: {...swapped, friendlyname: `${drink.friendlyname} with ${pairs.map(([, b]) => b).join(' and ')}`.slice(0, 60)}});
    }
  }

  const drops = list.flatMap((d, i) => {
    const rest = list.filter((_, j) => j !== i);
    const after = bottlesOf([...rest, drink]);
    if (after.length > MAX_SLOTS) return [];
    const freed = bottlesOf(list).filter((n) => !after.some((m) => key(m) === key(n)));
    return [{label: `Drop ${d.friendlyname} from the list (frees ${freed.join(', ')})`, drink, remove: i}];
  });

  return [...swaps.slice(0, 4), ...manual, ...others(list, drink), ...drops.slice(0, 2)];
}

// Can `input` join the drinks of `list`? Returns {ok: true, drink} or
// {ok: false, problem, suggestions: [{label, drink, remove?}]}; a suggestion is
// checked again like any other drink. `remove` = index to drop from the list.
export function checkDrink(list, input) {
  const no = (problem, suggestions = []) => ({ok: false, problem, suggestions});
  const {drink, error} = clean(input);
  if (error) return no(error);
  if (list.length >= MAX_DRINKS) return no(`A list holds ${MAX_DRINKS} drinks: drop one first.`);
  if (list.some((d) => d.friendlyname.toLowerCase() === drink.friendlyname.toLowerCase())) return no(`${drink.friendlyname} is already on the list.`);

  const solid = drink.ingredients.filter((i) => !i.manual && (UNPOURABLE.test(i.name) || !BOTTLE_NAME.test(i.name))).map((i) => i.name);
  if (solid.length) {
    return no(`James can't pour ${solid.join(', ')} from a bottle.`,
      [{label: `Add ${solid.join(' and ')} by hand`, drink: byHand(drink, solid)}, ...others(list, drink)]);
  }
  if (!poured(drink).length) return no(`There is nothing for James to pour in ${drink.friendlyname}.`, others(list, drink));

  const odd = drink.ingredients.filter((i) => !i.manual && i.serving % unit(i.name));
  if (odd.length) {
    const fixed = change(drink, odd.map((i) => i.name), (i) => ({...i, serving: rounded(i.name, i.serving)}));
    const to = odd.map((i) => `${i.name} ${rounded(i.name, i.serving)} ml`).join(', ');
    return no(`James pours ${odd.map((i) => `${i.name} in steps of ${unit(i.name)} ml`).join(', ')}.`,
      [{label: `Use ${to}`, drink: fixed}]);
  }

  const have = new Set(bottlesOf(list).map(key));
  const fresh = poured(drink).filter((n) => !have.has(key(n)));
  const over = have.size + fresh.length - MAX_SLOTS;
  if (over > 0) {
    return no(`${drink.friendlyname} needs ${fresh.join(', ')}, and James has only ${MAX_SLOTS} bottles (${bottlesOf(list).join(', ') || 'none yet'}).`,
      waysToFit(list, drink, fresh, over));
  }
  return {ok: true, drink};
}

// A whole list, checked drink by drink. Returns {profile} as it is kept, or
// {error}.
export function parseOwnList(input) {
  const name = text(input?.name).slice(0, 40);
  if (!name) return {error: 'the list has no name'};
  if (!Array.isArray(input.drinks) || !input.drinks.length || input.drinks.length > MAX_DRINKS) return {error: `there must be 1-${MAX_DRINKS} drinks`};
  const drinks = [];
  for (const d of input.drinks) {
    const result = checkDrink(drinks, d);
    if (!result.ok) return {error: result.problem};
    drinks.push(result.drink);
  }
  // Spare slots may hold another of a bottle the drinks use.
  const used = bottlesOf(drinks);
  const extra = [];
  for (const wanted of Array.isArray(input.extra) ? input.extra : []) {
    const found = used.find((n) => key(n) === key(text(wanted)));
    if (!found) return {error: `no drink uses the extra bottle ${text(wanted)}`};
    extra.push(found);
  }
  if (used.length + extra.length > MAX_SLOTS) return {error: `James has only ${MAX_SLOTS} slots`};
  return {profile: {name, description: text(input.description).slice(0, 160), bottles: [...used, ...extra], drinks}};
}
