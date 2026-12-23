import { useCallback } from "react";
import type { GoLivePageBody, TestingApi } from "../../api";
import { useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";

/** Each step shows as it happens, so it looks often while the analysts work. */
const WORKING_MS = 2500;
/** Someone else may have it: the other side of the review moves it on. */
const WAITING_MS = 15_000;

const working = (page: GoLivePageBody | null) => page?.stage.key === "running";

/** One system's page, kept up to date. */
export function useGoLive(api: TestingApi, design: string, review: string | null) {
  const load = useCallback(() => api.page(design, review), [api, design, review]);
  const loaded = useLoaded(load);
  const { data, reload } = loaded;
  usePoll(reload, data !== null && data.latest, working(data) ? WORKING_MS : WAITING_MS);
  return { page: data, error: loaded.error, reload };
}
