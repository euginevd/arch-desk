import { Avatar, useEscape } from "@arch-desk/ui";
import { Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Me, SessionApi, TestAccount } from "../api";
import { firstPage, LIBRARY } from "../menu";
import { portalsOf } from "../portals";
import { go, href } from "../route";
import { WorkspaceTile } from "./WorkspaceTile";
import "./PersonMenu.css";

interface PersonMenuProps {
  api: SessionApi;
  me: Me;
  onMe: (me: Me) => void;
  onSignedOut: () => void;
}

/** The person and their company at the top right, and what opens from there. */
export function PersonMenu({ api, me, onMe, onSignedOut }: PersonMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<TestAccount[]>([]);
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

  // The demo can be seen as each role without signing out first.
  useEffect(() => {
    if (!open || !me.demo) return;
    let live = true;
    api.testAccounts().then(
      (list) => {
        if (live) setAccounts(list);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [open, api, me.demo]);

  async function signOut() {
    setBusy(true);
    try {
      await api.signOut();
    } finally {
      onSignedOut();
    }
  }

  async function seeAs(account: TestAccount) {
    setBusy(true);
    try {
      const next = await api.testSignIn(account.key);
      close();
      onMe(next);
      // Straight to the first page of their own portal.
      go(firstPage(portalsOf(next)[0] ?? "architect", next));
    } catch {
      setAccounts([]);
    } finally {
      setBusy(false);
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
          {accounts.length > 0 && (
            <>
              <h2>See the demo as</h2>
              <ul className="person-switch">
                {accounts.map((account) => (
                  <li key={account.key}>
                    <button
                      type="button"
                      disabled={busy}
                      className={account.name === me.name ? "now" : undefined}
                      onClick={() => void seeAs(account)}
                    >
                      <Avatar name={account.name} />
                      <span>
                        {account.name}
                        <small>
                          {account.label}
                          {account.name === me.name && (
                            <span className="visually-hidden">, now</span>
                          )}
                        </small>
                      </span>
                      {account.name === me.name && (
                        <Check size={16} strokeWidth={2} aria-hidden="true" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="person-menu-foot">
            {LIBRARY.shows(me) && (
              <a href={href(LIBRARY.id)} onClick={close}>
                {LIBRARY.label}
              </a>
            )}
            {me.workLogin ? (
              <span className="muted small">Signed in with your work login</span>
            ) : (
              <a href={href("passkeys")} onClick={close}>
                Your passkeys
              </a>
            )}
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          </div>
          {me.version && <p className="person-menu-version">arch-desk {me.version}</p>}
        </section>
      )}
    </div>
  );
}
