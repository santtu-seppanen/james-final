// Drink profiles: an evening's theme picks what goes in the six slots, which
// drinks that makes, and what to buy for it.

import {DRINKS} from './catalog.js';
import validate from '../shared/config-validate.js';

const {bottleKey, MAX_SLOTS} = validate;

export const PROFILES = [
  {id: 'jetset', name: 'Jetset', description: 'Bubbles and pink drinks, sunglasses indoors.',
    bottles: ['vodka', 'gin', 'cranberry', 'orangejuice', 'limejuice', 'syrup'],
    drinks: ['cosmopolitan', 'french75', 'mimosa', 'madras', 'gintonic']},
  {id: 'saunailta', name: 'Saunailta', description: 'Long, cold and easy to make with a towel on.',
    bottles: ['vodka', 'gin', 'jaloviina', 'cranberry', 'orangejuice', 'limejuice'],
    drinks: ['lonkero', 'karpalolonkero', 'jallukola', 'jallujaffa', 'vodkabattery', 'screwdriver', 'moscowmule']},
  {id: 'pystypikkurilli', name: 'Pysty pikkurilli', description: 'Classics with a straight face and a raised little finger.',
    bottles: ['gin', 'rum', 'vodka', 'cranberry', 'limejuice', 'syrup'],
    drinks: ['gimlet', 'daiquiri', 'cosmopolitan', 'tomcollins', 'gintonic']},
  {id: 'rantabileet', name: 'Rantabileet', description: 'Summer, wherever the thermometer says you are.',
    bottles: ['rum', 'tequila', 'vodka', 'orangejuice', 'pineapplejuice', 'cranberry'],
    drinks: ['tequilasunrise', 'baybreeze', 'rumpunch', 'madras', 'screwdriver']},
  {id: 'fiesta', name: 'Fiesta', description: 'Tequila, lime and salt.',
    bottles: ['tequila', 'rum', 'limejuice', 'syrup', 'orangejuice', 'cranberry'],
    drinks: ['margarita', 'paloma', 'tequilasunrise', 'mojito', 'cubalibre']},
  {id: 'mokkiviikonloppu', name: 'Mökkiviikonloppu', description: 'Brown bottles by the fire.',
    bottles: ['jaloviina', 'whiskey', 'rum', 'applejuice', 'limejuice', 'syrup'],
    drinks: ['jallukola', 'whiskeyginger', 'whiskeysour', 'applewhiskey', 'darkstormy']},
  {id: 'bileet', name: 'Kotibileet', description: 'Fast, cheap and popular.',
    bottles: ['vodka', 'rum', 'orangejuice', 'cranberry', 'applejuice', 'limejuice'],
    drinks: ['screwdriver', 'capecodder', 'cubalibre', 'moscowmule', 'applemule']},
  {id: 'kuski', name: 'Kuskin ilta', description: 'No alcohol at all, everyone drives home.',
    bottles: ['orangejuice', 'cranberry', 'pineapplejuice', 'applejuice', 'limejuice', 'syrup'],
    drinks: ['virginsunrise', 'tropicalcooler', 'applefizz', 'cranberryspritz']},
];

// How the things are sold. Everything not listed is a 700 ml spirit.
const PACKAGE_ML = {cranberry: 1000, orangejuice: 1000, pineapplejuice: 1000, applejuice: 1000, limejuice: 500, syrup: 500};
const MIXER_ML = {'sparkling wine': 750, 'ginger beer': 330, default: 1500};
export const NEEDS_25 = new Set(['limejuice', 'syrup']);
const JUICES = new Set(['cranberry', 'orangejuice', 'pineapplejuice', 'applejuice']);
const packageMl = (name) => PACKAGE_ML[name] ?? 700;

// Fruit and the like, found in the drinks' garnish texts: how many garnished
// glasses one bought piece is enough for.
const GARNISHES = [
  {name: 'limes', match: /\blime\b/i, glasses: 8, unit: 'pcs'},
  {name: 'lemons', match: /\blemon\b/i, glasses: 8, unit: 'pcs'},
  {name: 'oranges', match: /\borange\b/i, glasses: 8, unit: 'pcs'},
  {name: 'grapefruits', match: /\bgrapefruit\b/i, glasses: 10, unit: 'pcs'},
  {name: 'apples', match: /\bapple\b/i, glasses: 10, unit: 'pcs'},
  {name: 'pineapple', match: /\bpineapple\b/i, glasses: 30, unit: 'pcs'},
  {name: 'mint', match: /\bmint\b/i, glasses: 10, unit: 'bunches'},
  {name: 'cocktail cherries', match: /\bcherry\b/i, glasses: 30, unit: 'jars'},
  {name: 'salt for the rim', match: /\bsalt\b/i, glasses: 100, unit: 'packs'},
];

// James has four 25 ml measures and two 50 ml ones. They can be moved from
// slot to slot, but there are never more or fewer of either.
export const MEASURES = {25: 4, 50: 2};

// Which slot gets what. A bottle already in the rack keeps its slot (the Pi
// knows how much is left in it by the slot), and the measures move to suit:
// the 50 ml ones go to what is poured the most. `volume` is {name: ml}; `fine`
// names what has to be poured in 25s.
export function arrange(wanted, current, volume = {}, fine = NEEDS_25) {
  const slots = Array.from({length: MAX_SLOTS}, (_, i) => ({now: current[i] ?? null, name: null, serving: null}));
  const left = [...wanted];
  const place = (name, slot) => {
    slot.name = name;
    left.splice(left.indexOf(name), 1);
  };
  for (const name of [...left]) {
    const slot = slots.find((s) => !s.name && s.now && bottleKey(s.now.name) === bottleKey(name));
    if (slot) place(name, slot);
  }
  for (const name of [...left]) place(name, slots.find((s) => !s.name));

  // Bigger measure: poured the most, juice before spirit; then free slots;
  // then whatever else can take it. A slot that has it already wins a tie.
  const has50 = (s) => Number(s.now?.serving) === 50;
  const amount = (s) => (volume[s.name] ?? 0) / slots.filter((o) => o.name === s.name).length;
  const big = slots
    .filter((s) => !s.name || !fine.has(s.name))
    .sort((a, b) => Boolean(b.name) - Boolean(a.name) || (a.name ? amount(b) - amount(a) || JUICES.has(b.name) - JUICES.has(a.name) : 0) || has50(b) - has50(a))
    .slice(0, MEASURES[50]);
  // There are two of them and both are somewhere, needed or not.
  for (const s of slots) {
    if (big.length < MEASURES[50] && !big.includes(s) && !NEEDS_25.has(s.name)) big.push(s);
  }
  for (const s of slots) s.serving = big.includes(s) ? 50 : 25;

  const changes = [];
  const bottles = slots.map((s, i) => {
    const name = s.name ?? 'empty';
    if (s.now && s.serving !== Number(s.now.serving)) changes.push(`Slot ${i + 1}: move a ${s.serving} ml measure here`);
    const same = s.now && bottleKey(s.now.name) === bottleKey(name);
    return {name, serving: s.serving, capacity: name === 'empty' ? 0 : same ? Number(s.now.capacity) : packageMl(name)};
  });
  return {bottles, changes};
}

// What to buy for `glasses` drinks, taken as spread evenly over the profile's
// list. `levels` is what the rack holds now: {name: ml}.
// `rack` is the profile's bottles, one name for each slot it takes.
export function shoppingList(drinks, glasses, levels = {}, rack = []) {
  const need = {};
  const byHand = {};
  for (const d of drinks) {
    for (const ing of d.ingredients) {
      const into = ing.manual ? byHand : need;
      into[ing.name] = (into[ing.name] || 0) + (ing.serving * glasses) / drinks.length;
    }
  }
  const bottles = Object.entries(need).map(([name, ml]) => {
    const have = levels[name] || 0;
    const size = packageMl(name);
    // In several slots there has to be a bottle for each.
    const slots = rack.filter((n) => n === name).length;
    const want = slots > 1 ? Math.max(ml, slots * size) : ml;
    return {name, needMl: Math.ceil(ml), haveMl: have, packageMl: size, slots: Math.max(1, slots), buy: Math.max(0, Math.ceil((want - have) / size))};
  });
  const mixers = Object.entries(byHand).map(([name, ml]) => {
    const size = MIXER_ML[name] ?? MIXER_ML.default;
    return {name, needMl: Math.ceil(ml), packageMl: size, buy: Math.ceil(ml / size)};
  });
  const garnishes = GARNISHES.flatMap(({name, match, glasses: each, unit}) => {
    const using = drinks.filter((d) => match.test(d.garnish ?? '')).length;
    return using ? [{name, unit, buy: Math.ceil((glasses * using) / drinks.length / each)}] : [];
  });
  return {glasses, bottles, mixers, garnishes, iceKg: Math.ceil((glasses * 150) / 1000)};
}

// A saved or newly invented profile (ai-profile.js) in the shape of a built-in
// one, with its recipes under ids of their own.
export function customSpec(id, {name, description, bottles, drinks}) {
  const recipes = Object.fromEntries(
    drinks.map(({picture, ...d}, i) => [`${id}-${i + 1}`, {...d, imageUrl: picture}]),
  );
  return {id, name, description, bottles, recipes, custom: true};
}

// Everything the config UI needs to show and take into use a profile.
// `config` is the current one (bottles included), `levels` the device's.
export function profileView(p, config, levels, glasses) {
  const recipes = p.recipes ?? Object.fromEntries(p.drinks.map((id) => [id, DRINKS[id]]));
  // What the profile's drinks need in 25s goes in a 25 ml slot.
  const fine = new Set(NEEDS_25);
  for (const r of Object.values(recipes)) {
    for (const ing of r.ingredients) if (!ing.manual && ing.serving % 50) fine.add(ing.name);
  }
  const shopping = shoppingList(Object.values(recipes), glasses, levels, p.bottles);
  const volume = Object.fromEntries(shopping.bottles.map((b) => [b.name, b.needMl]));
  const {bottles, changes} = arrange(p.bottles, config?.bottles ?? [], volume, fine);
  const available = [...(config?.availableBottles ?? [])];
  for (const name of [...p.bottles, 'empty']) {
    if (!available.some((n) => bottleKey(n) === bottleKey(name))) available.push(name);
  }
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    custom: Boolean(p.custom),
    bottles,
    changes,
    availableBottles: available,
    recipes,
    shopping,
  };
}

export function profilesFor(config, levels, glasses, custom = []) {
  return [...PROFILES, ...custom].map((p) => profileView(p, config, levels, glasses));
}
