import {useContext, useLayoutEffect, useMemo, useRef, useState} from 'preact/hooks';
import {StageRotation} from '../stageRotation';
import type {Recipe} from '../types';
import {recipeImage} from '../images';
import {useSpring} from '../spring';
import {PX_PER_DRINK, drinksFor} from '../swipe';
import {drinkColor, rgbString} from '../drinkColor';
import {Icon} from './Icon';

interface Props {
  recipes: Recipe[];
  index: number;
  onIndex: (index: number) => void;
}

// A ring of drink pictures seen at an angle: the drink in front is big and
// glowing, the rest curve away behind it. No cards, no frames. Only the
// front drink is named, with its ingredients underneath. Whatever is in
// front is what the Pour button serves.
const TAP_SLOP_PX = 18;
const GAP_FRACTION = 0.05; // empty space between neighbouring drinks, of the width
const SCALE_MIN = 0.5;
const SCALE_RANGE = 0.5;
const FLING_S = 0.15; // a flick carries on as far as the finger would go in this time
const MAX_FLING = 4; // drinks
const MAX_SPEED = 8; // drinks a second handed to the ring when the finger lifts
// Only this many drinks each side of the front one are drawn: the Pi has no GPU
// help, and the small ones at the back cost as much to move.
const SHOWN_EACH_SIDE = 3;

const wrap = (n: number, count: number) => ((n % count) + count) % count;

// Where each drink sits on the ring, as an angle (0 = front, 2π = back round
// to the front again). Drinks are placed one after another along the ellipse
// so the empty space between neighbouring pictures is `gap` everywhere, front
// and back alike; the ring's width is then found so that the last gap closes
// exactly on the front drink: it grows or shrinks to fit however many drinks
// there are. Returns the angles for slots 0..count (slot `count` is 2π) and
// the half width of the ring.
function layOutRing(count: number, imageSize: number, gap: number, radiusY: number) {
  const sizeAt = (angle: number) => imageSize * (SCALE_MIN + (SCALE_RANGE * (Math.cos(angle) + 1)) / 2);
  const DT = 0.004;
  // Walk round the ring for a given half width; returns the angle after `count` drinks.
  const walk = (radiusX: number, angles?: number[]) => {
    let angle = 0;
    angles?.push(0);
    for (let i = 0; i < count; i++) {
      const from = angle;
      let arc = 0;
      while (angle < 2 * Math.PI + 0.5) {
        const mid = angle + DT / 2;
        arc += Math.hypot(radiusX * Math.cos(mid), radiusY * Math.sin(mid)) * DT;
        angle += DT;
        if (arc >= (sizeAt(from) + sizeAt(angle)) / 2 + gap) break;
      }
      angles?.push(angle);
    }
    return angle;
  };
  // The walk ends earlier the wider the ring, so bisect on the width.
  let lo = 1;
  let hi = (count * (imageSize + gap)) / 2; // far wider than needed
  for (let n = 0; n < 30; n++) {
    const mid = (lo + hi) / 2;
    if (walk(mid) > 2 * Math.PI) lo = mid;
    else hi = mid;
  }
  const radiusX = (lo + hi) / 2;
  const angles: number[] = [];
  walk(radiusX, angles);
  // Spread the tiny leftover so slot `count` is exactly the front again.
  const end = angles[count];
  return {radiusX, angles: angles.map((a, i) => (a * 2 * Math.PI) / end || (i === 0 ? 0 : a))};
}

export function RecipeCarousel({recipes, index, onIndex}: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({w: 0, h: 0});
  const rotation = useContext(StageRotation);
  const finger = useRef<{start: number; from: number; moved: boolean; px: number; trail: {px: number; at: number}[]} | null>(null);
  const justDragged = useRef(false);
  const count = recipes.length;
  const hasCards = count > 0;
  const front = hasCards ? wrap(index, count) : 0;
  // Which drink is in front, counted round and round without wrapping, so the
  // ring can be animated between any two of them.
  const spin = useSpring(front);
  const spun = useRef(count);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);

  // Turns the shortest way to a drink chosen elsewhere (a tap, "surprise me").
  useLayoutEffect(() => {
    if (!hasCards) return;
    if (spun.current !== count) {
      spun.current = count;
      spin.set(front);
      return;
    }
    let turn = wrap(front - spin.target(), count);
    if (turn > count / 2) turn -= count;
    if (turn !== 0) spin.to(spin.target() + turn);
  }, [front, count]);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setSize({w: el.clientWidth, h: el.clientHeight});
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasCards]);

  const imageSize = Math.min(size.w * 0.46, size.h * 0.52, 230);
  const spread = Math.min(1, (count - 1) / 8);
  // With only two the other one is straight behind: lift it into view.
  const radiusY = count === 2 ? imageSize * 0.42 : size.h * (0.06 + 0.14 * spread);
  const gap = size.w * GAP_FRACTION;
  const ring = useMemo(
    () => (count > 0 && size.w > 0 ? layOutRing(count, imageSize, gap, radiusY) : {radiusX: 0, angles: [0, 2 * Math.PI]}),
    [count, imageSize, gap, radiusY, size.w],
  );

  // Puts every drink where it belongs when `position` drinks have gone by
  // (fractional while turning). Written straight to the elements: rendering the
  // whole ring again for every frame is too slow on the Pi.
  function draw(position: number) {
    for (let i = 0; i < count; i++) {
      const card = cards.current[i];
      if (!card) continue;
      // How many drinks round the ring this one is from the front, then the
      // angle between the two slots it is between.
      const slot = wrap(i - position, count);
      const shown = Math.min(slot, count - slot) <= SHOWN_EACH_SIDE + 0.5;
      card.style.visibility = shown ? '' : 'hidden';
      if (!shown) continue;
      const j = Math.min(Math.floor(slot), count - 1);
      const angle = ring.angles[j] + (ring.angles[j + 1] - ring.angles[j]) * (slot - j);
      const depth = (Math.cos(angle) + 1) / 2; // 1 at the front, 0 at the back
      const x = Math.sin(angle) * ring.radiusX;
      const y = (Math.cos(angle) - 0.35) * radiusY;
      const scale = SCALE_MIN + SCALE_RANGE * depth;
      card.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${scale})`;
      card.style.opacity = i === front ? '1' : String(0.6 + 0.4 * depth);
      card.style.zIndex = String(Math.round(depth * 100));
    }
  }
  // After every render, and on every frame of a turn.
  useLayoutEffect(() => {
    spin.onFrame = draw;
    draw(spin.value());
  });

  if (count === 0) {
    return (
      <div className="empty-state" role="status">
        <Icon name="bottle" size={64} />
        <h2>Nothing can be poured right now</h2>
        <p>The bottles these drinks need are empty - ask for a refill.</p>
      </div>
    );
  }

  const current = recipes[front];

  // Along the portrait horizontal, whatever the screen is doing underneath.
  const along = (e: PointerEvent) => (rotation === 90 ? e.clientY : rotation === 270 ? -e.clientY : e.clientX);

  function onPointerDown(e: PointerEvent) {
    // A finger on a turning ring catches it where it is.
    finger.current = {start: along(e), from: spin.hold(), moved: false, px: 0, trail: [{px: 0, at: e.timeStamp}]};
  }
  function onPointerMove(e: PointerEvent) {
    const f = finger.current;
    if (!f) return;
    f.px = along(e) - f.start;
    f.trail.push({px: f.px, at: e.timeStamp});
    while (f.trail.length > 2 && e.timeStamp - f.trail[0].at > 100) f.trail.shift();
    if (Math.abs(f.px) > TAP_SLOP_PX) f.moved = true;
    // Less the slop, so the ring doesn't jump when the drag begins.
    if (f.moved) spin.set(f.from - (f.px - Math.sign(f.px) * Math.min(Math.abs(f.px), TAP_SLOP_PX)) / PX_PER_DRINK);
  }
  // The kiosk's browser calls a quick swipe off (pointercancel) just before the
  // finger lifts, so that ends one like any other.
  function onPointerEnd(e: PointerEvent) {
    const f = finger.current;
    finger.current = null;
    if (!f) return;
    if (!f.moved) {
      // Only a touch: back to the drink in front, the shortest way.
      let turn = wrap(front - Math.round(f.from), count);
      if (turn > count / 2) turn -= count;
      spin.to(Math.round(f.from) + turn);
      return;
    }
    // px a second over the last moments; nothing if the finger had stopped.
    const first = f.trail[0];
    const last = f.trail[f.trail.length - 1];
    const speed = e.timeStamp - last.at > 80 || last.at === first.at ? 0 : ((last.px - first.px) * 1000) / (last.at - first.at);
    const turns = Math.max(-MAX_FLING, Math.min(MAX_FLING, drinksFor(f.px + speed * FLING_S)));
    const target = Math.round(f.from) - turns;
    spin.to(target, Math.max(-MAX_SPEED, Math.min(MAX_SPEED, -speed / PX_PER_DRINK)));
    onIndex(wrap(target, count));
    // Swallow the click that follows a drag.
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 50);
  }

  return (
    <div className="carousel">
      <div
        className="orbit"
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}>
        {size.w > 0 &&
          recipes.map((recipe, i) => {
            const isFront = i === front;
            return (
              <button
                key={recipe.name ?? recipe.friendlyname}
                ref={(card) => {
                  cards.current[i] = card;
                }}
                className={`orbit__card${isFront ? ' orbit__card--front' : ''}`}
                style={{['--drink' as string]: rgbString(drinkColor(recipe)), width: `${imageSize}px`}}
                tabIndex={isFront ? -1 : 0}
                onClick={() => {
                  if (!justDragged.current && !isFront) onIndex(i);
                }}
                aria-label={isFront ? recipe.friendlyname : `Show ${recipe.friendlyname}`}>
                <img src={recipeImage(recipe)} alt="" draggable={false} />
              </button>
            );
          })}
      </div>

      <div className="orbit__info" aria-live="polite">
        <p className="orbit__title">{current.friendlyname}</p>
        <p className="orbit__ingredients">{current.subtitle ?? current.ingredients.map((ing) => (ing.manual ? `${ing.name} (by hand)` : ing.name)).join(' · ')}</p>
      </div>
    </div>
  );
}
