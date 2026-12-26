// The Pi has no clock of its own: switched on without a network it goes on
// from when it was last on, maybe weeks ago. So a pour also notes how long the
// Pi had been up, and its real time is worked out once the network has told it.
const fs = require('fs');
const os = require('os');

let boot;
function bootId() {
  if (boot === undefined) {
    try {
      boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    } catch (e) {
      boot = null; // not Linux: the clock can be trusted
    }
  }
  return boot;
}

function isSet() {
  return bootId() === null || fs.existsSync('/run/systemd/timesync/synchronized');
}

// What to write down with an event that happens now.
function stamp() {
  return isSet() ? {} : {boot: bootId(), up: Math.round(os.uptime())};
}

// The real time of an event with such a stamp; null while it can't be told yet.
function timeOf(event, clock) {
  const c = clock || {bootId, isSet, uptime: os.uptime, now: Date.now};
  if (!event.boot || event.boot !== c.bootId()) return event.ts;
  if (!c.isSet()) return null;
  return new Date(c.now() - (c.uptime() - event.up) * 1000).toISOString();
}

module.exports = {stamp, timeOf};
