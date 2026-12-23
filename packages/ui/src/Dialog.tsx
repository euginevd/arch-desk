import { type ReactNode, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useOverlay } from "./useOverlay";

interface DialogProps {
  title: ReactNode;
  /** Escape, or the person's own way out. Clicking outside does nothing, so no work is lost. */
  onClose: () => void;
  /** The buttons at the bottom: the action, then Cancel. */
  actions?: ReactNode;
  children?: ReactNode;
}

/**
 * Asks one question over the page. Render it only while it's open. Focus starts on the control
 * marked `data-autofocus`, stays inside, and goes back where it was.
 */
export function Dialog({ title, onClose, actions, children }: DialogProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useOverlay(box, { onClose, trap: true });
  return createPortal(
    <div className="scrim">
      <div
        ref={box}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <h2 id={id}>{title}</h2>
        {children}
        {actions && <div className="actions">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
