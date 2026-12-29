// The order and timing of a drink pour: one ingredient at a time, spirits
// first and the juices on top, so the lighter mixer ends up mixing the spirit
// as it goes in. Fizzy mixers (manual) aren't poured by the machine at all.
//
// Timing only - no servos, no timers - so it can be tested on its own.
var SPIRIT = /^(vodka|gin|rum|whisk(e)?y|tequila|jaloviina|bols|carillo|brandy|cognac|vermouth|liqueur|campari|aperol)\b/i;

function isSpirit(name) {
  return SPIRIT.test(String(name).trim());
}

// Spirits first, everything else after; the recipe's own order is kept
// inside each group.
function pourOrder(ingredients) {
  var spirits = ingredients.filter(function (ing) {
    return isSpirit(ing.name);
  });
  var rest = ingredients.filter(function (ing) {
    return !isSpirit(ing.name);
  });
  return spirits.concat(rest);
}

function sameBottle(bottleName, ingredientName) {
  return String(bottleName).replace(/\s+/g, '').toUpperCase() === String(ingredientName).replace(/\s+/g, '').toUpperCase();
}

// The same bottle may be in several slots. Returns [{slot, ml}] that add up to
// `ml`, or null if they can't give that. One slot does it all if it can;
// otherwise they share it, in whole servings. A 50 ml measure can't give 25
// (the other way round just pours twice).
function sources(name, ml, bottles) {
  var mine = [];
  (bottles || []).forEach(function (bottle, slot) {
    if (sameBottle(bottle.name, name)) mine.push({slot: slot, left: Number(bottle.capacity), unit: Number(bottle.serving)});
  });
  // (An odd amount, only ever a mixer's, is poured as near as the optic goes.)
  var enough = mine.filter(function (m) {
    return !(ml > m.left) && (ml % 25 !== 0 || ml % m.unit === 0);
  });
  // The bigger measure is quicker; 25s are the fallback for a 50 ml amount.
  var bigFirst = function (a, b) {
    return b.unit - a.unit || a.slot - b.slot;
  };
  if (enough.length) return [{slot: enough.sort(bigFirst)[0].slot, ml: ml}];
  var parts = [];
  var remaining = ml;
  // Bigger measures first, so that what is left over fits a smaller one.
  mine.sort(bigFirst);
  mine.forEach(function (m) {
    var take = Math.floor(Math.min(remaining, m.left) / m.unit) * m.unit;
    if (take > 0) {
      parts.push({slot: m.slot, ml: take});
      remaining -= take;
    }
  });
  return remaining > 0 ? null : parts;
}

// Returns {steps: [{slot, pours, startSlot}], totalSlots}. A "slot" is one
// pour time; ingredient k starts when the one before it has finished, so no
// two bottles are ever open at once.
function planPour(ingredients, bottles) {
  var steps = [];
  var cursor = 0;
  pourOrder(ingredients).forEach(function (ing) {
    if (ing.manual) return;
    (sources(ing.name, Number(ing.serving), bottles) || []).forEach(function (part) {
      var pours = part.ml / bottles[part.slot].serving;
      steps.push({slot: part.slot, pours: pours, startSlot: cursor});
      cursor += Math.ceil(pours);
    });
  });
  return {steps: steps, totalSlots: Math.max(cursor, 1)};
}

// Whether the measures in the rack can give these amounts, whatever is left in
// the bottles (the kiosk watches that itself).
function measurable(ingredients, bottles) {
  return (ingredients || []).every(function (ing) {
    if (ing.manual) return true;
    var full = (bottles || []).map(function (b) {
      return {name: b.name, serving: b.serving, capacity: Infinity};
    });
    return sources(ing.name, Number(ing.serving), full) !== null;
  });
}

// Why this can't be poured with these bottles, or null. The words are looked
// for in ui/src/pourError.ts.
function pourProblem(ingredients, bottles) {
  var poured = (ingredients || []).filter(function (ing) {
    return !ing.manual;
  });
  if (poured.length === 0) return 'Nothing here for the machine to pour';
  for (var i = 0; i < poured.length; i++) {
    var ing = poured[i];
    var loaded = (bottles || []).some(function (b) {
      return sameBottle(b.name, ing.name);
    });
    if (!loaded) return 'Unknown bottle: ' + ing.name;
    if (!(Number(ing.serving) > 0)) return ing.name + ': serving must be positive';
    if (!sources(ing.name, Number(ing.serving), bottles)) return ing.name + ': not enough left';
  }
  return null;
}

module.exports = {sameBottle: sameBottle, pourProblem: pourProblem, isSpirit: isSpirit, pourOrder: pourOrder, planPour: planPour, measurable: measurable};
