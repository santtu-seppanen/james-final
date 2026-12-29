const fs = require('fs');
const os = require('os');
const path = require('path');
const {takeDose} = require('./levels');

let dir;
let file;
const write = (bottles) => fs.writeFileSync(file, JSON.stringify(bottles));
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const vodka = (capacity) => ({name: 'vodka', serving: 25, capacity, originalCapacity: 700});
const gin = (capacity) => ({name: 'gin', serving: 50, capacity, originalCapacity: 700});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'levels-'));
  file = path.join(dir, 'bottles_config.json');
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(dir, {recursive: true});
});

it('saves each dose at once', () => {
  write([vodka(700), gin(600)]);
  expect(takeDose(file, 0, 'vodka', 25, [])).toEqual([vodka(675), gin(600)]);
  takeDose(file, 0, 'vodka', 25, []);
  expect(read()).toEqual([vodka(650), gin(600)]);
});

it('keeps what the cloud wrote during the pour', () => {
  const stale = [vodka(100), gin(600)];
  write([vodka(700), {...gin(500), name: 'rum'}]);
  takeDose(file, 0, 'vodka', 25, stale);
  expect(read()).toEqual([vodka(675), {...gin(500), name: 'rum'}]);
});

it('leaves a bottle swapped in mid-pour alone', () => {
  write([gin(700)]);
  expect(takeDose(file, 0, 'vodka', 25, [vodka(100)])).toEqual([gin(700)]);
  expect(read()).toEqual([gin(700)]);
});

it('goes on from memory when the file is broken', () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  fs.writeFileSync(file, '[{');
  takeDose(file, 0, 'vodka', 25, [vodka(100)]);
  expect(read()).toEqual([vodka(75)]);
});
