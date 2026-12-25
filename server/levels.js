// How much is left in the bottles. cloud-sync.js, a separate process, writes
// the same file, so every dose starts from what is on the disk right now.
var fs = require('fs');

// Takes one serving from a slot and saves it. `name` is the bottle the pour
// was planned with: if the slot has been given another bottle since, that
// one's level is left alone. `fallback` is used if the file can't be read.
// Returns the bottles as they are now.
function takeDose(file, slot, name, fallback) {
  var bottles = fallback;
  try {
    var saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(saved)) bottles = saved;
  } catch (e) {
    console.log('Could not read bottle levels: ' + e);
  }
  var bottle = bottles[slot];
  if (!bottle || bottle.name !== name) return bottles;
  bottle.capacity = Number(bottle.capacity) - Number(bottle.serving);
  try {
    fs.writeFileSync(file + '.dose.tmp', JSON.stringify(bottles));
    fs.renameSync(file + '.dose.tmp', file);
  } catch (e) {
    console.log('Could not save bottle levels: ' + e);
  }
  return bottles;
}

module.exports = {takeDose: takeDose};
