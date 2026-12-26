// Admin API (bearer ADMIN_TOKEN), used by the config UI in public/.
//
//   GET  /api/admin/overview                  device state + the current config
//   GET  /api/admin/config                    current config (full body, live bottles included)
//   PUT  /api/admin/config                    {config, note?, baseVersion?} -> save the config; the
//                                             bottles in it are saved live instead (no version of their own)
//   GET  /api/admin/bottles                   the live bottle setup
//   PUT  /api/admin/bottles                   {bottles} -> replaces it at once, no version
//   GET  /api/admin/stats?hours=              pours, per-recipe/per-bottle totals, history
//   GET  /api/admin/trends                    party by party (src/parties.js), and supplies for the next
//   GET  /api/admin/profiles?glasses=         drink profiles (src/profiles.js) and their shopping lists
//   POST /api/admin/profiles/generate           {wish, glasses} -> a new one by AI (src/ai-profile.js)
//   POST /api/admin/profiles/check              {drinks, drink} -> can it join a list of one's own (src/own-list.js)
//   POST /api/admin/profiles                    {profile} or {own} -> keep it; DELETE /api/admin/profiles/<id>
//   POST /api/admin/profiles/restore            the deleted ready-made ones come back
//   GET  /api/admin/schema                    settings schema + validation constants

import {json, error, readJson, HttpError, authorOf} from '../http.js';
import {getCurrent, getEffective, getBottleSetup, publish, setBottleSetup} from '../config-store.js';
import {partiesFrom, supplies} from '../parties.js';
import {PROFILES, customSpec, profilesFor, profileView} from '../profiles.js';
import {DRINKS} from '../catalog.js';
import {checkDrink, parseOwnList} from '../own-list.js';
import {AiError, allowedBottles, inventProfile, parseProfile} from '../ai-profile.js';
import validate from '../../shared/config-validate.js';
import fizzy from '../../shared/fizzy.js';
import settingsSchema from '../../shared/settings-schema.js';

const ONLINE_WINDOW_MS = 3 * 60 * 1000; // offline if no report in 3 min (device reports every ~1 min)

function parseJsonColumn(value, fallback) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch (e) {
    return fallback;
  }
}

function deviceStateOf(row) {
  if (!row) return null;
  const lastSeenMs = row.last_seen ? Date.parse(row.last_seen) : 0;
  return {
    online: Date.now() - lastSeenMs < ONLINE_WINDOW_MS,
    firstSeen: row.first_seen,
    lastSeen: row.last_seen,
    uptimeS: row.uptime_s,
    deviceVersion: row.device_version,
    serverReachable: row.server_reachable === null ? null : Boolean(row.server_reachable),
    appliedConfig: {
      version: row.applied_version,
      etag: row.applied_etag,
      status: row.applied_status,
      error: row.applied_error,
      at: row.applied_at,
    },
    bottles: parseJsonColumn(row.bottles_json, []),
    recipes: parseJsonColumn(row.recipes_json, []),
    availableBottles: parseJsonColumn(row.available_bottles_json, []),
    counters: parseJsonColumn(row.counters_json, {}),
    bottleCounters: parseJsonColumn(row.bottle_counters_json, {}),
    errors: parseJsonColumn(row.errors_json, []),
    system: parseJsonColumn(row.system_json, {}),
  };
}

export async function overview(request, env) {
  const [row, current] = await Promise.all([
    env.DB.prepare('SELECT * FROM device_state WHERE device_id = ?').bind(env.DEVICE_ID).first(),
    getEffective(env.DB, env.DEVICE_ID),
  ]);
  const device = deviceStateOf(row);
  return json({
    deviceId: env.DEVICE_ID,
    serverTime: new Date().toISOString(),
    device,
    config: current && {version: current.version, etag: current.etag, author: current.author, note: current.note, createdAt: current.createdAt, bottlesUpdatedAt: current.bottlesUpdatedAt},
    // "pending" = a config exists that the device hasn't reported applying yet.
    pending: Boolean(current && (!device || device.appliedConfig.etag !== current.etag)),
  });
}

export async function getConfig(request, env) {
  const current = await getEffective(env.DB, env.DEVICE_ID);
  if (!current) return error('no config published yet', 404);
  return json(current, 200, {etag: current.etag});
}

export async function putConfig(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch (e) {
    if (e instanceof HttpError) return error(e.message, e.status);
    throw e;
  }
  // A config without bottles keeps the ones that are live now.
  const live = await getBottleSetup(env.DB, env.DEVICE_ID);
  const input = body?.config;
  const withBottles = input && typeof input === 'object' && input.bottles === undefined && live ? {...input, bottles: live.bottles} : input;
  const result = validate.validateConfig(withBottles);
  if (!result.ok) return error('invalid config', 400, {errors: result.errors});

  // Optimistic concurrency: the UI sends the version it edited from, so two
  // people (or two tabs) can't silently overwrite each other.
  if (body.baseVersion !== undefined && body.baseVersion !== null) {
    const current = await getCurrent(env.DB, env.DEVICE_ID, false);
    const currentVersion = current?.version ?? 0;
    if (Number(body.baseVersion) !== currentVersion) {
      return error('config changed since you loaded it', 409, {currentVersion});
    }
  }

  // Bottles are live: saved in place, never a version of their own.
  const bottles = await setBottleSetup(env.DB, env.DEVICE_ID, result.config.bottles, {author: authorOf(request)});
  const published = await publish(env.DB, env.DEVICE_ID, result.config, {
    author: authorOf(request),
    note: typeof body.note === 'string' ? body.note.slice(0, 200) : null,
  });
  const effective = await getEffective(env.DB, env.DEVICE_ID);
  return json(
    {
      version: published.version,
      etag: effective.etag,
      createdAt: published.createdAt,
      unchanged: published.unchanged,
      bottlesChanged: bottles.changed,
      config: effective.config,
    },
    published.unchanged && !bottles.changed ? 200 : 201,
  );
}

export async function getBottles(request, env) {
  const setup = await getBottleSetup(env.DB, env.DEVICE_ID);
  if (!setup) return error('no bottles yet', 404);
  return json(setup, 200, {etag: setup.etag});
}

export async function putBottles(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch (e) {
    if (e instanceof HttpError) return error(e.message, e.status);
    throw e;
  }
  const current = await getCurrent(env.DB, env.DEVICE_ID, true);
  if (!current) return error('no config published yet', 404);
  // Validated like any config: bottle names must be in availableBottles and
  // the recipes still have to fit the new setup.
  const result = validate.validateConfig({...current.config, bottles: body?.bottles});
  if (!result.ok) return error('invalid bottles', 400, {errors: result.errors});
  const saved = await setBottleSetup(env.DB, env.DEVICE_ID, result.config.bottles, {author: authorOf(request)});
  return json(saved, saved.changed ? 201 : 200, {etag: saved.etag});
}

export async function stats(request, env) {
  const url = new URL(request.url);
  const hours = Math.min(24 * 365, Math.max(1, Number(url.searchParams.get('hours')) || 24 * 7));
  const since = new Date(Date.now() - hours * 3600e3).toISOString();
  const db = env.DB;
  const deviceId = env.DEVICE_ID;

  const [pours, perRecipe, history, row] = await Promise.all([
    db
      .prepare('SELECT recipe_id, friendly_name, alcohol_ml, ingredients_json, poured_at FROM pours WHERE device_id = ? AND poured_at >= ? ORDER BY poured_at DESC LIMIT 100')
      .bind(deviceId, since)
      .all(),
    db
      .prepare(
        'SELECT COALESCE(friendly_name, recipe_id) AS name, COUNT(*) AS count, SUM(alcohol_ml) AS alcohol_ml FROM pours WHERE device_id = ? AND poured_at >= ? GROUP BY name ORDER BY count DESC LIMIT 20',
      )
      .bind(deviceId, since)
      .all(),
    db
      .prepare('SELECT reported_at, uptime_s, drinks_served, alcohol_ml, bottles_json, error_count FROM stats_history WHERE device_id = ? AND reported_at >= ? ORDER BY reported_at ASC LIMIT 2000')
      .bind(deviceId, since)
      .all(),
    db.prepare('SELECT bottle_counters_json, counters_json FROM device_state WHERE device_id = ?').bind(deviceId).first(),
  ]);

  return json({
    hours,
    since,
    pours: (pours.results ?? []).map((p) => ({
      recipeId: p.recipe_id,
      friendlyName: p.friendly_name,
      alcoholMl: p.alcohol_ml,
      ingredients: parseJsonColumn(p.ingredients_json, null),
      pouredAt: p.poured_at,
    })),
    perRecipe: (perRecipe.results ?? []).map((r) => ({name: r.name, count: r.count, alcoholMl: r.alcohol_ml})),
    bottleCounters: parseJsonColumn(row?.bottle_counters_json, {}),
    counters: parseJsonColumn(row?.counters_json, {}),
    history: (history.results ?? []).map((h) => ({
      reportedAt: h.reported_at,
      uptimeS: h.uptime_s,
      drinksServed: h.drinks_served,
      alcoholMl: h.alcohol_ml,
      bottles: parseJsonColumn(h.bottles_json, []),
      errorCount: h.error_count,
    })),
  });
}

export async function trends(request, env) {
  const [pours, row] = await Promise.all([
    env.DB.prepare('SELECT friendly_name, ingredients_json, poured_at FROM pours WHERE device_id = ? ORDER BY poured_at DESC LIMIT 10000')
      .bind(env.DEVICE_ID)
      .all(),
    env.DB.prepare('SELECT bottles_json FROM device_state WHERE device_id = ?').bind(env.DEVICE_ID).first(),
  ]);
  const parties = partiesFrom(
    (pours.results ?? []).map((p) => ({pouredAt: p.poured_at, friendlyName: p.friendly_name, ingredients: parseJsonColumn(p.ingredients_json, null)})),
  );
  return json({serverTime: new Date().toISOString(), parties, supplies: supplies(parties, parseJsonColumn(row?.bottles_json, []))});
}

const MAX_CUSTOM_PROFILES = 30;

// What a profile is worked out against: the current config and what the
// device says is left in the bottles.
async function profileContext(env, glassesParam) {
  const glasses = Math.min(500, Math.max(1, Math.round(Number(glassesParam) || 30)));
  const [current, row] = await Promise.all([
    getEffective(env.DB, env.DEVICE_ID),
    env.DB.prepare('SELECT bottles_json FROM device_state WHERE device_id = ?').bind(env.DEVICE_ID).first(),
  ]);
  const levels = {};
  for (const b of parseJsonColumn(row?.bottles_json, [])) {
    if (b?.name && b.name !== 'empty') levels[b.name] = (levels[b.name] || 0) + (Number(b.capacityMl) || 0);
  }
  return {config: current?.config, levels, glasses};
}

async function customProfiles(env) {
  const rows = await env.DB.prepare('SELECT id, body_json FROM custom_profiles WHERE device_id = ? ORDER BY created_at').bind(env.DEVICE_ID).all();
  return (rows.results ?? []).map((r) => customSpec(r.id, JSON.parse(r.body_json)));
}

export async function profiles(request, env) {
  const [{config, levels, glasses}, custom, rows] = await Promise.all([
    profileContext(env, new URL(request.url).searchParams.get('glasses')),
    customProfiles(env),
    env.DB.prepare('SELECT id FROM hidden_profiles WHERE device_id = ?').bind(env.DEVICE_ID).all(),
  ]);
  const hidden = new Set((rows.results ?? []).map((r) => r.id));
  const list = profilesFor(config, levels, glasses, custom).filter((p) => !hidden.has(p.id));
  return json({glasses, ai: Boolean(env.ANTHROPIC_API_KEY), profiles: list, hidden: hidden.size, drinks: DRINKS});
}

// {drinks: [on the list], drink} -> {ok, drink} or {ok: false, problem, suggestions}.
export async function checkDrinkRoute(request) {
  const body = await readJson(request);
  const drinks = Array.isArray(body?.drinks) ? body.drinks : [];
  if (drinks.length && parseOwnList({name: 'draft', drinks}).error) return error('the list so far does not work', 400);
  return json(checkDrink(drinks.length ? parseOwnList({name: 'draft', drinks}).profile.drinks : [], body?.drink));
}

export async function restoreProfiles(request, env) {
  await env.DB.prepare('DELETE FROM hidden_profiles WHERE device_id = ?').bind(env.DEVICE_ID).run();
  return json({ok: true});
}

// {wish, glasses} -> a new profile to look at; nothing is saved yet.
export async function inventProfileRoute(request, env) {
  const body = await readJson(request);
  const wish = typeof body?.wish === 'string' ? body.wish.trim().slice(0, 500) : '';
  if (!wish) return error('describe the evening first', 400);
  if (!env.ANTHROPIC_API_KEY) return error('the Worker has no ANTHROPIC_API_KEY secret, so there is no AI here yet', 503);
  const {config, levels, glasses} = await profileContext(env, body.glasses);
  let draft;
  try {
    draft = await inventProfile(wish, config?.availableBottles, env);
  } catch (e) {
    if (e instanceof AiError) return error(`Couldn't make a list: ${e.message}`, 502);
    throw e;
  }
  return json({draft, profile: profileView(customSpec('new', draft), config, levels, glasses)});
}

// {profile: <AI draft>} or {own: <list made by hand>} -> kept on the list.
export async function addProfile(request, env) {
  const body = await readJson(request);
  const current = await getEffective(env.DB, env.DEVICE_ID);
  const result = body?.own ? parseOwnList(body.own) : parseProfile(body?.profile, allowedBottles(current?.config.availableBottles));
  if (result.error) return error(`invalid profile: ${result.error}`, 400);
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM custom_profiles WHERE device_id = ?').bind(env.DEVICE_ID).first();
  if (count.n >= MAX_CUSTOM_PROFILES) return error('the list is full: delete a profile first', 409);
  const id = `own-${Date.now().toString(36)}`;
  await env.DB.prepare('INSERT INTO custom_profiles (device_id, id, body_json, created_at) VALUES (?, ?, ?, ?)')
    .bind(env.DEVICE_ID, id, JSON.stringify(result.profile), new Date().toISOString())
    .run();
  return json({id}, 201);
}

export async function deleteProfile(request, env, id) {
  const sql = PROFILES.some((p) => p.id === id)
    ? 'INSERT OR IGNORE INTO hidden_profiles (device_id, id) VALUES (?, ?)'
    : 'DELETE FROM custom_profiles WHERE device_id = ? AND id = ?';
  await env.DB.prepare(sql).bind(env.DEVICE_ID, id).run();
  return json({ok: true});
}

export function schema() {
  return json({
    schemaVersion: validate.SCHEMA_VERSION,
    maxSlots: validate.MAX_SLOTS,
    servings: validate.SERVINGS,
    fizzy: fizzy.source,
    maxCapacityMl: validate.MAX_CAPACITY_ML,
    settings: settingsSchema.SECTIONS,
    settingsDefaults: settingsSchema.defaults(),
  });
}
