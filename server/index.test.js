// The whole server as a separate process, on a copy of the data.
const {spawn} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 8123;
const url = (p) => 'http://127.0.0.1:' + PORT + p;
let dir;
let server;

const post = async (p, body) => {
  const res = await fetch(url(p), {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body || {})});
  return res.json();
};
const level = (slot) => JSON.parse(fs.readFileSync(path.join(dir, 'bottles_config.json')))[slot].capacity;
const pours = () => fs.readFileSync(path.join(dir, 'pours.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'james-'));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
  write('metrics.json', '{"drinksSer'); // the power went
  write('bottles_config.json', [
    {name: 'vodka', serving: 25, capacity: 500, originalCapacity: 700},
    {name: 'orange juice', serving: 50, capacity: 50, originalCapacity: 1000},
    {name: 'gin', serving: 25, capacity: 500, originalCapacity: 700},
  ]);
  write('recipes_config.json', {
    shot: {friendlyname: 'Shot', ingredients: [{name: 'vodka', serving: 50}]},
    big: {friendlyname: 'Big', ingredients: [{name: 'orangejuice', serving: 200}]},
    rum: {friendlyname: 'Rum', ingredients: [{name: 'rum', serving: 50}]},
  });
  server = spawn(process.execPath, [process.env.JAMES_ENTRY || 'index.js'], {cwd: __dirname, env: {...process.env, JAMES_DATA_DIR: dir, PORT: String(PORT)}});
  await new Promise((resolve) => server.stdout.on('data', (d) => String(d).includes('listening') && resolve()));
});
afterAll(() => {
  server.kill('SIGKILL');
  fs.rmSync(dir, {recursive: true});
});

test('refuses what can\'t be poured', async () => {
  expect((await post('/drinkme', {drink: 'big'})).error).toMatch('not enough left');
  expect((await post('/drinkme', {drink: 'rum'})).error).toMatch('Unknown bottle');
  expect((await post('/drinkme', {drink: 'constructor'})).error).toMatch('no longer on the menu');
  expect((await post('/shots', {bottle: 'orange juice'})).error).toMatch('Unknown bottle');
});

test('pours, refuses a second pour, stops, and logs what went into the glass', async () => {
  const events = [];
  const stream = await fetch(url('/api/events'));
  const reader = stream.body.getReader();
  (async () => {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return;
      events.push(Buffer.from(value).toString());
    }
  })().catch(() => {});

  expect(await post('/drinkme', {drink: 'shot'})).toEqual({success: true, pourTime: 15000});
  expect((await post('/drinkme', {drink: 'shot'})).error).toMatch('still pouring');
  expect(await (await fetch(url('/api/version'))).json()).toMatchObject({pouring: true});
  expect(await post('/api/stop')).toEqual({stopped: true});
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(await (await fetch(url('/api/version'))).json()).toMatchObject({pouring: false});
  expect(await post('/api/stop')).toEqual({stopped: false});
  await reader.cancel();
  expect(events.join('')).toMatch('"pourError":"Stopped"');
  expect(level(0)).toBe(475);
  expect(pours()).toEqual([expect.objectContaining({recipeId: 'shot', alcoholMl: 25, ingredients: [{name: 'vodka', serving: 25}]})]);
});

test('switched off in the middle of a pour, it stops pouring and logs it first', async () => {
  await post('/shots', {bottle: 'gin'}); // the vodka optic is still refilling
  const code = await new Promise((resolve) => {
    server.on('exit', resolve);
    server.kill('SIGTERM');
  });
  expect(code).toBe(0);
  expect(pours()).toHaveLength(2);
});
