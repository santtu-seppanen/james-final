import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedBottles, inventProfile, parseProfile} from '../../src/ai-profile.js';

const BOTTLES = ['vodka', 'gin', 'rum', 'cranberry', 'limejuice', 'syrup'];
const drink = (friendlyname, ingredients) => ({friendlyname, garnish: 'Lime wedge', picture: 'gimlet', ingredients});
const good = () => ({
  name: 'Rapujuhlat',
  description: 'Laulua ja snapseja.',
  bottles: BOTTLES,
  drinks: [
    drink('A', [{name: 'vodka', serving: 40}, {name: 'cranberry', serving: 100}]),
    drink('B', [{name: 'gin', serving: 50}, {name: 'tonic', serving: 150, manual: false}]),
    drink('C', [{name: 'rum', serving: 50}, {name: 'limejuice', serving: 25}, {name: 'syrup', serving: 20}]),
  ],
});
const reply = (profile) => ({ok: true, json: async () => ({stop_reason: 'end_turn', content: [{type: 'thinking', thinking: ''}, {type: 'text', text: JSON.stringify(profile)}]})});

test('nothing fizzy or empty can be picked for the rack', () => {
  const allowed = allowedBottles(['tonic', 'coke', 'empty', 'Vodka']);
  assert.ok(allowed.includes('Vodka') && !allowed.includes('vodka'));
  assert.ok(!allowed.some((n) => ['tonic', 'coke', 'empty'].includes(n)));
});

test('an answer is fitted to the optics, fizzy things to the hand', () => {
  const {profile} = parseProfile(good(), allowedBottles());
  assert.equal(profile.drinks[0].ingredients[0].serving, 50);
  assert.equal(profile.drinks[1].ingredients[1].manual, true);
  assert.equal(profile.drinks[2].ingredients[2].serving, 25);
});

test('an answer that does not fit the rack is refused', () => {
  const idle = good();
  idle.drinks.pop();
  idle.drinks.push(drink('D', [{name: 'vodka', serving: 50}]));
  assert.match(parseProfile(idle, allowedBottles()).error, /no drink uses/);
  assert.match(parseProfile({...good(), bottles: [...BOTTLES, 'vodka']}, allowedBottles()).error, /1-6 names/);
  const twice = {name: 'x', bottles: ['vodka', 'vodka'], drinks: [drink('V', [{name: 'vodka', serving: 50}])]};
  assert.deepEqual(parseProfile(twice, allowedBottles()).profile.bottles, ['vodka', 'vodka']);
});

test('asks Sonnet 5.6 for JSON, and once more if the first answer will not do', async () => {
  const sent = [];
  const fake = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return reply(sent.length === 1 ? {...good(), bottles: []} : good());
  };
  const profile = await inventProfile('rapujuhlat', [], {ANTHROPIC_API_KEY: 'k'}, fake);
  assert.equal(profile.name, 'Rapujuhlat');
  assert.equal(sent.length, 2);
  assert.equal(sent[0].model, 'claude-sonnet-5-6');
  assert.equal(sent[0].output_config.format.type, 'json_schema');
  assert.equal(sent[0].tool_choice, undefined);
  assert.equal(sent[1].messages.length, 3);
});
