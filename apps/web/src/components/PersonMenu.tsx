import { Avatar, useEscape } from "@arch-desk/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Me, SessionApi } from "../api";
import { PROJECT_URL } from "../local";
import { LIBRARY } from "../menu";
import { href } from "../route";
import { WorkspaceTile } from "./WorkspaceTile";

interface PersonMenuProps {
  api: SessionApi;
  me: Me;
  onSignedOut: () => void;
}

/** The person and their company at the top right, and what opens from there. */
export function PersonMenu({ api, me, onSignedOut }: PersonMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useEscape(
    box,
    useCallback(() => {
      setOpen(false);
      button.current?.focus();
    }, []),
  );

  // A click or a Tab to anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const elsewhere = (event: Event) => {
      if (!(event.target instanceof Node && box.current?.contains(event.target))) close();
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
    };
  }, [open, close]);

  async function signOut() {
    setBusy(true);
    try {
      await api.signOut();
    } finally {
      onSignedOut();
    }
  }

  return (
    <div className="person" ref={box}>
      <button
        type="button"
        className="who"
        ref={button}
        aria-expanded={open}
        aria-controls="person-menu"
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Avatar name={me.name} />
        <span className="who-name">
          {me.name}
          <span className="who-detail">{me.workspace}</span>
        </span>
      </button>
      {open && (
        <section className="person-menu" id="person-menu" aria-label="You and your workspace">
          <div className="person-menu-head">
            <WorkspaceTile name={me.workspace} logo={me.logo} />
            <span>
              <b>{me.workspace}</b>
              {me.can.includes("workspace.manage") && (
                <a href={href("settings", "workspace")} onClick={close}>
                  Workspace settings
                </a>
              )}
            </span>
          </div>
          <div className="person-menu-links">
            {LIBRARY.shows(me) && (
              <a href={href(LIBRARY.id)} onClick={close}>
                {LIBRARY.label}
              </a>
            )}
            <a href={PROJECT_URL}>All portals</a>
            {me.workLogin ? (
              <span className="muted small">Signed in with your work login</span>
            ) : (
              <a href={href("passkeys")} onClick={close}>
                Your passkeys
              </a>
            )}
          </div>
          <div className="person-menu-foot">
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => void signOut()}
            >
              Sign out
            </button>
            {me.version && <small>arch-desk {me.version}</small>}
          </div>
        </section>
      )}
    </div>
  );
}
