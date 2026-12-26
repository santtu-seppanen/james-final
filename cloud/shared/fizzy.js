// The optics hang the bottles upside down, which holds carbonation badly, so
// anything fizzy is poured into the glass by hand - unless someone has put that
// bottle in the rack anyway (the config UI asks them to confirm it).
//
// Shared between the Worker and the Pi - plain CommonJS.
var FIZZY = /soda|tonic|sprite|cola|coke|pepsi|fanta|7up|lemonade|ginger ?(ale|beer)|fizz|sparkl|bubbl|limsa|vissy|kupliva|seltzer|mineral water|champagne|shampanja|prosecco|cava|kuohu|energy|lonkero|cider|siideri|beer|olut/i;

function isFizzy(name) {
  return FIZZY.test(String(name));
}

function key(name) {
  return String(name).replace(/\s+/g, '').toUpperCase();
}

// The recipe's ingredients as they are poured with these bottles: a fizzy one
// comes from James if its bottle is in the rack, and by hand if not.
function inRack(ingredients, bottles) {
  var loaded = {};
  (bottles || []).forEach(function (b) {
    if (b) loaded[key(b.name)] = true;
  });
  return (ingredients || []).map(function (ing) {
    if (!ing || !isFizzy(ing.name)) return ing;
    var out = Object.assign({}, ing);
    if (loaded[key(ing.name)]) delete out.manual;
    else out.manual = true;
    return out;
  });
}

module.exports = {isFizzy: isFizzy, inRack: inRack, source: FIZZY.source};
