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

// Which slot gets what. The pour size is that of the optic in the slot, so it
// stays where it is unless a bottle can't do without another. A bottle already
// in the rack keeps its slot.
export function arrange(wanted, current) {
  const slots = Array.from({length: MAX_SLOTS}, (_, i) => ({
    now: current[i] ?? null,
    serving: Number(current[i]?.serving) || 50,
    name: null,
  }));
  const left = [...wanted];
  const place = (name, slot) => {
    slot.name = name;
    left.splice(left.indexOf(name), 1);
  };
  const fits = (name, slot) => !NEEDS_25.has(name) || slot.serving === 25;
  for (const name of [...left]) {
    const slot = slots.find((s) => !s.name && s.now && bottleKey(s.now.name) === bottleKey(name) && fits(name, s));
    if (slot) place(name, slot);
  }
  // The fussy ones first, then juices to the big pour and spirits to the small.
  const rank = (name) => (NEEDS_25.has(name) ? 0 : JUICES.has(name) ? 1 : 2);
  for (const name of [...left].sort((a, b) => rank(a) - rank(b))) {
    const free = slots.filter((s) => !s.name);
    if (!free.length) break;
    const want = NEEDS_25.has(name) || !JUICES.has(name) ? 25 : 50;
    place(name, free.find((s) => s.serving === want) ?? free[0]);
  }

  const changes = [];
  const bottles = slots.map((s, i) => {
    const name = s.name ?? 'empty';
    const serving = NEEDS_25.has(name) ? 25 : s.serving;
    if (s.now && serving !== Number(s.now.serving)) changes.push(`Slot ${i + 1}: fit a ${serving} ml pourer for ${name}`);
    const same = s.now && bottleKey(s.now.name) === bottleKey(name);
    return {name, serving, capacity: same ? Number(s.now.capacity) : name === 'empty' ? 0 : packageMl(name)};
  });
  return {bottles, changes};
}

// What to buy for `glasses` drinks, taken as spread evenly over the profile's
// list. `levels` is what the rack holds now: {name: ml}.
export function shoppingList(drinks, glasses, levels = {}) {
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
    return {name, needMl: Math.ceil(ml), haveMl: have, packageMl: size, buy: Math.max(0, Math.ceil((ml - have) / size))};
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
  const {bottles, changes} = arrange(p.bottles, config?.bottles ?? []);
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
    shopping: shoppingList(Object.values(recipes), glasses, levels),
  };
}

export function profilesFor(config, levels, glasses, custom = []) {
  return [...PROFILES, ...custom].map((p) => profileView(p, config, levels, glasses));
}
