// Shot mode ("5 viinaa"): five shot glasses, filled one at a time from a
// single bottle.
var SHOT_COUNT = 5;

// What isn't alcohol, by name (lower case, no spaces). Listed this way round
// because there are far more liqueurs than juices. Same in ui/src/shots.ts.
var SOFT = /juice|mehu|syrup|siirappi|cordial|soda|lemonade|tonic|water|energy|grenadine|orgeat|gingerbeer|gingerale|^(coke|cola|sprite|cranberry|orange|lemon|lime|pineapple|apple|milk|coffee|espresso)$/;

function isAlcohol(name) {
  return !SOFT.test(String(name).toLowerCase().replace(/\s+/g, ''));
}

// Bottles that can be poured as shots: alcohol, a single 25 ml serving each, loaded,
// and with enough left for all the glasses. Returns [{slot, bottle}].
function shotBottles(bottles, count) {
  var list = [];
  (bottles || []).forEach(function (bottle, slot) {
    var serving = Number(bottle.serving);
    var capacity = Number(bottle.capacity);
    if (serving !== 25) return;
    if (String(bottle.name).toLowerCase() === 'empty') return;
    if (!isAlcohol(bottle.name)) return;
    if (!(capacity >= serving * (count || SHOT_COUNT))) return;
    list.push({slot: slot, bottle: bottle});
  });
  return list;
}

module.exports = {SHOT_COUNT: SHOT_COUNT, isAlcohol: isAlcohol, shotBottles: shotBottles};
