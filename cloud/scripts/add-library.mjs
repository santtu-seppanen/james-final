// Puts every known drink (src/catalog.js, src/library.js) on the Recipes list
// of the live config. What is there already stays as it is. Needs a
// `wrangler login`. Run in cloud/: node scripts/add-library.mjs
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DRINKS} from '../src/catalog.js';
import {LIBRARY} from '../src/library.js';
import validate from '../shared/config-validate.js';

const wrangler = (args) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'james-cloud', '--remote', ...args], {encoding: 'utf8'});
const [current, setup] = JSON.parse(wrangler(['--json', '--command', "SELECT version, body_json FROM config_versions WHERE device_id = 'james' ORDER BY version DESC LIMIT 1; SELECT body_json FROM bottle_setup WHERE device_id = 'james'"])).map((r) => r.results[0]);
const config = JSON.parse(current.body_json);
const backup = join(tmpdir(), `james-config-v${current.version}.json`);
writeFileSync(backup, current.body_json);

const recipes = {...config.recipes};
const names = new Set(Object.values(recipes).map((r) => r.friendlyname.toLowerCase()));
const available = [...config.availableBottles];
let added = 0;
for (const [id, d] of [...Object.entries(DRINKS), ...Object.entries(LIBRARY)]) {
  if (recipes[id] || names.has(d.friendlyname.toLowerCase())) continue;
  recipes[id] = d;
  names.add(d.friendlyname.toLowerCase());
  added++;
  for (const i of d.ingredients) {
    if (!i.manual && !available.some((n) => validate.bottleKey(n) === validate.bottleKey(i.name))) available.push(i.name);
  }
}

const checked = validate.validateConfig({...config, recipes, availableBottles: available, bottles: JSON.parse(setup.body_json)});
if (!checked.ok) throw new Error(checked.errors.join('\n'));
const {bottles, ...rest} = checked.config;
const body = validate.canonicalJson(rest);
const version = current.version + 1;
const etag = `"v${version}-${createHash('sha256').update(body).digest('hex').slice(0, 16)}"`;
const q = (text) => `'${text.replaceAll("'", "''")}'`;
const file = join(tmpdir(), 'james-add-library.sql');
// The version number is the primary key: a publish in between makes this fail.
writeFileSync(
  file,
  `INSERT INTO config_versions (device_id, version, etag, body_json, author, note, rolled_back_from, created_at) VALUES ('james', ${version}, ${q(etag)}, ${q(body)}, 'library', 'All known drinks added', NULL, ${q(new Date().toISOString())});
DELETE FROM config_versions WHERE device_id = 'james' AND version < ${version};`,
);
// With --file the output has progress lines in it: not parsed.
wrangler(['--yes', '--file', file]);
console.log(`added ${added}, ${Object.keys(recipes).length} recipes in v${version}; before: ${backup}`);
