import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { LogOut } from "lucide-react";
import { useState } from "react";
import type { Api, Me } from "../api";
import { TopBar } from "../components/TopBar";

interface DeskShellProps {
  api: Api;
  me: Me;
  onSignedOut: () => void;
}

// The architect desk's landing for now: who you are. Customers, runs and sign-off build on this.
export function DeskShell({ api, me, onSignedOut }: DeskShellProps) {
  const heading = useFocusHeading();
  const [leaving, setLeaving] = useState(false);
  const firstName = me.name.split(" ")[0] ?? me.name;

  async function signOut() {
    setLeaving(true);
    try {
      await api.signOut();
    } finally {
      onSignedOut();
    }
  }

  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <TopBar home={`/${api.side}`}>
        <div className="topbar-user">
          <span className="who">
            <span className="who-name">{me.name}</span>
            <span className="who-role">Architect</span>
          </span>
          <button
            type="button"
            className="button ghost"
            disabled={leaving}
            onClick={() => void signOut()}
          >
            <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </TopBar>
      <main className="shell-main" id="main">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          Welcome, {firstName}
        </h1>
        <p className="shell-lede">
          You&apos;re signed in to the architect desk. Customers, runs waiting for sign-off and
          module flags come next.
        </p>
      </main>
    </div>
  );
}
