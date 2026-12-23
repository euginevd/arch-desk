import { useEffect, useEffectEvent } from "react";

/** Runs `work` every so often while `on`. It waits while the tab is hidden or the last is still going. */
export function usePoll(on: boolean, work: () => Promise<unknown>, everyMs = 4000): void {
  const run = useEffectEvent(work);
  useEffect(() => {
    if (!on) return;
    let busy = false;
    const timer = setInterval(() => {
      if (busy || document.hidden) return;
      busy = true;
      // One missed answer isn't worth a message: the next one comes in seconds.
      void run()
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    }, everyMs);
    return () => {
      clearInterval(timer);
    };
  }, [on, everyMs]);
}
