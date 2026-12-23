import { type RefObject, useLayoutEffect } from "react";

// On a phone a menu scrolls sideways. This keeps the open page's item in sight, without moving the
// page itself, which scrollIntoView can do.
export function useCurrentInView(menu: RefObject<HTMLElement | null>, current: string | undefined) {
  useLayoutEffect(() => {
    const box = menu.current;
    const item = box?.querySelector<HTMLElement>("[aria-current], [aria-selected='true']");
    if (!box || !item) return;
    const from = box.getBoundingClientRect();
    const at = item.getBoundingClientRect();
    if (at.left < from.left || at.right > from.right) {
      box.scrollBy({ left: at.left - from.left - 24 });
    }
  }, [menu, current]);
}
