import { Button, useEscape } from "@arch-desk/ui";
import { Ellipsis } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import "./More.css";

/** What isn't needed every time, behind one button. Picking anything in it closes it. */
export function More({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEscape(
    box,
    useCallback(() => {
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    }, []),
  );
  useEffect(() => {
    if (!open) return;
    const picked = (event: Event) => {
      const what =
        event.target instanceof Element && event.target.closest("#draft-more :is(a, button)");
      if (what) setOpen(false);
    };
    // On the document, so what they picked happens first. Any lower, a browser takes the list away
    // before React hears the click, and nothing happens.
    document.addEventListener("click", picked);
    const elsewhere = (event: Event) => {
      if (!(event.target instanceof Node && box.current?.contains(event.target))) setOpen(false);
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      document.removeEventListener("click", picked);
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
    };
  }, [open]);
  return (
    <div className="more" ref={box}>
      <Button
        variant="secondary"
        aria-expanded={open}
        aria-controls="draft-more"
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Ellipsis size={17} strokeWidth={1.75} aria-hidden="true" />
        More
      </Button>
      {open && <ul id="draft-more">{children}</ul>}
    </div>
  );
}
