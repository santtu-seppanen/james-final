// Kiosk timings (used to be admin-editable settings).
export const DONE_SECONDS = 15; // auto-return from the Done screen
export const DONE_SECONDS_BY_HAND = 40; // longer when there is still something to add

// The touchscreen is a landscape panel mounted on its side. While the
// viewport is wider than tall the whole UI is turned this many degrees
// clockwise (90 or 270 - flip it if the picture comes out upside down).
export const PORTRAIT_ROTATION: 90 | 270 = 270;
