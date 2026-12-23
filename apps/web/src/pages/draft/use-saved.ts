import { useCallback, useEffect, useRef, useState } from "react";
import type { Say } from "./words";

/** How long after the last key it's saved. */
const REST_MS = 700;

/**
 * Saves a section's words as they're typed. They're marked "Check this" until the person says
 * they're right. If someone else changes the section meanwhile, it stops until they pick.
 */
export function useSaved(
  section: string,
  /** What the section says now. */
  text: string | null,
  words: string,
  onType: Say,
  /** Off while the words aren't theirs to save yet. */
  on = true,
) {
  /** What it said when they started, or what they last saved. */
  const [base, setBase] = useState(text);
  const [sent, setSent] = useState(text);
  const [saving, setSaving] = useState(false);
  /** The words that wouldn't save, so they aren't tried again until they change. */
  const [failed, setFailed] = useState<string | null>(null);
  /** The words handed over with a button, so a late save doesn't mark them "Check this" again. */
  const [handed, setHanded] = useState<string | null>(null);
  /** The same as `base`, for someone who has waited for a save. */
  const known = useRef(text);
  const flight = useRef<Promise<unknown>>(Promise.resolve());
  const moved = text !== base && text !== sent;
  const now = words.trim();
  const due =
    on && !moved && now !== "" && now !== (base ?? "") && now !== failed && now !== handed;

  const save = useCallback(
    (to: string) => {
      setSaving(true);
      setSent(to);
      const going = onType(section, { text: to, checked: false, was: base }).then((worked) => {
        if (worked) {
          known.current = to;
          setBase(to);
        }
        setFailed(worked ? null : to);
        setSaving(false);
      });
      flight.current = going;
      return going;
    },
    [onType, section, base],
  );
  const latest = useRef<(() => void) | null>(null);
  useEffect(() => {
    latest.current =
      due && !saving
        ? () => {
            void save(now);
          }
        : null;
  });
  useEffect(() => {
    if (!due || saving) return;
    const timer = setTimeout(() => {
      void save(now);
    }, REST_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [due, saving, save, now]);
  // They went to something else before it was saved.
  useEffect(
    () => () => {
      latest.current?.();
    },
    [],
  );
  return {
    moved,
    /** Waits for a save that's on its way, and answers what the section says after it. */
    settled: async () => {
      setHanded(now);
      latest.current = null;
      await flight.current;
      return known.current;
    },
    keepMine: () => {
      known.current = text;
      setBase(text);
      setSent(text);
    },
  };
}
