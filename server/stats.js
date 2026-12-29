// What has been poured. Every pour is a line in pours.jsonl, which
// cloud-sync.js sends on; metrics.json has the running totals.
const fs = require('fs');
const path = require('path');
const clock = require('./clock');
const store = require('./store');
const {isSpirit} = require('./pourOrder');

function createStats(dataDir) {
  const metricsFile = path.join(dataDir, 'metrics.json');
  const poursFile = path.join(dataDir, 'pours.jsonl');
  const old = store.readJson(metricsFile, null) || {};
  const totals = {
    drinksServed: Number(old.drinksServed) || 0,
    alcoholServedMl: Number(old.alcoholServedMl) || 0,
  };

  // poured: [{name, ml}] - what really went into the glass.
  function add(drink, poured, now) {
    const ingredients = [];
    poured.forEach((p) => {
      const same = ingredients.find((i) => i.name === p.name);
      if (same) same.serving += p.ml;
      else ingredients.push({name: p.name, serving: p.ml});
    });
    if (ingredients.length === 0) return;
    const alcoholMl = ingredients.filter((i) => isSpirit(i.name)).reduce((sum, i) => sum + i.serving, 0);
    totals.drinksServed += 1;
    totals.alcoholServedMl += alcoholMl;
    try {
      const line = {ts: (now || new Date()).toISOString(), recipeId: drink.id || null, friendlyname: drink.name, ingredients, alcoholMl, ...clock.stamp()};
      fs.appendFileSync(poursFile, JSON.stringify(line) + '\n');
      store.writeJson(metricsFile, totals);
    } catch (e) {
      console.log('Could not save the pour: ' + e);
    }
  }

  return {add, totals};
}

module.exports = {createStats};
