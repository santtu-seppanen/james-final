import {useEffect, useState} from 'preact/hooks';

// Whole seconds left of `totalMs`, counted from mount. The pouring screen
// mounts once per pour, so there's no need to handle totalMs changing.
export function useCountdown(totalMs: number): number {
  const [end] = useState(() => Date.now() + totalMs);
  const [left, setLeft] = useState(() => Math.ceil(totalMs / 1000));
  useEffect(() => {
    const id = window.setInterval(() => {
      setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(id);
  }, [end]);
  return left;
}

// A 0..1 progress value advancing while `running`, over `durationMs`.
// Used for the Done screen's auto-return ring.
export function useProgress(durationMs: number, running: boolean): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const id = window.setInterval(() => {
      setProgress(Math.min(1, (Date.now() - start) / durationMs));
    }, 100);
    return () => window.clearInterval(id);
  }, [durationMs, running]);
  return running ? progress : 0;
}

