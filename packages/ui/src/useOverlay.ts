import { type RefObject, useEffect, useEffectEvent } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled)",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "summary",
  "[tabindex]",
]
  .map((each) => `${each}:not([tabindex="-1"])`)
  .join(",");

const onTop = (box: HTMLElement) =>
  [...document.querySelectorAll('[aria-modal="true"]')].at(-1) === box;

interface Overlay {
  onClose: () => void;
  /** Keep Tab inside until it closes. Off for a panel that sits beside a usable page. */
  trap: boolean;
}

/**
 * Focus for anything that opens over a page. It goes to the `data-autofocus` control, or the
 * box itself, then back to where it was on close. Escape closes it, while focus is inside.
 */
export function useOverlay(box: RefObject<HTMLElement | null>, { onClose, trap }: Overlay) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const element = box.current;
    if (!element || event.defaultPrevented) return;
    // A button that switches itself off while it works drops focus on the page behind. The dialog
    // on top still takes the keys then, or nobody could close it from the keyboard.
    const lost = trap && document.activeElement === document.body && onTop(element);
    if (!lost && !element.contains(document.activeElement)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !trap) return;
    const stops = [...element.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = stops[0];
    const last = stops.at(-1);
    const at = document.activeElement;
    if (!first || !last) {
      event.preventDefault();
    } else if (lost) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && (at === first || at === element)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && at === last) {
      event.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const before = document.activeElement;
    (element.querySelector<HTMLElement>("[data-autofocus]") ?? element).focus();
    const listen = (event: KeyboardEvent) => {
      onKeyDown(event);
    };
    document.addEventListener("keydown", listen);
    return () => {
      document.removeEventListener("keydown", listen);
      // Leave focus alone if the person has already moved it somewhere else.
      const at = document.activeElement;
      const moved = at !== null && at !== document.body && !element.contains(at);
      if (!moved && before instanceof HTMLElement) before.focus();
    };
  }, [box]);
}
