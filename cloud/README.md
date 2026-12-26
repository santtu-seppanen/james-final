# James cloud — config + stats Worker

Cloudflare Worker + D1. Holds the device's configuration (bottles, available
bottles, recipes, LED/sound/show settings) as one current config (no history),
ingests the Pi's status reports, and serves the config UI (`public/`).

This Worker is the only backend: the Pi pulls its configuration from here and
reports its state here.

```
config UI (public/, bearer ADMIN_TOKEN)
   PUT /api/admin/config  ->  config_versions (one row: revision + ETag)
                                      |
Pi (server/cloud-sync.js, bearer DEVICE_TOKEN, cron ~1/min)
   GET  /api/device/config  If-None-Match  ->  304 | 200 {version, etag, config}
        validate (cloud/shared/config-validate.js) -> write JAMES_DATA_DIR/*.json
   POST /api/device/stats   {uptime, bottles, counters, pours, errors, appliedConfig}
                            <- {config: {version, etag}}   (newer? fetch again)
```

## Config document

`cloud/shared/config-validate.js` is the schema (comments at the top). It and
`settings-schema.js` are CommonJS on purpose: the Worker bundles them and the
Pi's Node 10 `require()`s them, so both sides validate with the same code.

- `bottles[]` — slot order = servo order. `{name, serving (25|50), capacity, level?, levelSetAt?}`.
  `capacity` is the bottle size. The Pi keeps its live fill level unless the
  bottle or its size changed (= a new, full bottle). `level` (0..capacity) is a
  hand correction of how much is left in the bottle: the Pi applies it once,
  when its `levelSetAt` stamp is newer than the last one it saw for that slot.
  There is no refill button; to take a bottle out, set the slot to `empty`.
- `availableBottles[]` — names the pickers offer; every loaded bottle must be in it.
- `recipes{id: {friendlyname, ingredients[{name, serving, manual?, wait?}], imageUrl?, garnish?}}`
  — same shape as `recipes_config.json`. Ingredients must be available bottles
  (or `manual`), and multiples of the loaded bottle's pour size. `imageUrl` is
  the name of one of the kiosk's bundled images (`[A-Za-z0-9_-]`), not a URL.
- `settings{led, audio, show, effects}` — rendered from `settings-schema.js`;
  the Pi writes the defaulted result to `JAMES_DATA_DIR/settings.json` for the
  LED/sound/show code to read. Unknown sections/fields pass through untouched,
  so the Pi side can add a key before the schema catches up. **To add a
  setting, add a field to `settings-schema.js`** — the UI, validation and
  defaults follow.


## Profiles

A profile (`src/profiles.js`: Jetset, Saunailta, Pysty pikkurilli, ...) is an
evening's theme: what goes in the six slots and which drinks of
`src/catalog.js` that makes. The Profiles tab shows the shopping list for a
number of drinks, less what the rack already holds, and "Set James up like this"
publishes the bottles, measures and drinks.

There are four 25 ml measures and two 50 ml ones, and six slots. The measures
move between slots, so every plan says which goes where.

A shopping list is always the six bottles for James, the mixers poured by
hand, fruit and garnish, ice and straws.

Bottles hang upside down in the optics, which holds carbonation badly: a fizzy
ingredient (`shared/fizzy.js`) is poured by hand and the kiosk tells the guest
what to add. The config UI asks for confirmation before a fizzy bottle goes in
a slot; if it is there anyway, James pours it.

New profiles are made with AI on the same tab: a few words about the evening,
and Claude (`src/ai-profile.js`, Claude Sonnet 5.6, or the Worker variable
`ANTHROPIC_MODEL`) suggests six bottles and the drinks. "Add to list" keeps it
(D1 `custom_profiles`). It needs the Worker secret, set once:

```sh
wrangler secret put ANTHROPIC_API_KEY
```

**A list of your own** ("Make your own list") is put together drink by drink,
from the ready-made ones or written in. The Worker (`src/own-list.js`) turns
down what James can't make (a seventh bottle, cream or mint in a bottle, an
amount the pourer can't measure, nothing to pour) and offers ways around it:
pour an ingredient by hand, use a bottle already on the list (which gives
another drink, ready-made or new), take another drink or drop one.

**Deleting**: any list can be deleted. Own ones are gone for good; the
ready-made ones are only hidden (D1 `hidden_profiles`) and come back with
"Restore deleted lists".

A new drink: an entry in `src/catalog.js` and a picture with the same name
(`ui/art/render_drinks.py`, which also makes the small copy in `public/drinks`).

## All known drinks

`node scripts/add-library.mjs` (in `cloud/`) puts the drinks of `src/catalog.js`
and `src/library.js` on the live Recipes list, leaving what is there as it is.
The Recipes tab highlights what James can pour with the rack it last reported,
the same as the kiosk's menu.

## Trends

James is used in bursts, weeks apart, so the Trends tab counts by party, not by
calendar: pours belong together until six hours pass without one
(`src/parties.js`, `public/trends.js`). It shows the last party against the
usual one, what to buy before the next, how each party went and the favourites.
Pours are kept for ten years.

## API

Device (`Authorization: Bearer <DEVICE_TOKEN>`):

| | |
|---|---|
| `GET /api/device/config` | `If-None-Match: <etag>` → `304`; else `200 {version, etag, publishedAt, note, config}` + `ETag`. `404` before the first publish. |
| `POST /api/device/recipes` | `{id, recipe}` → a drink made on the Pi (AI drink) is added to the cloud list (saved into the config, author `device`); `200 existed` if the id is already there; `400 {errors[]}` if it doesn't validate. The cloud list is the truth and replaces the Pi's whenever it changes. |
| `POST /api/device/stats` | body: `{deviceVersion, uptimeS, serverReachable, appliedConfig{version, etag, status: applied\|rejected, error, at}, bottles[{slot, name, capacityMl, originalCapacityMl, servingMl}], recipes[], availableBottles[], counters{drinksServed, alcoholServedMl}, bottleCounters{name: {pours, ml}}, pours[{recipeId, friendlyName, alcoholMl, ingredients?, pouredAt}], errors[{at, source, message}], system{}}` → `{ok, serverTime, config: {version, etag}}` |

Admin (`Authorization: Bearer <ADMIN_TOKEN>`):

| | |
|---|---|
| `GET /api/admin/overview` | device state (+ `online`, 3 min window), the current config, `pending` (device hasn't applied it yet) |
| `GET /api/admin/config` | the current config with body (live bottles included; the ETag covers both) |
| `GET /api/admin/bottles` | the live bottle setup |
| `PUT /api/admin/bottles` | `{bottles}` → replaces the bottle setup at once. One live row, edited in place. `PUT /api/admin/config` also saves the bottles it carries this way. |
| `PUT /api/admin/config` | `{config, note?, baseVersion?}` → `201 {version, etag, config}` (`version` is a revision counter, not a history); `200 unchanged` if identical; `400 {errors[]}`; `409 {currentVersion}` if `baseVersion` is stale |
| `GET /api/admin/stats?hours=` | pours, per-recipe totals, per-bottle counters, sampled history |
| `GET /api/admin/profiles?glasses=` | drink profiles with the slot arrangement and shopping list, and the ready-made drinks |
| `POST /api/admin/profiles/check` | `{drinks, drink}` → `{ok, drink}` or `{ok: false, problem, suggestions[]}` |
| `POST /api/admin/profiles` | `{profile}` (an AI draft) or `{own: {name, drinks}}` → kept on the list |
| `DELETE /api/admin/profiles/<id>` | own list removed, ready-made one hidden |
| `POST /api/admin/profiles/restore` | hidden ones come back |
| `GET /api/admin/schema` | settings schema + validation constants (for the UI) |

`GET /api/health` is public. Responses are `cache-control: no-store` and carry
no CORS headers: the UI is same-origin and the Pi isn't a browser. The UI
itself is served with a strict CSP and `frame-ancestors 'none'`
(`public/_headers`).

## Auth

Two bearer secrets, compared in constant time (both sides SHA-256 hashed
first, so not even the length leaks). An unset secret never authenticates,
so a deploy without secrets is locked rather than open:

- `DEVICE_TOKEN` — the Pi (`JAMES_CLOUD_DEVICE_TOKEN` in `server/.env`). Can
  read config and post stats, nothing else.
- `ADMIN_TOKEN` — typed into the UI (kept in `sessionStorage` for the tab).

Why a token and not Cloudflare Access: one admin, no custom domain needed,
and the API stays curl-able. Use long
random values (`openssl rand -hex 32`); there is no rate limiting. Access
can be layered on top without code changes — put an Access application in
front of the Worker's hostname for `/` (the UI) and the Worker will record
`cf-access-authenticated-user-email` as the version author. If you do, keep
`/api/device/*` out of the Access policy (the Pi has no browser). Without
Access that header is just a label any admin-token holder could set.

The Pi only sends its token over `https://` (plain `http://` is accepted for
`localhost` only, for `wrangler dev`), and validates every config it receives
with the same `config-validate.js` before writing anything.

## One-time setup

```sh
cd cloud
npm install
wrangler login

wrangler d1 create james-cloud
# paste the printed database_id into wrangler.toml
wrangler d1 migrations apply james-cloud --remote

wrangler secret put DEVICE_TOKEN   # long random, e.g. `openssl rand -hex 32`
wrangler secret put ADMIN_TOKEN    # another one, for the UI
wrangler deploy                    # prints the workers.dev URL
```

Pi (`server/.env`):

```
JAMES_CLOUD_URL=https://james-cloud.<account>.workers.dev
JAMES_CLOUD_DEVICE_TOKEN=<the DEVICE_TOKEN value>
```

and a cron line (next to `deploy.sh`'s):

```
*/1 * * * * node /home/pi/james-final/server/cloud-sync.js >> /home/pi/james-final/cloud-sync.log 2>&1
```

(or run `node cloud-sync.js --daemon` under a supervisor; cron is the
zero-setup option and the state file carries the backoff between runs).

First publish: open the UI, sign in, wait for the Pi's first report, then
"Use device state as draft" → Publish. That v1 equals what the Pi already
has, so applying it changes nothing.

GitHub Actions: `.github/workflows/deploy-cloud.yml` runs the tests on every
push to `main` touching `cloud/` and, if they pass, applies the D1 migrations
and runs `wrangler deploy` (the Worker publish to Cloudflare), using the
`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` repo secrets. The API token
needs Workers Scripts (Read + Edit), Account Settings:Read and D1:Edit on the
account ("No access to the specified service" on deploy means one is missing).

## Local dev

```sh
cd cloud
cp .dev.vars.example .dev.vars        # DEVICE_TOKEN / ADMIN_TOKEN for wrangler dev
npm run migrate:local
npm run dev                           # http://localhost:8787 (UI + API, local D1)
```

Point a local `server/cloud-sync.js` at it with
`JAMES_CLOUD_URL=http://localhost:8787 JAMES_CLOUD_DEVICE_TOKEN=dev-device-token JAMES_DATA_DIR=/tmp/james node cloud-sync.js`.

## Tests

```sh
npm test            # unit (validator) + integration (wrangler dev + fresh local D1)
```

The sync client's tests live in `server/` (`npx jest cloud-sync`).
