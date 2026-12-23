import { useEffect } from "react";

/** Between two looks at something that's moving. */
export const POLL_MS = 6000;

/**
 * Looks again every few seconds while `on` is true. It rests while the tab is hidden, and looks once
 * as soon as it's back. One that fails is left for the next. `look` has to stay the same between
 * renders. `every` is for something that changes slowly.
 */
export function usePoll(look: () => Promise<unknown>, on: boolean, every = POLL_MS): void {
  useEffect(() => {
    if (!on) return;
    let looking = false;
    const again = () => {
      if (document.hidden || looking) return;
      looking = true;
      look()
        .catch(() => undefined)
        .finally(() => {
          looking = false;
        });
    };
    const timer = setInterval(again, every);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [look, on, every]);
}
