// Vite import.meta.glob pulls in every asset under these folders and maps
// filename (no extension) -> resolved URL, so new images just need to be
// dropped in the folder - no import list to maintain by hand.
const drinkModules = import.meta.glob('./assets/drinks/*.webp', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

const bottleModules = import.meta.glob('./assets/bottles/*.webp', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

function toNameMap(modules: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const path in modules) {
    const fileName = path.split('/').pop() || '';
    const name = fileName.replace('.webp', '');
    map[name] = modules[path];
  }
  return map;
}

export const drinkImages = toNameMap(drinkModules);
export const bottleImages = toNameMap(bottleModules);

export const fallbackDrinkImage = drinkImages['drink'];
export const fallbackBottleImage = bottleImages['bottle'];

import aiDrinkArt from './assets/ai-drink.svg';

// 'bottle:vodka' points at a bottle picture (shot mode); anything else is a drink picture.
export function recipeImage(recipe: {imageUrl?: string}): string {
  if (recipe.imageUrl === 'ai') return aiDrinkArt;
  if (recipe.imageUrl && recipe.imageUrl.startsWith('bottle:')) {
    return bottleImages[recipe.imageUrl.slice(7).toLowerCase()] || fallbackBottleImage;
  }
  return (recipe.imageUrl && drinkImages[recipe.imageUrl]) || fallbackDrinkImage;
}

// AI drinks come without a picture: borrow one of the right colour. Juices
// decide how a drink looks, so they are tried before the spirits.
const AI_PICTURES: [RegExp, string][] = [
  [/cranberry/i, 'cranberry_lime'],
  [/orange/i, 'screwdriver'],
  [/coke|cola/i, 'rum_coke'],
  [/syrup/i, 'mikahakkinen'],
  [/lime/i, 'ginrickey'],
  [/whisk|jaloviina|rum/i, 'whiskey'],
  [/tequila/i, 'margarita'],
  [/gin|tonic/i, 'gin_tonic'],
  [/vodka/i, 'vodka'],
];

export function aiDrinkPicture(ingredients: {name: string}[]): string {
  const has = (pattern: RegExp) => ingredients.some((ing) => pattern.test(ing.name));
  if (has(/cranberry/i) && has(/orange/i)) return 'tequila_sunrise';
  const hit = AI_PICTURES.find(([pattern]) => has(pattern));
  return hit ? hit[1] : 'drink';
}
