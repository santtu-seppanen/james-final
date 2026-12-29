// The drink server: serves the kiosk page, pours drinks and saves what is
// left. See README.md for how the parts fit together.
const path = require('path');
// Before anything below reads process.env.
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (e) {
  // No .env (local dev): everything has a default.
}

const {exec} = require('child_process');
const express = require('express');
const os = require('os');
const fs = require('fs');
const actuatorModule = require('./actuator');
const {inRack} = require('../cloud/shared/fizzy');
const ai = require('./ai');
const gpio = require('./gpio');
const levels = require('./levels');
const {localOnly} = require('./local-only');
const {createPourer, Stopped, OPEN_MS, BIG_OPEN_MS} = require('./pourer');
const {watchNetwork} = require('./network');
const pourOrder = require('./pourOrder');
const servoPins = Object.values(require('./servos_config.json'));
const servos = require('./servos').createServos();
const shots = require('./shots');
const {createStats} = require('./stats');
const statusLeds = require('./status-leds');
const store = require('./store');
const live = require('./live').createLive();

// Bottle levels, recipes and statistics live outside the checkout when
// JAMES_DATA_DIR is set, so a deploy can't touch them.
const DATA_DIR = process.env.JAMES_DATA_DIR ? path.resolve(process.env.JAMES_DATA_DIR) : __dirname;
const inData = (name) => path.join(DATA_DIR, name);
const BOTTLES = inData('bottles_config.json');
const RECIPES = inData('recipes_config.json');
const PENDING = inData('pending_recipes.json');

// A new data directory starts from the lists in the repo.
if (DATA_DIR !== __dirname) {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  ['bottles_config.json', 'recipes_config.json', 'available_bottles_config.json'].forEach((name) => {
    if (!fs.existsSync(inData(name))) fs.copyFileSync(path.join(__dirname, name), inData(name));
  });
}

// ---- Bottles and drinks ----

let bottles = [];
let recipes = {};

// Read again whenever cloud-sync.js or a dose has changed them. A file that
// can't be read leaves the last good one in use.
function load() {
  const b = store.readJson(BOTTLES, null);
  const r = store.readJson(RECIPES, null);
  if (Array.isArray(b)) bottles = b;
  // Fizzy mixers are by hand unless their bottle is in the rack.
  if (r && typeof r === 'object') {
    recipes = Object.fromEntries(Object.entries(r).map(([id, recipe]) => [id, {...recipe, ingredients: inRack(recipe.ingredients, bottles)}]));
  }
}

// What the kiosk shows: the drinks whose bottles are all loaded. (It hides
// the ones that have run dry by itself, from the levels.)
function menu() {
  const loaded = (ing) => ing.manual || bottles.some((b) => pourOrder.sameBottle(b.name, ing.name));
  const drinks = Object.entries(recipes)
    .filter(([, recipe]) => recipe.ingredients.every(loaded) && pourOrder.measurable(recipe.ingredients, bottles))
    .map(([id, {friendlyname, ingredients, imageUrl, garnish, color}]) => ({name: id, friendlyname, ingredients, imageUrl, garnish, color}));
  return {drinks, bottles, online: network.isOnline()};
}

// The kiosk shows a mark while there is no internet.
const cloudHost = process.env.JAMES_CLOUD_URL ? new URL(process.env.JAMES_CLOUD_URL).hostname : '1.1.1.1';
const network = watchNetwork(cloudHost, (online) => {
  console.log(online ? 'Internet connection' : 'No internet connection');
  live.emit({online});
});

function reload() {
  load();
  live.emit(menu());
}
load();
fs.watchFile(BOTTLES, {interval: 1000}, reload);
fs.watchFile(RECIPES, {interval: 1000}, reload);

// ---- Pouring ----

// Odd slots are mounted the other way round. Pulse lengths in microseconds.
// The arm is lifted 33 degrees (1.9 cm at the trigger, found by pouring water
// from slot 0) and stays there for the whole pour: easing off closes too soon.
const PULSES = [
  {open: 1665, hold: 1665, close: 1300},
  {open: 1135, hold: 1135, close: 1500},
];
// Fine tuning in degrees for each slot, for arms that don't sit quite level:
// an arm goes on its spline only in steps of some 14 degrees.
const TRIM_DEG = [21, -12, 26, -28, 15, -19];
// How long an arm takes to turn, speeding up and slowing down; a slot not here
// turns at full speed. On trial: servo 6, which swings.
const EASE_MS = {5: 200};
// An open arm is powered until it is closed.
const turn = (what) => (slot) =>
  servos.move(servoPins[slot], PULSES[slot % 2][what] + Math.round(((TRIM_DEG[slot] || 0) * 2000) / 180), what !== 'close', EASE_MS[slot]);

const actuatorDataDir = process.env.JAMES_DATA_DIR ? DATA_DIR : '';
const actuator = actuatorModule.loadConfig(actuatorDataDir);
const stats = createStats(DATA_DIR);
let poured = []; // [{name, ml}] in the pour going on
let lastPourError = null; // cleared by the next pour that works

const pourer = createPourer({
  slotCount: servoPins.length,
  openServo: turn('open'),
  holdServo: turn('hold'),
  closeServo: turn('close'),
  carriage: actuator.enabled ? {config: actuator, driver: actuatorModule.createDriver({dataDir: actuatorDataDir})} : null,
  // Without the carriage nothing moves the shot glasses, unless JAMES_BELT_CMD
  // in .env is a shell command that does; JAMES_BELT_MS is how long it takes.
  advanceBelt: () => process.env.JAMES_BELT_CMD && exec(process.env.JAMES_BELT_CMD),
  beltMs: Number(process.env.JAMES_BELT_MS) || 3000,
  onDose: (stop, dose) => {
    console.log(`Pouring ${dose.ml} ml of ${stop.bottle} from slot ${stop.slot}`);
    bottles = levels.takeDose(BOTTLES, stop.slot, stop.bottle, dose.ml, bottles);
    poured.push({name: stop.bottle, ml: dose.ml});
  },
  onChange: (open) => live.emit({servos: open, bottles}),
});

// Doses of one serving; a part of one is held open for a shorter time.
function dosesFor(pours, servingMl) {
  const doses = [];
  for (let left = pours; left > 0; left--) {
    const share = Math.min(left, 1);
    doses.push({openMs: share * (servingMl > 25 ? BIG_OPEN_MS : OPEN_MS), ml: share * servingMl});
  }
  return doses;
}

// Starts pouring and answers the kiosk, which counts down pourTime by itself.
function start(res, drink, plan) {
  const pourTime = pourer.estimateMs(plan);
  console.log(`${drink.name}: ${Math.round(pourTime / 1000)} s`);
  poured = [];
  light(1);
  pourer
    .pour(plan)
    .then(() => (lastPourError = null))
    .catch((err) => {
      console.log('Pour stopped: ' + err.message);
      if (!(err instanceof Stopped)) lastPourError = err.message;
      live.emit({pourError: err.message});
    })
    .finally(() => {
      light(0);
      stats.add(drink, poured);
    });
  res.json({success: true, pourTime});
}

function refuse(res, error) {
  console.log('Refused: ' + error);
  res.status(409).json({success: false, pourTime: 0, error});
}

// Why nothing can be poured right now, or null.
function machineProblem() {
  if (pourer.busy()) return 'James is still pouring';
  const problem = actuator.enabled && actuatorModule.configProblem(actuator, servoPins.length);
  if (!problem) return null;
  console.log('actuator_config.json: ' + problem);
  return "The glass carriage isn't set up yet";
}

// Why these slots can't be opened, or null. JAMES_NO_SERVOS=1 pours without any
// (tests, and trying things out on another computer).
function servoProblem(slots) {
  const problem = !process.env.JAMES_NO_SERVOS && servos.problem(slots.map((slot) => servoPins[slot]));
  if (!problem) return null;
  console.log(problem);
  return "A bottle's servo isn't working";
}

// ---- Requests ----

const app = express();
app.use(localOnly);
app.use(express.json());
app.use(
  express.static(path.join(__dirname, '..', 'ui', 'build'), {
    setHeaders: (res, file) => {
      // Names under assets/ change with the content, so they never go stale.
      if (file.includes(path.sep + 'assets' + path.sep)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }),
);

const connectScreen = live.connect(menu);
let screenSeen = false;
app.get('/api/events', (req, res) => {
  if (!screenSeen) console.log(`Screen ready ${Math.round(os.uptime())} s after power-on`);
  screenSeen = true;
  connectScreen(req, res);
});

// The commit this is, written by the build. The page reloads itself when it
// differs from its own; deploy.sh waits while pouring is true, kiosk.sh and
// james-sync.service look at how many screens have loaded the page.
app.get('/api/version', (req, res) => {
  let version = 'unknown';
  try {
    version = fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim();
  } catch (e) {
    // local dev
  }
  res.json({version, pouring: pourer.busy(), screens: live.count()});
});

// {drink: id}
app.post('/drinkme', (req, res) => {
  const id = req.body && req.body.drink;
  const recipe = Object.hasOwn(recipes, id) ? recipes[id] : null;
  if (!recipe) return refuse(res, 'That drink is no longer on the menu');
  const problem = machineProblem() || pourOrder.pourProblem(recipe.ingredients, bottles);
  if (problem) return refuse(res, problem);
  const stops = pourOrder.planPour(recipe.ingredients, bottles).steps.map(({slot, pours}) => ({
    slot,
    bottle: bottles[slot].name,
    positionMm: actuator.slotPositionsMm[slot],
    doses: dosesFor(pours, Number(bottles[slot].serving)),
  }));
  const broken = servoProblem(stops.map((stop) => stop.slot));
  if (broken) return refuse(res, broken);
  start(res, {id, name: recipe.friendlyname}, {stops});
});

// Shot mode, {bottle: "vodka"}: five shot glasses, one dose in each.
app.post('/shots', (req, res) => {
  const wanted = String((req.body && req.body.bottle) || '');
  const find = (count) => shots.shotBottles(bottles, count).find((c) => pourOrder.sameBottle(c.bottle.name, wanted));
  if (!find(1)) return refuse(res, 'Unknown bottle: ' + wanted);
  const choice = find(shots.SHOT_COUNT);
  if (!choice) return refuse(res, wanted + ': not enough left');
  const problem = machineProblem();
  if (problem) return refuse(res, problem);
  const {slot, bottle} = choice;
  const broken = servoProblem([slot]);
  if (broken) return refuse(res, broken);
  const positions = actuator.enabled
    ? actuatorModule.shotPositions(actuator, slot, shots.SHOT_COUNT)
    : new Array(shots.SHOT_COUNT).fill(null);
  if (!positions) return refuse(res, "Shot mode isn't set up for this bottle");
  const doses = dosesFor(1, Number(bottle.serving));
  start(res, {name: `${shots.SHOT_COUNT} × ${bottle.name}`}, {
    belt: true,
    stops: positions.map((positionMm) => ({slot, bottle: bottle.name, positionMm, doses})),
  });
});

app.post('/api/stop', (req, res) => res.json({stopped: pourer.stop()}));

app.post('/api/shutdown', (req, res) => {
  if (pourer.busy()) return res.status(409).json({error: 'James is still pouring'});
  console.log('Shutting down');
  exec('sudo -n systemctl poweroff', (err) => {
    if (!err) return res.json({success: true});
    console.log('Could not shut down: ' + err);
    res.status(500).json({error: 'Could not shut down'});
  });
});

app.post('/api/generate-drink', (req, res) => {
  ai.generateDrink(bottles, Object.values(recipes).map((r) => r.friendlyname))
    .then((recipe) => res.json(recipe))
    .catch((err) => {
      console.log('AI drink failed: ' + err.message);
      res.status(502).json({error: err.message});
    });
});

app.post('/api/save-recipe', (req, res) => {
  const {name, recipe} = req.body || {};
  if (!name || !recipe || !Array.isArray(recipe.ingredients)) {
    return res.status(400).json({error: 'name and recipe.ingredients are required'});
  }
  const id = String(Date.now());
  const drink = {
    friendlyname: name,
    ingredients: recipe.ingredients,
    imageUrl: recipe.imageUrl || 'drink',
    garnish: recipe.garnish,
    color: recipe.color,
  };
  // The cloud's list overwrites ours when it changes: queue this drink first,
  // so that cloud-sync.js sends it up and keeps it until then.
  store.writeJson(PENDING, {...store.readJson(PENDING, {}), [id]: drink});
  store.writeJson(RECIPES, {...store.readJson(RECIPES, recipes), [id]: drink});
  reload();
  res.json({id, friendlyname: name});
});

// ---- The machine ----

// The light on the glass. A pin just taken into use needs a moment.
function light(on, isRetry) {
  try {
    gpio.write(0, on);
  } catch (e) {
    if (!isRetry) setTimeout(() => light(on, true), 300);
  }
}
light(0);

// The start position is closed. One at a time, so they don't all draw current at
// once.
servoPins.forEach((pin, slot) => {
  setTimeout(() => pourer.busy() || turn('close')(slot), 1000 * slot);
});

// What the green and red LEDs show.
const leds = statusLeds.start(() => ({
  pouring: pourer.busy(),
  fault:
    lastPourError ||
    servos.problem(servoPins) ||
    (actuator.enabled && actuatorModule.configProblem(actuator, servoPins.length)) ||
    null,
}));

// A restart or a shutdown in the middle of a pour: close the optic first and
// give the servo time to turn.
['SIGTERM', 'SIGINT'].forEach((signal) =>
  process.on(signal, () => {
    const wasPouring = pourer.stop('James was switched off');
    setTimeout(
      () => {
        leds.stop();
        light(0);
        servos.releaseAll();
        process.exit(0);
      },
      wasPouring ? 1000 : 0,
    );
  }),
);

process.on('uncaughtException', (err) => console.log('WARNING: ' + ((err && err.stack) || err)));

const PORT = Number(process.env.PORT) || 8000;
app.listen(PORT, () => console.log('listening on *:' + PORT));
