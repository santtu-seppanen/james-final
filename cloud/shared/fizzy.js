// The optics hang the bottles upside down, which can't hold carbonation, so
// anything fizzy is always poured into the glass by hand, never by James.
//
// Shared between the Worker and the Pi - plain CommonJS.
var FIZZY = /soda|tonic|sprite|cola|coke|pepsi|fanta|7up|lemonade|ginger ?(ale|beer)|fizz|sparkl|bubbl|limsa|vissy|kupliva|seltzer|mineral water|champagne|shampanja|prosecco|cava|kuohu|energy|lonkero|cider|siideri|beer|olut/i;

function isFizzy(name) {
  return FIZZY.test(String(name));
}

// The recipe's ingredients with the fizzy ones marked manual.
function byHand(ingredients) {
  return (ingredients || []).map(function (ing) {
    return ing && !ing.manual && isFizzy(ing.name) ? Object.assign({}, ing, {manual: true}) : ing;
  });
}

module.exports = {isFizzy: isFizzy, byHand: byHand};
