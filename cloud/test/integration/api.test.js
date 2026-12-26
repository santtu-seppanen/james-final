import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {startWorker, client, sampleConfig, DEVICE_TOKEN, ADMIN_TOKEN} from './helpers.js';

let worker;
let admin;
let device;
let anon;

before(async () => {
  worker = await startWorker();
  admin = client(worker.base, ADMIN_TOKEN);
  device = client(worker.base, DEVICE_TOKEN);
  anon = client(worker.base, null);
});

after(async () => {
  if (worker) await worker.stop();
});

test('health is public, everything else needs the right token', async () => {
  assert.equal((await anon('GET', '/api/health')).status, 200);
  assert.equal((await anon('GET', '/api/admin/overview')).status, 401);
  assert.equal((await anon('GET', '/api/device/config')).status, 401);
  // The device token is not an admin token and vice versa
  assert.equal((await device('GET', '/api/admin/overview')).status, 401);
  assert.equal((await admin('GET', '/api/device/config')).status, 401);
  assert.equal((await client(worker.base, 'wrong')('GET', '/api/admin/overview')).status, 401);
  assert.equal((await admin('GET', '/api/admin/nope')).status, 404);
  // Empty / malformed bearers never match, and nothing is exposed cross-origin
  assert.equal((await client(worker.base, '')('GET', '/api/admin/overview', undefined, {authorization: 'Bearer '})).status, 401);
  assert.equal((await client(worker.base, null)('GET', '/api/admin/overview', undefined, {authorization: ADMIN_TOKEN})).status, 401);
  assert.equal((await client(worker.base, ADMIN_TOKEN + 'x')('GET', '/api/admin/overview')).status, 401);
  const res = await admin('GET', '/api/admin/overview', undefined, {origin: 'https://evil.example'});
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('the config UI is served with a strict CSP and cannot be framed', async () => {
  const page = await anon('GET', '/');
  assert.equal(page.status, 200);
  assert.match(page.text, /James config/);
  assert.match(page.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.match(page.headers.get('content-security-policy') || '', /script-src 'self'/);
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  assert.notEqual((await anon('GET', '/_headers')).status, 200);
});

test('empty state: no config yet, no device', async () => {
  const overview = await admin('GET', '/api/admin/overview');
  assert.equal(overview.status, 200);
  assert.equal(overview.body.config, null);
  assert.equal(overview.body.device, null);
  assert.equal(overview.body.pending, false);
  assert.equal((await device('GET', '/api/device/config')).status, 404);
  assert.equal((await admin('GET', '/api/admin/config')).status, 404);
});

test('publishing validates, versions monotonically and serves ETags to the device', async () => {
  const bad = await admin('PUT', '/api/admin/config', {config: {...sampleConfig(), bottles: [{name: 'gin', serving: 25, capacity: 1}]}});
  assert.equal(bad.status, 400);
  assert.match(bad.body.errors[0], /bottles\[0\]\.name/);

  const v1 = await admin('PUT', '/api/admin/config', {config: sampleConfig(), note: 'first'});
  assert.equal(v1.status, 201, v1.text);
  assert.equal(v1.body.version, 1);
  // version hash, then the hash of the live bottle setup
  assert.match(v1.body.etag, /^"v1-[0-9a-f]{16}\.b-[0-9a-f]{16}"$/);
  // Settings came back defaulted
  assert.equal(v1.body.config.settings.led.brightness, 60);
  assert.equal(v1.body.config.settings.audio.enabled, true);

  // Same content again -> no new version
  const same = await admin('PUT', '/api/admin/config', {config: sampleConfig()});
  assert.equal(same.status, 200);
  assert.equal(same.body.unchanged, true);
  assert.equal(same.body.version, 1);

  // Device fetch: 200 with ETag, then 304 with If-None-Match
  const fetched = await device('GET', '/api/device/config');
  assert.equal(fetched.status, 200);
  assert.equal(fetched.headers.get('etag'), v1.body.etag);
  assert.equal(fetched.body.version, 1);
  assert.equal(fetched.body.config.bottles[0].name, 'vodka');
  const notModified = await device('GET', '/api/device/config', undefined, {'if-none-match': v1.body.etag});
  assert.equal(notModified.status, 304);

  // Stale baseVersion -> 409
  const changed = sampleConfig();
  changed.settings.led.brightness = 10;
  const v2 = await admin('PUT', '/api/admin/config', {config: changed, baseVersion: 1, note: 'dimmer'});
  assert.equal(v2.status, 201);
  assert.equal(v2.body.version, 2);
  const conflict = await admin('PUT', '/api/admin/config', {config: sampleConfig(), baseVersion: 1});
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.currentVersion, 2);

  // Old ETag is now stale -> 200 with the new one
  const refetched = await device('GET', '/api/device/config', undefined, {'if-none-match': v1.body.etag});
  assert.equal(refetched.status, 200);
  assert.equal(refetched.body.version, 2);
});

test('there is only the current config: no history, no rollback', async () => {
  assert.equal((await admin('GET', '/api/admin/config/versions')).status, 404);
  assert.equal((await admin('POST', '/api/admin/config/rollback', {version: 1})).status, 404);
  const current = await admin('GET', '/api/admin/config');
  assert.equal(current.body.version, 2);
  assert.equal(current.body.config.settings.led.brightness, 10);
});

test('device stats ingest, overview and stats', async () => {
  const report = {
    deviceVersion: 'abc1234',
    uptimeS: 3600,
    serverReachable: true,
    appliedConfig: {version: 2, etag: '"v2-stale"', status: 'applied', at: '2026-11-10T10:00:00.000Z'},
    bottles: [
      {slot: 0, name: 'vodka', capacityMl: 650, originalCapacityMl: 700, servingMl: 25},
      {slot: 1, name: 'tonic', capacityMl: 900, originalCapacityMl: 1000, servingMl: 50},
    ],
    recipes: [{id: 'vodkatonic', friendlyname: 'Vodka & Tonic', ingredients: [{name: 'vodka', serving: 50}]}],
    availableBottles: ['vodka', 'tonic'],
    counters: {drinksServed: 12, alcoholServedMl: 600},
    bottleCounters: {vodka: {pours: 2, ml: 50}, tonic: {pours: 2, ml: 100}},
    pours: [
      {recipeId: 'vodkatonic', friendlyName: 'Vodka & Tonic', alcoholMl: 50, pouredAt: '2026-11-10T09:59:00.000Z'},
      {recipeId: 'vodkatonic', friendlyName: 'Vodka & Tonic', alcoholMl: 50},
    ],
    errors: [{at: '2026-11-10T09:00:00.000Z', source: 'sync', message: 'something'}],
    system: {hostname: 'james', model: 'Raspberry Pi 3'},
  };
  const res = await device('POST', '/api/device/stats', report);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.ok, true);
  // The response tells the device the current version
  assert.equal(res.body.config.version, 2);

  const overview = await admin('GET', '/api/admin/overview');
  assert.equal(overview.body.device.online, true);
  assert.equal(overview.body.device.uptimeS, 3600);
  assert.equal(overview.body.device.deviceVersion, 'abc1234');
  assert.equal(overview.body.device.appliedConfig.version, 2);
  assert.equal(overview.body.device.bottles[0].capacityMl, 650);
  assert.equal(overview.body.device.counters.drinksServed, 12);
  assert.equal(overview.body.device.errors.length, 1);
  assert.equal(overview.body.device.system.model, 'Raspberry Pi 3');
  assert.equal(overview.body.config.version, 2);
  // Device applied v2, current is v3 -> pending
  assert.equal(overview.body.pending, true);

  const current = await admin('GET', '/api/admin/config');
  const ack = await device('POST', '/api/device/stats', {...report, appliedConfig: {version: 2, etag: current.body.etag, status: 'applied'}, pours: []});
  assert.equal(ack.status, 200);
  assert.equal((await admin('GET', '/api/admin/overview')).body.pending, false);

  const stats = await admin('GET', '/api/admin/stats?hours=24000');
  assert.equal(stats.status, 200, stats.text);
  assert.equal(stats.body.pours.length, 2);
  assert.deepEqual(stats.body.perRecipe, [{name: 'Vodka & Tonic', count: 2, alcoholMl: 100}]);
  assert.equal(stats.body.bottleCounters.vodka.pours, 2);
  assert.equal(stats.body.history.length, 1, 'history is sampled at most every 5 min');
  assert.equal(stats.body.history[0].drinksServed, 12);

  const trends = await admin('GET', '/api/admin/trends');
  assert.equal(trends.status, 200, trends.text);
  assert.equal(trends.body.parties.reduce((n, p) => n + p.glasses, 0), 2);
  assert.ok(trends.body.supplies.some((s) => s.name === 'vodka'));
  assert.equal((await device('GET', '/api/admin/trends')).status, 401);

  assert.equal((await device('POST', '/api/device/stats', undefined, {'content-type': 'application/json'})).status, 400);
});

test('schema endpoint describes the settings form', async () => {
  const res = await admin('GET', '/api/admin/schema');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.servings, [25, 50]);
  assert.ok(res.body.settings.some((s) => s.key === 'led'));
  assert.equal(res.body.settingsDefaults.show.enabled, false);
});

test('bottles are live: edited in place, no version, the device sees them through the ETag', async () => {
  const before = await admin('GET', '/api/admin/config');
  const versionBefore = before.body.version;

  const bottles = before.body.config.bottles.map((b) => ({name: b.name, serving: b.serving, capacity: b.capacity}));
  bottles[0].capacity = 500;
  const put = await admin('PUT', '/api/admin/bottles', {bottles});
  assert.equal(put.status, 201, put.text);
  assert.equal(put.body.changed, true);

  // No new version, but a new ETag the device will fetch
  const after = await admin('GET', '/api/admin/config');
  assert.equal(after.body.version, versionBefore);
  assert.notEqual(after.body.etag, before.body.etag);
  assert.equal(after.body.config.bottles[0].capacity, 500);
  const refetched = await device('GET', '/api/device/config', undefined, {'if-none-match': before.body.etag});
  assert.equal(refetched.status, 200);
  assert.equal(refetched.body.config.bottles[0].capacity, 500);

  // Saving the same bottles again changes nothing
  assert.equal((await admin('PUT', '/api/admin/bottles', {bottles})).status, 200);

  // Bad bottles are refused
  const bad = await admin('PUT', '/api/admin/bottles', {bottles: [{name: 'nonexistent', serving: 25, capacity: 1}]});
  assert.equal(bad.status, 400);
});

test('a drink made on the device is added to the cloud list, once', async () => {
  const recipe = {friendlyname: 'AI Test Fizz', ingredients: [{name: 'vodka', serving: 50}, {name: 'soda', serving: 100, manual: true}], imageUrl: 'vodka'};
  const added = await device('POST', '/api/device/recipes', {id: '1794506095289', recipe});
  assert.equal(added.status, 201, added.text);

  const config = await admin('GET', '/api/admin/config');
  assert.equal(config.body.config.recipes['1794506095289'].friendlyname, 'AI Test Fizz');
  assert.equal(config.body.author, 'device');

  // Asking again with the same id changes nothing
  const again = await device('POST', '/api/device/recipes', {id: '1794506095289', recipe});
  assert.equal(again.status, 200);
  assert.equal(again.body.existed, true);
  assert.equal((await admin('GET', '/api/admin/config')).body.version, config.body.version);

  // A recipe the cloud would not accept is refused, not stored
  const bad = await device('POST', '/api/device/recipes', {id: 'nope', recipe: {friendlyname: 'X', ingredients: [{name: 'unobtainium', serving: 50}]}});
  assert.equal(bad.status, 400);
  assert.equal((await device('POST', '/api/device/recipes', {recipe})).status, 400);
});

test('drink profiles come with a shopping list, and can be published as they are', async () => {
  const res = await admin('GET', '/api/admin/profiles?glasses=40');
  assert.equal(res.status, 200);
  assert.equal(res.body.glasses, 40);
  const jetset = res.body.profiles.find((p) => p.id === 'jetset');
  assert.ok(jetset.shopping.bottles.length && jetset.shopping.mixers.length);

  const current = (await admin('GET', '/api/admin/config')).body;
  const config = {
    ...current.config,
    bottles: jetset.bottles,
    availableBottles: jetset.availableBottles,
    recipes: {...jetset.recipes},
  };
  const saved = await admin('PUT', '/api/admin/config', {config, baseVersion: current.version});
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal((await device('GET', '/api/admin/profiles')).status, 401);
});

test('own profiles are added to the list and deleted from it', async () => {
  const bottles = ['vodka', 'gin', 'rum', 'cranberry', 'limejuice', 'syrup'];
  const profile = {
    name: 'Own',
    bottles,
    drinks: [['vodka', 'cranberry'], ['gin', 'limejuice'], ['rum', 'syrup']].map((names, i) => ({
      friendlyname: `Drink ${i}`,
      picture: 'gimlet',
      ingredients: names.map((name) => ({name, serving: 50})),
    })),
  };
  assert.equal((await admin('POST', '/api/admin/profiles', {profile: {...profile, bottles: []}})).status, 400);
  const added = await admin('POST', '/api/admin/profiles', {profile});
  assert.equal(added.status, 201, JSON.stringify(added.body));
  const own = (await admin('GET', '/api/admin/profiles')).body.profiles.find((p) => p.id === added.body.id);
  assert.equal(own.custom, true);
  assert.equal(own.shopping.bottles.length, 6);
  assert.equal((await admin('DELETE', `/api/admin/profiles/${added.body.id}`)).status, 200);
  assert.ok(!(await admin('GET', '/api/admin/profiles')).body.profiles.some((p) => p.custom));
  assert.equal((await admin('POST', '/api/admin/profiles/generate', {wish: 'party'})).status, 503);
  assert.equal((await device('POST', '/api/admin/profiles/generate', {wish: 'party'})).status, 401);
});

test('a list made by hand is checked and kept, and any list can be deleted', async () => {
  const drinks = [{friendlyname: 'Vodka OJ', ingredients: [{name: 'vodka', serving: 50}, {name: 'orangejuice', serving: 100}]}];
  const bad = await admin('POST', '/api/admin/profiles/check', {drinks, drink: {friendlyname: 'Odd', ingredients: [{name: 'gin', serving: 40}]}});
  assert.equal(bad.body.ok, false);
  assert.ok(bad.body.suggestions.length);
  const added = await admin('POST', '/api/admin/profiles', {own: {name: 'By hand', drinks}});
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.equal((await admin('DELETE', `/api/admin/profiles/${added.body.id}`)).status, 200);

  assert.equal((await admin('DELETE', '/api/admin/profiles/jetset')).status, 200);
  let res = (await admin('GET', '/api/admin/profiles')).body;
  assert.ok(!res.profiles.some((p) => p.id === 'jetset' || p.id === added.body.id));
  assert.equal(res.hidden, 1);
  assert.equal((await admin('POST', '/api/admin/profiles/restore')).status, 200);
  res = (await admin('GET', '/api/admin/profiles')).body;
  assert.ok(res.profiles.some((p) => p.id === 'jetset'));
});
