// How much is left in the bottles. cloud-sync.js, a separate process, writes
// the same file, so every dose starts from what is on the disk right now.
const store = require('./store');

// Takes `ml` from a slot and saves it. `name` is the bottle the pour was
// planned with: if the slot has been given another bottle since, that one's
// level is left alone. `fallback` is used if the file can't be read.
// Returns the bottles as they are now.
function takeDose(file, slot, name, ml, fallback) {
  const saved = store.readJson(file, fallback);
  const bottles = Array.isArray(saved) ? saved : fallback;
  const bottle = bottles[slot];
  if (!bottle || bottle.name !== name) return bottles;
  bottle.capacity = Math.max(0, Number(bottle.capacity) - ml);
  try {
    store.writeJson(file, bottles);
  } catch (e) {
    console.log('Could not save bottle levels: ' + e);
  }
  return bottles;
}

module.exports = {takeDose};
