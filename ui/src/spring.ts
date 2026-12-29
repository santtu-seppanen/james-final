import {useEffect, useState} from 'preact/hooks';

// A number that moves to its target like a weight on a critically damped
// spring: it keeps the speed it was given, slows down softly and never
// overshoots from rest. Exact for any frame length, so a slow frame on the Pi
// only skips ahead.
//
// Nothing is re-rendered as it moves: `onFrame` is told each new value and
// draws it itself.
const STIFFNESS = 12; // 1/s: about 0.4 s to settle

function createSpring(initial: number) {
  let at = initial;
  let speed = 0;
  let goal = initial;
  let frame = 0;
  const spring = {
    onFrame: (_value: number) => {},
    value: () => at,
    target: () => goal,
    stop: () => cancelAnimationFrame(frame),
    // Stops where it is and says where that is.
    hold() {
      cancelAnimationFrame(frame);
      speed = 0;
      goal = at;
      return at;
    },
    set(value: number) {
      cancelAnimationFrame(frame);
      at = goal = value;
      speed = 0;
      spring.onFrame(at);
    },
    to(next: number, pushed?: number) {
      cancelAnimationFrame(frame);
      goal = next;
      if (pushed !== undefined) speed = pushed;
      let before = performance.now();
      const step = (now: number) => {
        const dt = Math.min(Math.max(now - before, 0) / 1000, 0.05);
        before = now;
        const off = at - goal;
        const push = (speed + STIFFNESS * off) * dt;
        const decay = Math.exp(-STIFFNESS * dt);
        speed = (speed - STIFFNESS * push) * decay;
        at = goal + (off + push) * decay;
        if (Math.abs(at - goal) < 0.002 && Math.abs(speed) < 0.02) {
          at = goal;
          speed = 0;
        } else frame = requestAnimationFrame(step);
        spring.onFrame(at);
      };
      frame = requestAnimationFrame(step);
    },
  };
  return spring;
}

export function useSpring(initial: number) {
  const [spring] = useState(() => createSpring(initial));
  useEffect(() => spring.stop, []);
  return spring;
}
