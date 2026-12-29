import {useEffect, useRef, useState} from 'preact/hooks';

// A number that moves to its target like a weight on a critically damped
// spring: it keeps the speed it was given, slows down softly and never
// overshoots from rest. Exact for any frame length, so a slow frame on the Pi
// only skips ahead.
const STIFFNESS = 12; // 1/s: about 0.4 s to settle

export function useSpring(initial: number) {
  const [position, setPosition] = useState(initial);
  const [spring] = useState(() => ({at: initial, speed: 0, goal: initial, frame: 0}));

  const api = useRef({
    target: () => spring.goal,
    // Stops where it is and says where that is.
    hold() {
      cancelAnimationFrame(spring.frame);
      spring.speed = 0;
      spring.goal = spring.at;
      return spring.at;
    },
    set(value: number) {
      cancelAnimationFrame(spring.frame);
      spring.at = spring.goal = value;
      spring.speed = 0;
      setPosition(value);
    },
    to(goal: number, speed?: number) {
      cancelAnimationFrame(spring.frame);
      spring.goal = goal;
      if (speed !== undefined) spring.speed = speed;
      let before = performance.now();
      const step = (now: number) => {
        const dt = Math.min(Math.max(now - before, 0) / 1000, 0.05);
        before = now;
        const off = spring.at - spring.goal;
        const push = (spring.speed + STIFFNESS * off) * dt;
        const decay = Math.exp(-STIFFNESS * dt);
        spring.speed = (spring.speed - STIFFNESS * push) * decay;
        spring.at = spring.goal + (off + push) * decay;
        const done = Math.abs(spring.at - spring.goal) < 0.002 && Math.abs(spring.speed) < 0.02;
        if (done) {
          spring.at = spring.goal;
          spring.speed = 0;
        } else spring.frame = requestAnimationFrame(step);
        setPosition(spring.at);
      };
      spring.frame = requestAnimationFrame(step);
    },
  }).current;

  useEffect(() => () => cancelAnimationFrame(spring.frame), []);

  return {position, ...api};
}
