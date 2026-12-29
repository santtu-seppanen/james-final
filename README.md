# James — drink bot

## Layout

- `ui/` — the touchscreen kiosk UI. Vite + Preact + TypeScript, talking to
  `server/` on `localhost:8000`. Replaced the original React Native Web /
  CRA-webpack4 app (kept no native iOS/Android use anyway — this was always
  just a web page in a kiosk).
- `server/` — Node.js backend that runs on the Pi, drives the servos over
  GPIO (`server/servos.js`), and persists bottle/recipe config as JSON files.
- `scripts/deploy.sh` — runs on the Pi via cron. Follows the `live` branch,
  where `.github/workflows/james.yml` puts every version of `main` that has
  passed its tests, built and with its dependencies, and restarts James when
  nobody is pouring. The Pi itself never builds or installs anything.
- `scripts/setup-pi.sh` — turns a plain Raspberry Pi OS Lite (Trixie, 32-bit)
  into James and can be run again at any time: packages, Node 22, pins in
  `/boot/firmware/config.txt`, cron, and the `james` (drink server) and
  `kiosk` (WPE WebKit in Cage, `scripts/kiosk.sh`) services, both restarted
  automatically if they die.
- `cloud/` — Cloudflare Worker + D1 holding the device's **configuration**
  (bottles, recipes, LED/sound/show settings) as a version history, plus the
  Pi's stats, and serving the config UI. `server/cloud-sync.js` on the Pi
  pulls the current version (ETag-polled) and reports back. See
  `cloud/README.md`.

## How the bot works

1. **UI (`ui/src/App.tsx`)** listens to `GET /api/events` (Server-Sent Events,
   `server/live.js`) for the bottles, the menu and pour progress, and sends
   its requests with plain `fetch` calls (`ui/src/api.ts`).
2. Pour asks for the glass and `POST`s `{drink: id}` to `/drinkme` (shot mode:
   `{bottle}` to `/shots`). The server refuses what the bottles can't give.
3. **`server/pourOrder.js`** turns the recipe into doses, spirits first:
   `ingredient.serving / bottle.serving` servo openings (open 4 s for 25 ml and 6 s for 50 ml, 10 s before the same optic pours again). Closing goes 10° past closed and eases back.
4. **`server/pourer.js`** pours them one at a time, with or without the
   carriage, through `server/servos.js`. Stop on the pouring screen
   (`POST /api/stop`), a restart and a shutdown all close the open optic first.
5. Every dose is taken off the bottle's level at once (`server/levels.js`) and
   the kiosk is told which optic is open.
6. When the pour ends, `server/stats.js` adds what really went into the glass to
   `pours.jsonl`, which `server/cloud-sync.js` (the `james-sync` service)
   reports to the cloud.
7. State files are written through `server/store.js`: the power can go at any
   moment.

### Wiring (Raspberry Pi 3 Model B)

| Part | Physical pin | BCM | Driven by |
|---|---|---|---|
| Servo 1 / slot 0 | 29 | 5 | `server/servos.js` |
| Servo 2 / slot 1 | 31 | 6 | `server/servos.js` |
| Servo 3 / slot 2 | 33 | 13 | `server/servos.js` |
| Servo 4 / slot 3 | 35 | 19 | `server/servos.js` |
| Servo 5 / slot 4 | 36 | 16 | `server/servos.js` |
| Servo 6 / slot 5 | 32 | 12 | `server/servos.js` |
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
blinking = pouring, red = fault: the last pour was cut short, a servo pin
has no PWM or the carriage is on but not calibrated. The reason is in the log
(`journalctl -u james`). Red after a cut-short pour goes out with the next pour
that works, or a restart. Both off = the drink server is not running.

The servo pulses come from the kernel's `pwm-gpio` driver, one overlay for each
pin. `scripts/setup-pi.sh` writes them from `servos_config.json` (BCM numbers);
run it again and reboot whenever the servo pins change (`deploy.sh` does not).

The start position is closed. `TRIM_DEG` in `server/index.js` levels the arms,
one value for each slot. No servo is turned more than 60° from 1400 µs,
whatever it is asked (`server/servos.js`).

`openServo()` turns odd slots (1, 3, 5) the opposite way from even slots,
so each servo has to be on the slot that matches how it is mounted.

### The glass carriage (linear actuator)

With `"enabled": true` in `server/actuator_config.json` the glass starts from
its home position, visits the optic of each ingredient and comes back.
`server/actuator.js` plans the trip; `server/actuator.py` steps the PiBot
TMC5160 (STEP/DIR/EN, EN active low, logic jumper on 3.3 V). An optic opens
only after the driver has confirmed the position, and the glass waits
1 s after it closes before it moves on; the optic refills meanwhile. If anything fails the pour stops, the motor is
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
poweroff` through `POST /api/shutdown`, which refuses while pouring. The physical button (pins 18 and 20, connects to ground
when pressed) works even if the screen is stuck, but does not wait for a pour
to finish. `setup-pi.sh` turns it on; it needs a reboot. Starting again takes a
power cycle.

### AI-generated drinks

The "✨ Surprise me" button just picks a random drink from the current menu
(client-side, no AI). The "🤖 AI drink" button next to it calls `POST /api/generate-drink`
(`server/ai.js`), which asks Claude (Anthropic API, called directly over
HTTPS) for a cocktail using only the bottles currently loaded, in
multiples of each bottle's own pour size. The response is validated
server-side (`validateRecipe`, unit-tested in `server/ai.test.js`) before
it's handed back, and again when it's actually poured — an AI recipe is
never trusted blindly. After pouring, the UI prompts for a name and
`POST /api/save-recipe` adds it to the permanent menu.

### Live-state vs. code

`bottles_config.json`, `recipes_config.json`, `available_bottles_config.json`,
`metrics.json` and `pours.jsonl` are **runtime state**, not code. On the Pi
they live in `JAMES_DATA_DIR` (see `server/.env.example`), outside the
checkout, so a deploy can't touch them. Unset (local dev), they sit next to
`index.js`, for a quick start.

### Runtime versions

Raspberry Pi OS Lite Trixie, 32-bit: the Pi 3 has 1 GB of memory. Node 22 from
nodejs.org runs the server and builds the UI; it is the last version they
build for 32-bit ARM, so don't bump past it without moving to the 64-bit OS.

### Deploys

A push to `main` is on the Pi in under ten minutes if its tests pass. The page
compares `GET /api/version` with the SHA in its own build and reloads itself
from the home screen when they differ. By hand: `sh scripts/deploy.sh`.

### Starting, with or without a network

About 23 s from power to the menu. Nothing waits for the network: the bottles
and drinks of last time are on the Pi. `james-sync` tries the cloud every
minute and at once when the Pi gets an address; the kiosk shows changes a
second later. What makes it quick: one bundled file for the server, WPE instead
of Chromium, and a compressed copy of the big binaries (`scripts/fast-image.sh`).

A mark in the corner of the menu tells when there is no internet
(`server/network.js`). Now and then the Wi-Fi chip fails to start;
`scripts/wifi-rescue.sh` notices and restarts it.

The Pi has no clock of its own. Pours made before the network has told the time
carry the uptime instead (`server/clock.js`), and are sent with their real time
once it is known.

### System updates

`james-update.timer` installs Debian and browser updates once a week
(`scripts/update-os.sh`), at low priority and without rebooting.

### Security notes

- The server is on the whole network without a login, so anything but reading
  is refused unless it comes from the Pi itself (`server/local-only.js`).
- `ANTHROPIC_API_KEY`, `JAMES_CLOUD_DEVICE_TOKEN`, etc. live in `server/.env`,
  never in git (see `server/.env.example`).

## Cloud config (`cloud/`)

```
config UI (cloud/public, admin token)
   --PUT /api/admin/config--> Worker + D1: config_versions (v1, v2, ..., ETag)
Pi (server/cloud-sync.js, james-sync service, 1/min, device token)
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
