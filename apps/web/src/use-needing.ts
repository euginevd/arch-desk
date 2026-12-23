import { useCallback, useEffect } from "react";
import type { Home, Unread } from "./api";
import { needingYou } from "./design-words";
import { useLoaded } from "./use-loaded";
import { usePoll } from "./use-poll";

const EVERY_MS = 30_000;

/**
 * How many designs need this person, for the menu. It asks again when they go to another page, as
 * they may have just dealt with one. While `on` is false it asks nothing.
 */
export function useNeeding(
  get: () => Promise<Home>,
  on: boolean,
  unread: readonly Unread[],
  page: string,
): number {
  const load = useCallback(() => (on ? get() : Promise.resolve(null)), [get, on]);
  const { data, reload } = useLoaded(load);
  usePoll(reload, on, EVERY_MS);
  useEffect(() => {
    if (on) reload().catch(() => undefined);
  }, [on, page, reload]);
  return needingYou(data?.projectTeam, unread).length;
}
