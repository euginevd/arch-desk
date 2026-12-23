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
    const list = box.current?.querySelector("ul");
    const picked = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("a, button")) setOpen(false);
    };
    list?.addEventListener("click", picked);
    const elsewhere = (event: Event) => {
      if (!(event.target instanceof Node && box.current?.contains(event.target))) setOpen(false);
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      list?.removeEventListener("click", picked);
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
