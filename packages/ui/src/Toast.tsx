import { X } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./Button";

interface ToastProps {
  /** What just happened, or null for nothing. */
  message: string | null;
  onClose: () => void;
  /** How long it stays, in milliseconds. */
  duration?: number;
}

/**
 * Says something worked, then goes. Keep it on the page and change its message, so a screen
 * reader hears each one. Pointing at it or focusing it holds it open. Errors go in a Notice,
 * which stays.
 */
export function Toast({ message, onClose, duration = 6000 }: ToastProps) {
  const [held, setHeld] = useState(false);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (message === null || held) return;
    const timer = setTimeout(() => {
      close();
    }, duration);
    return () => {
      clearTimeout(timer);
    };
  }, [message, held, duration]);

  const hold = () => {
    setHeld(true);
  };
  const release = () => {
    setHeld(false);
  };

  return createPortal(
    <div className="toast-region" role="status">
      {message !== null && (
        // Holding it open isn't an action, so it needs no role: the button inside does the work.
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions
        <div
          className="toast"
          onPointerEnter={hold}
          onPointerLeave={release}
          onFocus={hold}
          onBlur={release}
        >
          {message}
          <IconButton
            label="Dismiss"
            onClick={() => {
              release();
              onClose();
            }}
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </div>,
    document.body,
  );
}
