// Two LEDs that tell from across the room how James is doing:
//   green steady   ready
//   green blinking pouring
//   red steady     something is wrong (green is off)
//   both off       the drink server isn't running
var gpioWrite = require('./gpio').write;

var READY_GPIO = 9; // green, physical pin 21
var FAULT_GPIO = 26; // red, physical pin 37
var TICK_MS = 500;

// status: {pouring: bool, fault: string|null}; tick alternates for the blink.
function ledsFor(status, tick) {
  if (status.fault) return {ready: 0, fault: 1};
  return {ready: status.pouring && tick % 2 ? 0 : 1, fault: 0};
}

function start(getStatus, options) {
  var writePin = (options && options.write) || gpioWrite;
  var shown = {};
  var tick = 0;
  var lastFault = null;

  // Setting up a pin can fail at first (see gpio.js): tried again next tick.
  function write(gpio, value) {
    if (shown[gpio] === value) return;
    try {
      writePin(gpio, value);
      shown[gpio] = value;
    } catch (e) {
      // Not a Pi, or not ready yet.
    }
  }

  function update() {
    var status = getStatus();
    if (status.fault !== lastFault) {
      console.log(status.fault ? 'Fault: ' + status.fault : 'Fault cleared');
      lastFault = status.fault;
    }
    var leds = ledsFor(status, tick++);
    write(READY_GPIO, leds.ready);
    write(FAULT_GPIO, leds.fault);
  }

  update();
  var timer = setInterval(update, TICK_MS);
  return {
    update: update,
    stop: function () {
      clearInterval(timer);
      write(READY_GPIO, 0);
      write(FAULT_GPIO, 0);
    },
  };
}

module.exports = {ledsFor: ledsFor, start: start};
