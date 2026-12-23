import { useCallback } from "react";
import type { Unread } from "./api";
import { useLoaded } from "./use-loaded";
import { usePoll } from "./use-poll";

const EVERY_MS = 30_000;

const NONE: readonly Unread[] = [];

/**
 * The messages this person hasn't read, kept up to date. `look` asks again now. While `on` is
 * false it asks nothing. One it can't get leaves them as they were: it's only a hint.
 */
export function useUnread(get: () => Promise<readonly Unread[]>, on: boolean) {
  const load = useCallback(() => (on ? get() : Promise.resolve(NONE)), [get, on]);
  const { data, reload } = useLoaded(load);
  usePoll(reload, on, EVERY_MS);
  const look = useCallback(() => {
    reload().catch(() => undefined);
  }, [reload]);
  return { unread: data ?? NONE, look };
}
