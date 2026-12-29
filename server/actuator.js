// The linear actuator that carries the glass from its home position to each
// bar optic and back. actuator.py does the stepping; this file checks the
// config, works out how long a pour takes and talks to that process.
var fs = require('fs');
var path = require('path');
var spawn = require('child_process').spawn;

// The committed config, with the Pi's own calibration on top: a file of the
// same name in JAMES_DATA_DIR, which deploys never touch.
function loadConfig(dataDir) {
  var config = JSON.parse(fs.readFileSync(path.join(__dirname, 'actuator_config.json'), 'utf8'));
  if (dataDir) {
    var local = path.join(dataDir, 'actuator_config.json');
    if (fs.existsSync(local)) Object.assign(config, JSON.parse(fs.readFileSync(local, 'utf8')));
  }
  return config;
}

function isNumber(value) {
  return typeof value === 'number' && isFinite(value);
}

// Returns what is wrong with the config, or null.
function configProblem(config, slotCount) {
  var positive = ['stepsPerMm', 'travelMm', 'parkMm', 'speedMmS', 'accelMmS2', 'homeSpeedMmS'];
  for (var i = 0; i < positive.length; i++) {
    if (!isNumber(config[positive[i]]) || config[positive[i]] <= 0) return positive[i] + ' must be a positive number';
  }
  if (!isNumber(config.settleMs) || config.settleMs < 0) return 'settleMs must be a number';
  if (config.useEndSwitch && !isNumber((config.pins || {}).end)) return 'useEndSwitch needs pins.end';
  var positions = config.slotPositionsMm;
  if (!Array.isArray(positions) || positions.length !== slotCount) return 'slotPositionsMm needs ' + slotCount + ' positions';
  for (var s = 0; s < positions.length; s++) {
    if (!isNumber(positions[s]) || positions[s] < 0 || positions[s] > config.travelMm) {
      return 'slotPositionsMm[' + s + '] is not set or is out of range';
    }
  }
  return null;
}

// Where the carriage has to be for each shot glass, or null if the shots
// can't be reached. Glass 0 is the one that lines up like a single glass.
function shotPositions(config, slot, count) {
  if (!isNumber(config.shotSpacingMm)) return null;
  var positions = [];
  for (var k = 0; k < count; k++) {
    var at = config.slotPositionsMm[slot] + k * config.shotSpacingMm;
    if (at < 0 || at > config.travelMm) return null;
    positions.push(at);
  }
  return positions;
}

function moveMs(config, fromMm, toMm) {
  var distance = Math.abs(toMm - fromMm);
  var ramp = (config.speedMmS * config.speedMmS) / config.accelMmS2; // up and down together
  var seconds =
    distance >= ramp
      ? distance / config.speedMmS + config.speedMmS / config.accelMmS2
      : 2 * Math.sqrt(distance / config.accelMmS2);
  return seconds * 1000;
}

function homeMs(config, parked) {
  var seek = parked ? config.parkMm : config.travelMm;
  return (seek / config.homeSpeedMmS + 40 / config.homeSpeedMmS) * 1000;
}

// The whole trip in ms, rounded up: the screen must not say "done" while the
// glass is still moving. stops: [{positionMm}]; stopTimes: how long each one pours.
function estimateMs(config, stops, stopTimes, parked) {
  var at = config.parkMm;
  var moving = homeMs(config, parked);
  var still = 0;
  stops.forEach(function (stop, i) {
    moving += moveMs(config, at, stop.positionMm);
    still += config.settleMs + stopTimes[i];
    at = stop.positionMm;
  });
  moving += moveMs(config, at, config.parkMm);
  return Math.ceil(moving * 1.15 + still + 1000);
}

// Sends commands to actuator.py one at a time.
function createDriver(options) {
  var start =
    options.start ||
    function () {
      return spawn('python3', ['-u', path.join(__dirname, 'actuator.py')], {
        env: Object.assign({}, process.env, {JAMES_DATA_DIR: options.dataDir || ''}),
        stdio: ['pipe', 'pipe', 'inherit'],
      });
    };
  var child = null;
  var waiting = null;

  function settle(error, value) {
    if (!waiting) return;
    var w = waiting;
    waiting = null;
    clearTimeout(w.timer);
    if (error) w.reject(error);
    else w.resolve(value);
  }

  function ensureChild() {
    if (child) return;
    var mine = start();
    var buffer = '';
    child = mine;
    function gone(why) {
      if (child !== mine) return;
      child = null;
      settle(new Error('Actuator: ' + why));
    }
    mine.stdout.on('data', function (chunk) {
      if (child !== mine) return;
      buffer += chunk;
      var lines = buffer.split('\n');
      buffer = lines.pop();
      lines.forEach(function (line) {
        if (line.indexOf('ok ') === 0) settle(null, Number(line.slice(3)));
        else if (line.indexOf('error ') === 0) settle(new Error('Actuator: ' + line.slice(6)));
      });
    });
    mine.stdin.on('error', function () {});
    mine.on('error', function (e) {
      gone(e.message);
    });
    mine.on('exit', function () {
      gone('driver stopped');
    });
  }

  function send(command, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (waiting) return reject(new Error('Actuator: busy'));
      waiting = {resolve: resolve, reject: reject};
      waiting.timer = setTimeout(function () {
        var stuck = child;
        settle(new Error('Actuator: no answer'));
        child = null;
        if (stuck) stuck.kill(); // SIGTERM: it stops and turns the motor off
      }, timeoutMs);
      ensureChild();
      if (child) child.stdin.write(command + '\n');
    });
  }

  // Stops the motor at once, also in the middle of a move.
  function stop() {
    if (child) child.stdin.write('stop\n');
  }

  return {send: send, stop: stop};
}

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

// Home, visit every stop, pour there, come back. dose(stop, openMs) opens and
// closes the optic and resolves when it has stopped dripping: the glass never
// moves before that,
// and nothing is poured unless the driver has confirmed the position.
async function runTrip(options) {
  var config = options.config;
  var driver = options.driver;
  var wait = options.sleep || sleep;
  var limit = homeMs(config, false) * 1.5 + 15000;
  try {
    await driver.send('home', limit);
    for (var i = 0; i < options.stops.length; i++) {
      var stop = options.stops[i];
      await driver.send('move ' + stop.positionMm, limit);
      await wait(config.settleMs);
      for (var d = 0; d < stop.doses.length; d++) await options.dose(stop, stop.doses[d]);
    }
    await driver.send('move ' + config.parkMm, limit);
  } catch (e) {
    await driver.send('release', 5000).catch(function () {});
    throw e;
  }
  await driver.send('release', 5000);
}

module.exports = {
  loadConfig: loadConfig,
  configProblem: configProblem,
  shotPositions: shotPositions,
  moveMs: moveMs,
  estimateMs: estimateMs,
  createDriver: createDriver,
  runTrip: runTrip,
};
