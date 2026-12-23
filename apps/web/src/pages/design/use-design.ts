import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, problem, type ReviewApi, type ReviewedDesign } from "../../api";

/** How long between looks while the agents work, and while it's waiting on something else. */
const WORKING_MS = 3_000;
const WAITING_MS = 12_000;

const pause = ({ review, waiting, threatModel }: ReviewedDesign): number | null =>
  review?.status === "running" ||
  (review?.status === "queued" && !waiting) ||
  threatModel?.asked?.status === "waiting" ||
  threatModel?.asked?.status === "running"
    ? WORKING_MS
    : // A new version can come in while an architect is deciding.
      waiting || review?.status === "drafted"
      ? WAITING_MS
      : null;

/**
 * The design, kept up to date while something is happening to it. It stops looking when nothing
 * is, or when the tab is hidden, and looks once more when the person comes back to it.
 */
export function useDesign(api: ReviewApi, id: string, version: number | null) {
  const [page, setPage] = useState<ReviewedDesign | null>(null);
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);
  const tag = useRef<string | null>(null);
  const asked = useRef(0);
  const shown = useRef(0);

  const load = useCallback(async () => {
    const turn = ++asked.current;
    const found = await api.open(id, version, tag.current);
    // A slow answer never covers a newer one.
    if (turn < shown.current) return;
    shown.current = turn;
    setError(null);
    if (!found) return;
    tag.current = found.tag;
    setPage(found.page);
  }, [api, id, version]);

  const every = page && pause(page);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      clearTimeout(timer);
      let next = every;
      try {
        await load();
      } catch (caught) {
        if (!live) return;
        const missing = caught instanceof ApiError && caught.status === 404;
        setError({ message: problem(caught), missing });
        next = missing ? null : WAITING_MS;
      }
      if (live) plan(next);
    };
    const plan = (ms: number | null) => {
      clearTimeout(timer);
      if (ms !== null && !document.hidden) timer = setTimeout(() => void look(), ms);
    };
    const seen = () => {
      if (document.hidden) clearTimeout(timer);
      else void look();
    };
    document.addEventListener("visibilitychange", seen);
    if (shown.current === 0) void look();
    else plan(every);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [load, every]);

  return { page, error, reload: load };
}
