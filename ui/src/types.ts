export interface Bottle {
  name: string;
  // The backend hands some of these back as strings ("50") depending on
  // what the admin screen last saved - always go through Number() when
  // doing maths on them.
  capacity: number | string;
  originalCapacity?: number | string;
  serving: number | string;
}

export interface Ingredient {
  name: string;
  serving: number;
  manual?: boolean;
  wait?: number;
}

export interface Recipe {
  name?: string; // stable id, assigned once saved
  friendlyname: string;
  ingredients: Ingredient[];
  imageUrl?: string;
  // Optional, both set from the admin Recipes tab: what to add by hand
  // after pouring ("lime wedge"), and a hex colour that overrides the one
  // guessed from the ingredients (src/drinkColor.ts).
  garnish?: string;
  // UI-only line shown under the name instead of the ingredient list (shot mode).
  subtitle?: string;
  color?: string;
}

export interface PourResult {
  success: boolean;
  pourTime: number;
  error?: string;
}

export interface ServoStateEvent {
  servos?: boolean[];
  bottles?: Bottle[];
  drinks?: Recipe[];
  // Does the Pi reach the internet? null until it has tried.
  online?: boolean | null;
  // The pour ended early: stopped by hand, or the carriage failed.
  pourError?: string;
}
