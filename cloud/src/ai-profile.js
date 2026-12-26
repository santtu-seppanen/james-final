// A new drink profile from a few words about the evening, by Claude. The
// answer is never trusted as it is: parseProfile() makes sure it fits the rack.

import {DRINKS} from './catalog.js';
import {NEEDS_25} from './profiles.js';
import validate from '../shared/config-validate.js';
import fizzy from '../shared/fizzy.js';

const {bottleKey, MAX_SLOTS} = validate;
const DEFAULT_MODEL = 'claude-sonnet-5-6';
const PICTURES = Object.keys(DRINKS);

// What may go in a slot: what the ready-made drinks use and what the config
// lists, less the fizzy ones.
export function allowedBottles(available = []) {
  const byKey = new Map();
  const catalog = Object.values(DRINKS).flatMap((d) => d.ingredients.filter((i) => !i.manual).map((i) => i.name));
  for (const name of [...available, ...catalog]) {
    if (bottleKey(name) !== 'EMPTY' && !fizzy.isFizzy(name) && !byKey.has(bottleKey(name))) byKey.set(bottleKey(name), name);
  }
  return [...byKey.values()];
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Returns {profile: {name, description, bottles, drinks}} or {error}.
export function parseProfile(input, allowed) {
  const byKey = new Map(allowed.map((n) => [bottleKey(n), n]));
  const name = text(input?.name, 40);
  if (!name) return {error: 'the profile has no name'};

  const bottles = Array.isArray(input.bottles) ? input.bottles.map((b) => byKey.get(bottleKey(b))) : [];
  if (!bottles.length || bottles.length > MAX_SLOTS || bottles.includes(undefined)) {
    return {error: `bottles must be 1-${MAX_SLOTS} names from the list`};
  }

  if (!Array.isArray(input.drinks) || input.drinks.length < 1 || input.drinks.length > 8) return {error: 'there must be 1-8 drinks'};
  const used = new Set();
  const drinks = [];
  for (const d of input.drinks) {
    const friendlyname = text(d?.friendlyname, 60);
    if (!friendlyname || !Array.isArray(d.ingredients) || !d.ingredients.length || d.ingredients.length > 10) {
      return {error: 'every drink needs a name and ingredients'};
    }
    const seen = new Set();
    const ingredients = [];
    for (const ing of d.ingredients) {
      const raw = text(ing?.name, 60);
      const key = bottleKey(raw);
      const ml = Math.round(Number(ing?.serving));
      if (!raw || !(ml > 0) || ml > 500 || seen.has(key)) return {error: `${friendlyname}: bad or repeated ingredient`};
      seen.add(key);
      const inRack = bottles.find((b) => bottleKey(b) === key);
      if (inRack) {
        // To what the optics can do.
        const unit = NEEDS_25.has(inRack) ? 25 : 50;
        ingredients.push({name: inRack, serving: Math.max(unit, Math.round(ml / unit) * unit)});
        used.add(inRack);
      } else if (ing.manual || fizzy.isFizzy(raw)) {
        ingredients.push({name: raw.toLowerCase(), serving: ml, manual: true});
      } else {
        return {error: `${friendlyname}: ${raw} is not one of the six bottles`};
      }
    }
    if (ingredients.every((i) => i.manual)) return {error: `${friendlyname}: nothing for the machine to pour`};
    drinks.push({
      friendlyname,
      garnish: text(d.garnish, 60),
      picture: PICTURES.includes(d.picture) ? d.picture : PICTURES[0],
      ingredients,
    });
  }
  const idle = [...new Set(bottles)].filter((b) => !used.has(b));
  if (idle.length) return {error: `no drink uses ${idle.join(', ')}`};
  return {profile: {name, description: text(input.description, 160), bottles, drinks}};
}

const object = (properties) => ({type: 'object', additionalProperties: false, required: Object.keys(properties), properties});
const string = (description) => ({type: 'string', description});

function schemaFor(allowed) {
  return object({
    name: string('Short, fun name of the profile, at most 40 characters.'),
    description: string('One sentence about the evening.'),
    bottles: {type: 'array', description: `One entry per slot, 1-${MAX_SLOTS}; a bottle may be listed twice.`, items: {type: 'string', enum: allowed}},
    drinks: {
      type: 'array',
      description: 'Usually 4-6 drinks.',
      items: object({
        friendlyname: string('Name of the drink.'),
        garnish: string('Fruit or other garnish in English, e.g. "Lime wedge", or empty.'),
        picture: {type: 'string', enum: PICTURES, description: 'The ready-made picture that looks most like this drink.'},
        ingredients: {
          type: 'array',
          items: object({
            name: string('A bottle from "bottles", or a mixer added by hand.'),
            serving: {type: 'integer', description: 'ml'},
            manual: {type: 'boolean', description: 'true for what the guest adds by hand.'},
          }),
        },
      }),
    },
  });
}

function prompt(wish, allowed) {
  return `You plan drinks for James, a party robot with six upside-down bottles in optics.

The host describes the evening like this:
<evening>
${wish}
</evening>

Make a drink profile for it: fill the ${MAX_SLOTS} slots of the rack and give 4-6 drinks that are good with them. Every bottle must be used in at least one drink. The same bottle may take two or more slots when a lot of it will go. If the host only wants a drink or two, use fewer slots and drinks.
- Rack bottles come only from this list: ${allowed.join(', ')}.
- Amounts from the rack are multiples of 50 ml, except limejuice and syrup, which are multiples of 25 ml.
- Carbonated mixers (tonic, cola, soda, sparkling wine...) never go in the rack: list them as ingredients with manual true.
- Write the ingredient names in English. The profile's name and description go in the language of the host's text.`;
}

export class AiError extends Error {}

export async function inventProfile(wish, available, env, fetchImpl = fetch) {
  const allowed = allowedBottles(available);
  const model = env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  const messages = [{role: 'user', content: prompt(wish, allowed)}];
  let problem = '';
  // One more go if the answer doesn't fit the rack.
  for (let attempt = 0; attempt < 2; attempt++) {
    const headers = {'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01'};
    const body = {
      model,
      max_tokens: 16000,
      output_config: {effort: 'low', format: {type: 'json_schema', schema: schemaFor(allowed)}},
      messages,
    };
    // Should a safety classifier decline, the API answers with another model.
    if (model === DEFAULT_MODEL) {
      headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
      body.fallbacks = 'default';
    }
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {method: 'POST', headers, body: JSON.stringify(body)});
    if (!res.ok) {
      console.error(`Anthropic API ${res.status}: ${await res.text()}`);
      throw new AiError(`the AI service answered ${res.status}`);
    }
    const data = await res.json();
    const answer = (data.content ?? []).filter((b) => b.type === 'text').pop();
    if (data.stop_reason !== 'end_turn' || !answer) throw new AiError(`no list came back (${data.stop_reason})`);
    let result;
    try {
      result = parseProfile(JSON.parse(answer.text), allowed);
    } catch (e) {
      result = {error: 'the answer was not JSON'};
    }
    if (result.profile) return result.profile;
    problem = result.error;
    // The thinking blocks go back as they came.
    messages.push({role: 'assistant', content: data.content}, {role: 'user', content: `That doesn't work: ${problem}. Give the whole profile again, fixed.`});
  }
  throw new AiError(problem);
}
