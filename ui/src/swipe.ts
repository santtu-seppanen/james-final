// How a sideways drag turns the ring of drinks.
export const PX_PER_DRINK = 190; // about the space between two drinks: the ring follows the finger
const MIN_PX = 30; // less than this and the ring falls back

// How many drinks the ring turns when the finger lifts after `px`. Any real
// swipe turns it by one; more takes a drag most of the way to the next drink.
export function drinksFor(px: number): number {
  const length = Math.abs(px);
  if (length < MIN_PX) return 0;
  return Math.sign(px) * Math.max(1, Math.floor(length / PX_PER_DRINK + 0.35));
}
