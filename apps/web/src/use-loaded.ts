import { useCallback, useEffect, useState } from "react";
import { problem } from "./api";

/**
 * Loads something when a page opens. `load` has to stay the same between renders: a call from the
 * API, or one kept with useCallback. `set` puts in what a change answered with.
 */
export function useLoaded<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    load().then(
      (loaded) => {
        if (!live) return;
        setData(loaded);
        // An earlier try may have failed, such as a search that got no answer.
        setError(null);
      },
      (caught: unknown) => {
        if (live) setError(problem(caught));
      },
    );
    return () => {
      live = false;
    };
  }, [load]);
  const reload = useCallback(async () => {
    setData(await load());
  }, [load]);
  return { data, error, set: setData, reload };
}

/** Runs one change at a time, and keeps what went wrong with it. */
export function useChange() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Answers whether it worked. */
  const run = useCallback(async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (caught) {
      setError(problem(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}
