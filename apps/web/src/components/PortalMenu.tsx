import { useEscape } from "@arch-desk/ui";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { href } from "../route";
import { type PortalId, PORTALS } from "../portals";
import "./PortalMenu.css";

interface PortalMenuProps {
  /** The portals this person's roles open. */
  portals: readonly PortalId[];
  open: PortalId;
}

/** Under the name in the header: the portal that's open, and the way to the others. */
export function PortalMenu({ portals, open: current }: PortalMenuProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEscape(
    box,
    useCallback(() => {
      setOpen(false);
      button.current?.focus();
    }, []),
  );
  useEffect(() => {
    if (!open) return;
    const elsewhere = (event: Event) => {
      if (!(event.target instanceof Node && box.current?.contains(event.target))) setOpen(false);
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
    };
  }, [open]);

  return (
    <div className="portal-menu" ref={box}>
      <button
        type="button"
        ref={button}
        aria-expanded={open}
        aria-controls="portal-menu"
        onClick={() => {
          setOpen(!open);
        }}
      >
        {PORTALS[current].name}
        <ChevronDown size={13} strokeWidth={2} aria-hidden="true" />
      </button>
      {open && (
        <ul id="portal-menu" aria-label="Portals">
          {portals.map((id) => {
            const portal = PORTALS[id];
            return (
              <li key={id}>
                <a
                  href={href(portal.page)}
                  aria-current={id === current ? "true" : undefined}
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  <span>
                    {portal.name}
                    <small>{portal.line}</small>
                  </span>
                  {id === current && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
