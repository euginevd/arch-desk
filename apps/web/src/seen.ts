import { useState } from "react";

// Which messages someone has seen, kept in this browser. It's only for the marks beside new ones, so
// the server doesn't need to know, and a browser that won't keep it shows every one as new.

/** Ids go once there are more than this: the inbox itself holds fewer. */
const KEPT = 200;
const key = (email: string) => `arch-desk.seen.${email}`;

function read(email: string): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(key(email)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** What this person had seen when the page opened, and a way to save what they've seen since. */
export function useSeen(email: string) {
  const [before] = useState(() => new Set(read(email)));
  return {
    before,
    saw: (ids: readonly string[]) => {
      try {
        const all = [...new Set([...ids, ...read(email)])].slice(0, KEPT);
        window.localStorage.setItem(key(email), JSON.stringify(all));
      } catch {
        // Full, or switched off. They stay marked as new.
      }
    },
  };
}
