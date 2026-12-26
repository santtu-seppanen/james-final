// Shot mode ("5 viinaa"): five shot glasses, filled one at a time from a
// single bottle.
var SHOT_COUNT = 5;

// Bottles that can be poured as shots: a single 25 ml serving each, loaded,
// and with enough left for all the glasses. Returns [{slot, bottle}].
function shotBottles(bottles, count) {
  var list = [];
  (bottles || []).forEach(function (bottle, slot) {
    var serving = Number(bottle.serving);
    var capacity = Number(bottle.capacity);
    if (serving !== 25) return;
    if (String(bottle.name).toLowerCase() === 'empty') return;
    if (!(capacity >= serving * (count || SHOT_COUNT))) return;
    list.push({slot: slot, bottle: bottle});
  });
  return list;
}

module.exports = {SHOT_COUNT: SHOT_COUNT, shotBottles: shotBottles};
