// Browsers drop a tap when the finger slides a little, and on this screen
// fingers do. Here a touch presses the button it started on as long as it
// ends close by, right when the finger lifts.
const SLOP_PX = 40;

export function installForgivingTaps() {
  let press: {id: number; x: number; y: number; button: HTMLButtonElement} | null = null;
  let handledAt = -Infinity;

  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    press = button && {id: e.pointerId, x: e.clientX, y: e.clientY, button};
  });
  // Not on pointercancel: the kiosk's browser (WPE) sends one just before the
  // pointerup of a sliding finger. Where it really ends a touch, none follows.
  window.addEventListener('pointerup', (e) => {
    const p = press;
    press = null;
    if (!p || e.pointerId !== p.id) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX || !p.button.isConnected) return;
    handledAt = e.timeStamp;
    p.button.click();
  });
  // The browser's own click for the same touch would press it twice.
  window.addEventListener(
    'click',
    (e) => {
      if (e.isTrusted && e.timeStamp - handledAt < 500) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
