import { useEffect, useState } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";
const FADE = 450;

/** No moving pictures, please. A browser that can't say counts as one that said so. */
const prefersStill = () =>
  typeof window.matchMedia !== "function" || window.matchMedia(REDUCED).matches;

/** The same, kept up to date: the setting can change while the page is open. */
function useStill(): boolean {
  const [still, setStill] = useState(prefersStill);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const setting = window.matchMedia(REDUCED);
    const changed = () => {
      setStill(setting.matches);
    };
    setting.addEventListener("change", changed);
    return () => {
      setting.removeEventListener("change", changed);
    };
  }, []);
  return still;
}

/** Where a looping picture is, in milliseconds. With reduced motion it stays on its last moment. */
export function useSceneClock(loop: number): number {
  const still = useStill();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (still) return;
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
  }, [loop, still]);
  return still ? loop - FADE : at;
}

/** How clearly the moving parts show: they fade out before the story starts again. */
export const fade = (at: number, loop: number) =>
  between(at, 0, FADE) * (1 - between(at, loop - FADE, loop));

/** From 0 to 1 between two times, starting and stopping gently. */
export function between(at: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
