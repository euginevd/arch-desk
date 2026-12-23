import { X } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./Button";
import { classes } from "./classes";
import { useOverlay } from "./useOverlay";

interface DrawerProps {
  title: ReactNode;
  onClose: () => void;
  /**
   * True covers the page until it's closed, for a finding's details. False floats beside a page
   * that stays usable, for the assistant.
   */
  modal?: boolean;
  /** Before the title: whose panel it is. */
  mark?: ReactNode;
  /** Between the title and Close. */
  actions?: ReactNode;
  /** Stays put at the bottom while the rest scrolls. */
  footer?: ReactNode;
  children: ReactNode;
}

/** A panel down the right side. Render it only while it's open. */
export function Drawer({
  title,
  onClose,
  modal = true,
  mark,
  actions,
  footer,
  children,
}: DrawerProps) {
  const id = useId();
  const box = useRef<HTMLElement>(null);
  useOverlay(box, { onClose, trap: modal });
  // A dialog can't be an aside too. Beside the page, it's a part of it with its own name.
  const Tag = modal ? "section" : "aside";
  const panel = (
    <Tag
      ref={box}
      className={classes("drawer", !modal && "floating")}
      role={modal ? "dialog" : undefined}
      aria-modal={modal || undefined}
      aria-labelledby={id}
      tabIndex={-1}
    >
      <div className="drawer-head">
        {mark}
        <h2 id={id}>{title}</h2>
        {actions}
        <IconButton label="Close" onClick={onClose}>
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>
      <div className="drawer-body">{children}</div>
      {footer && <footer className="drawer-foot">{footer}</footer>}
    </Tag>
  );
  return createPortal(
    modal ? (
      <>
        {/* Clicking outside closes it. A keyboard has Escape and the Close button. */}
        <div className="scrim" aria-hidden="true" onClick={onClose} />
        {panel}
      </>
    ) : (
      panel
    ),
    document.body,
  );
}
