import { Avatar, useEscape } from "@arch-desk/ui";
import { KeyRound, LayoutGrid, LibraryBig, LogOut, Mail } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Me, SessionApi } from "../api";
import { PROJECT_URL } from "../local";
import { LIBRARY, PASSKEYS } from "../menu";
import { seesRequests } from "../pages/early-check/words";
import { href } from "../route";

const ICON = { size: 18, strokeWidth: 1.6, "aria-hidden": true } as const;

interface PersonMenuProps {
  api: SessionApi;
  me: Me;
  onSignedOut: () => void;
}

/** The person and their company at the top right, and what opens from there. */
export function PersonMenu({ api, me, onSignedOut }: PersonMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emails, setEmails] = useState(me.emails);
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

  // The arrow keys, Home and End go through the rows. From the button, Down opens it at the first.
  useEffect(() => {
    const menu = box.current;
    if (!menu) return;
    const move = (event: KeyboardEvent) => {
      if (!open && event.key === "ArrowDown") {
        flushSync(() => {
          setOpen(true);
        });
      } else if (!open) return;
      const rows = [...menu.querySelectorAll<HTMLElement>("[data-row]")];
      const at = rows.findIndex((row) => row === document.activeElement);
      const to = {
        ArrowDown: at + 1,
        ArrowUp: at < 0 ? rows.length - 1 : at - 1,
        Home: 0,
        End: rows.length - 1,
      }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      rows[(to + rows.length) % rows.length]?.focus();
    };
    menu.addEventListener("keydown", move);
    return () => {
      menu.removeEventListener("keydown", move);
    };
  }, [open]);

  /** It shows the choice at once, and puts it back when the server doesn't take it. */
  async function switchEmails() {
    setEmails(!emails);
    await api.setEmails(!emails).catch(() => {
      setEmails(emails);
    });
  }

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
          <span className="who-detail">{me.job}</span>
        </span>
      </button>
      {open && (
        <section className="person-menu" id="person-menu" aria-label="You and your workspace">
          <div className="person-menu-head">
            <Avatar name={me.name} />
            <span>
              <b>{me.name}</b>
              <span>{me.job}</span>
              <span>
                {me.logo && <img src={me.logo} alt="" />}
                {me.workspace}
              </span>
            </span>
          </div>
          <div className="person-menu-rows">
            {LIBRARY.shows(me) && me.setUp !== false && (
              <a data-row href={href(LIBRARY.id)} onClick={close}>
                <LibraryBig {...ICON} />
                {LIBRARY.label}
              </a>
            )}
            <a data-row href={PROJECT_URL}>
              <LayoutGrid {...ICON} />
              All portals
            </a>
          </div>
          <div className="person-menu-rows">
            {me.workLogin ? (
              <p>
                <KeyRound {...ICON} />
                Signed in with your work login
              </p>
            ) : (
              <a data-row href={href(PASSKEYS.id)} onClick={close}>
                <KeyRound {...ICON} />
                {PASSKEYS.label}
              </a>
            )}
            {me.features.includes("emails") &&
              (me.can.includes("designs.read") || seesRequests(me)) && (
                <button
                  data-row
                  type="button"
                  role="switch"
                  aria-checked={emails}
                  onClick={() => void switchEmails()}
                >
                  <Mail {...ICON} />
                  {me.can.includes("designs.read")
                    ? seesRequests(me)
                      ? "Email me about designs and requests"
                      : "Email me about designs"
                    : "Email me about requests"}
                  <small className="person-menu-now">{emails ? "On" : "Off"}</small>
                </button>
              )}
            <button data-row type="button" disabled={busy} onClick={() => void signOut()}>
              <LogOut {...ICON} />
              Sign out
            </button>
          </div>
          {/* Only for whoever looks after the app, to say which release it is. */}
          {me.version && me.roles.includes("administrator") && (
            <small className="person-menu-version">arch-desk {me.version}</small>
          )}
        </section>
      )}
    </div>
  );
}
