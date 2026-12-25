# James — drink bot

## Layout

- `ui/` — the touchscreen kiosk UI. Vite + Preact + TypeScript, talking to
  `server/` on `localhost:8000`. Replaced the original React Native Web /
  CRA-webpack4 app (kept no native iOS/Android use anyway — this was always
  just a web page in a Chromium kiosk).
- `server/` — Node.js backend that runs on the Pi, drives the servos over
  GPIO (`servoblaster`), and persists bottle/recipe config as JSON files.
- `scripts/deploy.sh` — runs on the Pi via cron. Pulls this repo, and on a
  change: installs the locked backend deps, rebuilds `ui/` into `ui/build` (served
  by the drink server itself) and restarts the `james` service. The kiosk
  page notices the new version and reloads itself from the home screen.
- `scripts/setup-pi.sh` — one-time, idempotent Pi setup: installs
  `scripts/systemd/james.service` (drink server) and `kiosk.service`
  (Chromium via `scripts/kiosk.sh`), both restarted automatically if they
  die, and switches off services the kiosk doesn't use (Apache, Bluetooth,
  CUPS, VNC, ...). Originals are kept as `*.bak-james`.
- `cloud/` — Cloudflare Worker + D1 holding the device's **configuration**
  (bottles, recipes, LED/sound/show settings) as a version history, plus the
  Pi's stats, and serving the config UI. `server/cloud-sync.js` on the Pi
  pulls the current version (ETag-polled) and reports back. See
  `cloud/README.md`.

## How the bot works

1. **UI (`ui/src/App.tsx`)** listens to `GET /api/events` (Server-Sent Events,
   `server/live.js`) for the bottles, the menu and pour progress, and sends
   its requests with plain `fetch` calls (`ui/src/api.ts`).
2. Picking a drink (or generating one with AI, see below) shows
   `PourScreen`; tapping "Serve it!" `POST`s to `/drinkme` on the backend —
   either `{drink: name}` for a saved recipe or `{recipe: {...}}` for an
   ad-hoc one that hasn't been saved yet.
3. **Backend (`server/index.js`)**'s `/drinkme` handler calls `pourDrink()`,
   which figures out how many servo-open cycles each ingredient needs
   (`ingredient.serving / bottle.serving`), staggering them with
   `setTimeout` so bottles don't pour simultaneously (`pourTimeoutMs = 8s`
   per cycle).
4. Each cycle calls `openServo()`, which shells out to `servoblaster`
   (`/dev/servoblaster`) via `child_process.exec` to move the GPIO-driven
   servo that tips a bottle, then closes it again after `openTime`.
   `servos_config.json` maps bottle slot index → GPIO pin (see Wiring).
5. While pouring, the backend sends `servos` events so
   the UI can animate which bottle is currently active, and decrements
   `bottle.capacity` in memory so the UI can warn when a bottle is running low.
6. Bottle/recipe admin screens (PIN-gated in the UI — see security note
   below) call `/getBottles`, `/setBottles`, `/getRecipes`, `/setRecipes`,
   `/getAvailableBottles`, `/setAvailableBottles`, which read/write the
   `*_config.json` files.
7. `metrics.json` (drinks served, alcohol poured) is written on every pour
   and reported to the cloud by `server/cloud-sync.js` — see below.

### Wiring (Raspberry Pi 3 Model B)

| Part | Physical pin | BCM | Driven by |
|---|---|---|---|
| Servo 1 / slot 0 | 29 | 5 | ServoBlaster |
| Servo 2 / slot 1 | 31 | 6 | ServoBlaster |
| Servo 3 / slot 2 | 33 | 13 | ServoBlaster |
| Servo 4 / slot 3 | 35 | 19 | ServoBlaster |
| Servo 5 / slot 4 | 36 | 16 | ServoBlaster |
| Servo 6 / slot 5 | 32 | 12 | ServoBlaster |
| Stepper STEP | 11 | 17 | `server/actuator.py` |
| Stepper DIR | 13 | 27 | `server/actuator.py` |
| Stepper ENABLE | 15 | 22 | `server/actuator.py` |
| Limit switch HOME (NC) | 16 | 23 | `server/actuator.py` |
| Shutdown button, GND | 18, 20 | 24 | `gpio-shutdown` overlay |
| Green LED (ready), GND | 21, 25 | 9 | `server/status-leds.js` |
| Red LED (fault), GND | 37, 39 | 26 | `server/status-leds.js` |
| Display +5 V / GND | 4 / 6 | - | - |
| Common ground | 34 | - | - |
| Limit switch HOME ground | 14 | - | - |

Each LED needs its own series resistor (330 ohm). Green steady = ready, green
blinking = pouring, red = fault: the last pour was cut short, ServoBlaster is
not running or the carriage is on but not calibrated. The reason is in the log
(`journalctl -u james`). Red after a cut-short pour goes out with the next pour
that works, or a restart. Both off = the drink server is not running.

ServoBlaster's default pins overlap the stepper and limit switch pins, so
it must be started with `--p1pins=29,31,33,35,36,32`. `scripts/setup-pi.sh`
sets that from `servos_config.json`; run it again on the Pi whenever the
servo pins change (`deploy.sh` does not do it).

`openServo()` turns odd slots (1, 3, 5) the opposite way from even slots,
so each servo has to be on the slot that matches how it is mounted.

### The glass carriage (linear actuator)

With `"enabled": true` in `server/actuator_config.json` the glass starts from
its home position, visits the optic of each ingredient and comes back.
`server/actuator.js` plans the trip; `server/actuator.py` steps the PiBot
TMC5160 (STEP/DIR/EN, EN active low, logic jumper on 3.3 V). An optic opens
only after the driver has confirmed the position, and the glass waits the full
8 s cycle before it moves on. If anything fails the pour stops, the motor is
let go and the screen says so. Every pour starts by finding the HOME switch.

It is off by default: James then pours without moving the glass, as before.

To calibrate, on the Pi (motor free to move, a hand on the 24 V switch):

1. `sudo systemctl stop james`
2. `cp -n ~/james-final/server/actuator_config.json ~/james-data/` and edit
   the copy. It overrides the committed file and deploys leave it alone.
3. `JAMES_DATA_DIR=~/james-data python3 ~/james-final/server/actuator.py`, then type:
   - `home`: it must go towards the HOME switch. If not, type `stop` and set
     `invertDir` to `true`.
   - `move 100`: measure the real distance from the switch position. New
     `stepsPerMm` = old value x 100 / measured mm. Restart the program.
   - `move <mm>` to each optic; write the positions, in slot order, in
     `slotPositionsMm`.
4. Set `"enabled": true` and `sudo systemctl start james`.

`stepsPerMm` 40 is only a guess (8 microsteps, 40 mm of belt per turn).
There is only a HOME switch, so nothing stops the carriage at the far end:
put it in the middle by hand before the first `home`, and set `travelMm` a
little shorter than the real track. For an END switch (NC to ground) add
`"end": <BCM pin>` to `pins` and set `useEndSwitch` to `true`. `shotSpacingMm` is the distance between shot glasses on the
carriage (negative if they trail the other way); without it shot mode is refused.

### Shutting down

The power button on the home screen asks first, then runs `systemctl
poweroff` through `POST /api/shutdown`, which only answers the Pi itself and
refuses while pouring. The physical button (pins 18 and 20, connects to ground
when pressed) works even if the screen is stuck, but does not wait for a pour
to finish. `setup-pi.sh` turns it on; it needs a reboot. Starting again takes a
power cycle.

### AI-generated drinks

The "✨ Surprise me" button just picks a random drink from the current menu
(client-side, no AI). The "🤖 AI drink" button next to it calls `POST /api/generate-drink`
(`server/ai.js`), which asks Claude (Anthropic API, called directly over
HTTPS — not the official SDK, since the Pi's server runtime predates it,
see below) for a cocktail using only the bottles currently loaded, in
multiples of each bottle's own pour size. The response is validated
server-side (`validateRecipe`, unit-tested in `server/ai.test.js`) before
it's handed back, and again when it's actually poured — an AI recipe is
never trusted blindly. After pouring, the UI prompts for a name and
`POST /api/save-recipe` adds it to the permanent menu.

### Live-state vs. code

`bottles_config.json`, `recipes_config.json`, `available_bottles_config.json`
and `metrics.json` are **runtime state**, not code — they change on every
pour and every admin edit. `server/index.js` resolves them via
`JAMES_DATA_DIR` (see `server/.env.example`): set on the Pi, they live
outside this git checkout entirely, so `scripts/deploy.sh`'s `git reset
--hard` can never clobber live bottle levels or a recipe someone just
saved. Unset (local dev), they sit next to `index.js` as committed, for a
quick start.

### Runtime versions, deliberately mismatched

The Pi's system Node is v10 (Raspbian Buster) — `server/*.js` is written in
Node 10-compatible syntax on purpose (no optional chaining, no global
`fetch`, `node-fetch@2` pinned). Vite needs Node 18+, so `scripts/deploy.sh`
builds `ui/` under a separate Node 18 installed via `nvm` (see its header
comment), while the backend keeps running on system Node. Don't "clean up"
by bumping a dependency past what the Pi's actual runtime supports without
checking `node -v` there first.

### Auto-deploy and knowing when to reload

`scripts/deploy.sh` on a 5-minute cron pulls this repo and redeploys on any
change. Since a backend restart doesn't make an already-open kiosk tab
reload itself, the UI polls `GET /api/version` (`VersionBanner.tsx`) against
its own build-time SHA (`__APP_VERSION__`, set by the deploy script) and
shows a reload prompt when they drift apart.

### Security notes

- The admin PIN is checked **client-side only**, inside the bundle — it
  deters casual taps on a kiosk touchscreen, it is not real auth. Read from
  `VITE_ADMIN_PIN` (see `ui/.env.example`), not hardcoded.
- `ANTHROPIC_API_KEY`, `JAMES_CLOUD_DEVICE_TOKEN`, etc. live in `server/.env`,
  never in git (see `server/.env.example`).

## Cloud config (`cloud/`)

```
config UI (cloud/public, admin token)
   --PUT /api/admin/config--> Worker + D1: config_versions (v1, v2, ..., ETag)
Pi (server/cloud-sync.js, cron ~1/min, device token)
   --GET /api/device/config (If-None-Match)--> 304 | new version
        validate with cloud/shared/config-validate.js, then write
        bottles/recipes/available_bottles/settings .json in JAMES_DATA_DIR
   --POST /api/device/stats--> uptime, levels, pours, errors, applied version
```

The cloud is the source of truth for bottles, available bottles, recipes
and `settings.json` (LED/sound/show; schema in
`cloud/shared/settings-schema.js`). Live fill levels stay on the Pi. If the
Worker is unreachable the last applied files stay in place and nothing
about pouring changes — the sync client is a separate process from
`index.js`. Local edits on the kiosk are reported back
and can be pulled into a new version with "Use device state as draft" in
the UI; they are overwritten by the next published version otherwise.
