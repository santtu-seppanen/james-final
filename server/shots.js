// Shot mode ("5 viinaa"): five shot glasses, filled one at a time from a
// single bottle.
var SHOT_COUNT = 5;

// What people drink as shots, by name (lower case, no spaces): spirits, and the
// few liqueurs made for it. Sweet liqueurs, vermouths, juices and any name not
// listed stay out. Same in ui/src/shots.ts.
var SHOTS = /^((white|dark|gold|silver|spiced)?(rum|tequila)|vodka|gin|mezcal|whiske?y|bourbon|scotch|jaloviina|jallu|cognac|brandy|calvados|grappa|cacha[cç]a|pisco|aguardiente|koskenkorva|kossu|viina|a[kq][uv]avit|salmiakki(kossu)?|fernet(branca)?|j[aä]germeister|minttu|sambuca)$/;

function isShotDrink(name) {
  return SHOTS.test(String(name).toLowerCase().replace(/\s+/g, ''));
}

// Bottles that can be poured as shots: a shot drink, a single 25 ml serving each, loaded,
// and with enough left for all the glasses. Returns [{slot, bottle}].
function shotBottles(bottles, count) {
  var list = [];
  (bottles || []).forEach(function (bottle, slot) {
    var serving = Number(bottle.serving);
    var capacity = Number(bottle.capacity);
    if (serving !== 25) return;
    if (String(bottle.name).toLowerCase() === 'empty') return;
    if (!isShotDrink(bottle.name)) return;
    if (!(capacity >= serving * (count || SHOT_COUNT))) return;
    list.push({slot: slot, bottle: bottle});
  });
  return list;
}

module.exports = {SHOT_COUNT: SHOT_COUNT, isShotDrink: isShotDrink, shotBottles: shotBottles};
