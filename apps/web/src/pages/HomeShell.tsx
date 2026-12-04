import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { LogOut } from "lucide-react";
import { useState } from "react";
import type { Api, Me } from "../api";
import { TopBar } from "../components/TopBar";
import { ROLE_LABELS } from "../sides";

interface HomeShellProps {
  api: Api;
  me: Me;
  onSignedOut: () => void;
}

// The signed-in landing for now: who you are and where you are. The customer dashboard and the
// architect desk build on this in the next steps.
export function HomeShell({ api, me, onSignedOut }: HomeShellProps) {
  const heading = useFocusHeading();
  const [leaving, setLeaving] = useState(false);
  const desk = api.side === "desk";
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
            <span className="who-role">
              {ROLE_LABELS[me.role]}
              {me.org ? ` · ${me.org.name}` : ""}
            </span>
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
        <p className="eyebrow">{desk ? "Architect desk" : (me.org?.name ?? "Customer console")}</p>
        <h1 ref={heading} tabIndex={-1}>
          Welcome, {firstName}
        </h1>
        <p className="shell-lede">
          {desk
            ? "You're signed in to the architect desk. Customers, runs waiting for sign-off and module flags come next."
            : "You're signed in to your organisation. Your dashboard, with reviews, actions and evidence, comes next."}
        </p>
      </main>
    </div>
  );
}
