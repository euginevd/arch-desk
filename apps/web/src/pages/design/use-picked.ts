import { type RefObject, useEffect, useState } from "react";
import { type Picked, pickedIn } from "./comment-place";

/** Words someone has selected in the design, and where to put the button beside them. */
export interface Selected extends Picked {
  section: string;
  top: number;
  left: number;
}

/** A selection is still moving until it's been still this long. */
const STILL_MS = 150;

/**
 * Follows what's selected inside `root`. Each section's words are in an element with `data-words`,
 * which holds the section's id. A selection over two sections counts for the first.
 */
export function usePicked(root: RefObject<HTMLElement | null>, on: boolean): Selected | null {
  const [selected, setSelected] = useState<Selected | null>(null);
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      const chosen = document.getSelection();
      const range = chosen?.rangeCount && !chosen.isCollapsed ? chosen.getRangeAt(0) : null;
      const start = range?.startContainer;
      const element = (start instanceof Element ? start : start?.parentElement)?.closest(
        "[data-words]",
      );
      const section = element?.getAttribute("data-words");
      const picked =
        range && element && section && root.current?.contains(element)
          ? pickedIn(element, range)
          : null;
      if (!picked || !range || !section || !root.current) {
        setSelected(null);
        return;
      }
      const outer = root.current.getBoundingClientRect();
      const last = [...range.getClientRects()].at(-1);
      if (!last) {
        setSelected(null);
        return;
      }
      setSelected({
        ...picked,
        section,
        top: last.bottom - outer.top + 6,
        left: Math.max(0, Math.min(last.right - outer.left - 40, outer.width - 120)),
      });
    };
    const moved = () => {
      clearTimeout(timer);
      timer = setTimeout(look, STILL_MS);
    };
    document.addEventListener("selectionchange", moved);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", moved);
      setSelected(null);
    };
  }, [root, on]);
  return on ? selected : null;
}
