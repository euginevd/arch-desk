import { useCallback, useEffect } from "react";
import type { DesignComment, NewComment, ReviewApi, ReviewedDesign } from "../../api";
import { useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";

/** Someone may answer while the page is open. */
const EVERY_MS = 10_000;

/** The newest thing said that this person hasn't read. */
const newest = (comments: readonly DesignComment[]) => {
  const notes = comments.flatMap((each) => each.notes);
  if (!notes.some((each) => each.unread)) return undefined;
  return notes.reduce((last, each) => (each.at > last.at ? each : last)).id;
};

/**
 * The comments up to the version shown, kept up to date, and what a person can do with them. Seeing
 * them is reading them.
 */
export function useComments(
  api: ReviewApi,
  page: ReviewedDesign,
  onRead: () => void,
  /** The feature is on. While it's off there are none to see. */
  on: boolean,
) {
  const { id, shown } = page;
  const load = useCallback(
    () => (on ? api.comments(id, shown) : Promise.resolve([])),
    [api, id, shown, on],
  );
  const { data: list, error, reload } = useLoaded(load);
  usePoll(reload, on && list !== null, EVERY_MS);

  const last = list ? newest(list) : undefined;
  useEffect(() => {
    if (last) api.readComments(id, last).then(onRead, () => undefined);
  }, [api, id, last, onRead]);

  // It's saved by then. If this look fails, the next one brings it in.
  const look = () => reload().catch(() => undefined);
  return {
    list,
    error,
    start: async (comment: Omit<NewComment, "version">) => {
      await api.comment(id, { ...comment, version: shown });
      await look();
    },
    reply: async (comment: string, words: string) => {
      await api.replyTo(id, comment, words);
      await look();
    },
    resolve: async (comment: string, resolved: boolean) => {
      await api.resolve(id, comment, resolved);
      await look();
    },
  };
}
export type Comments = ReturnType<typeof useComments>;
