import type {PourResult, Recipe} from './types';
import {aiDrinkPicture} from './images';

// The drink server serves this page too, so the API is on the same origin.
// `npm run dev` proxies it (vite.config.ts).
const API_BASE = import.meta.env.VITE_API_BASE || '';

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(API_BASE + path, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
  // Some answers are JSON inside a JSON string.
  const text = await response.json();
  return typeof text === 'string' ? JSON.parse(text) : text;
}

// `show` is only sent when true - the backend ignores it until show mode
// exists (issue #4), and src/features.ts keeps the button hidden till then.
export function pourByName(drinkName: string, show = false): Promise<PourResult> {
  return postJson('/drinkme', show ? {drink: drinkName, show: true} : {drink: drinkName});
}

// Shot mode: five shot glasses on the belt, filled one at a time from one bottle.
export function pourShots(bottle: string): Promise<PourResult> {
  return postJson('/shots', {bottle});
}

export function generateAiDrink(): Promise<Recipe> {
  return fetch(API_BASE + '/api/generate-drink', {method: 'POST'}).then(async (response) => {
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body.error || 'Failed to generate a drink');
    }
    const recipe = body as Recipe;
    return {...recipe, imageUrl: recipe.imageUrl || aiDrinkPicture(recipe.ingredients)};
  });
}

export function saveRecipe(name: string, recipe: Recipe): Promise<{id: string; friendlyname: string}> {
  return fetch(API_BASE + '/api/save-recipe', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({name, recipe}),
  }).then(async (response) => {
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body.error || 'Failed to save recipe');
    }
    return body;
  });
}

export function shutDown(): Promise<void> {
  return fetch(API_BASE + '/api/shutdown', {method: 'POST'}).then(async (response) => {
    if (response.ok) return;
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Could not shut down');
  });
}

export function getVersion(): Promise<{version: string}> {
  return fetch(API_BASE + '/api/version').then((r) => r.json());
}

export {API_BASE};
