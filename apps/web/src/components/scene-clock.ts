import { useEffect, useState } from "react";

/** No moving pictures, please. A browser that can't say counts as one that said so. */
const prefersStill = () =>
  typeof window.matchMedia !== "function" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where a looping picture is, in milliseconds. With reduced motion it stays at `still`. */
export function useSceneClock(loop: number, still: number): number {
  const [at, setAt] = useState(() => (prefersStill() ? still : 0));
  useEffect(() => {
    if (prefersStill()) return;
    let frame = 0;
    const start = performance.now() + 500; // The page rises in first.
    const tick = (now: number) => {
      setAt(Math.max(0, now - start) % loop);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [loop]);
  return at;
}

/** From 0 to 1 between two times, starting and stopping gently. */
export function between(at: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
