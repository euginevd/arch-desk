import { useCallback } from "react";
import { useLoaded } from "./use-loaded";
import { usePoll } from "./use-poll";

const EVERY_MS = 30_000;

/**
 * How many messages this person hasn't read, kept up to date. `look` asks again now. While `on` is
 * false it asks nothing. One it can't get leaves the count as it was: it's only a hint.
 */
export function useUnread(get: () => Promise<number>, on: boolean) {
  const load = useCallback(() => (on ? get() : Promise.resolve(0)), [get, on]);
  const { data, reload } = useLoaded(load);
  usePoll(reload, on, EVERY_MS);
  const look = useCallback(() => {
    reload().catch(() => undefined);
  }, [reload]);
  return { unread: data ?? 0, look };
}
