import { Button, Dialog, ErrorNotice } from "@arch-desk/ui";
import { Building2, KeyRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Me, SessionApi, TestAccount } from "../api";
import { LOCAL_SIGN_IN } from "../local";
import { passkeyProblem } from "../passkey-problem";
import { signInElsewhere } from "../work-login";

interface SignInAgainProps {
  api: SessionApi;
  me: Me;
  onSignedIn: (me: Me) => void;
  onClose: () => void;
}

/** Signing a decision, or changing who can do what, needs a sign-in from the last few minutes. */
export function SignInAgain({ api, me, onSignedIn, onClose }: SignInAgainProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<TestAccount | null>(null);

  // Closing this stops waiting for the other window.
  const waiting = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      waiting.current?.abort();
    },
    [],
  );
  const elsewhere = () => {
    waiting.current = new AbortController();
    return signInElsewhere(api, waiting.current.signal);
  };

  // In the demo there may be no passkey, so the same demo account signs in again instead.
  useEffect(() => {
    if (!LOCAL_SIGN_IN) return;
    let live = true;
    api.testAccounts().then(
      (list) => {
        if (live) setAccount(list.find((each) => each.name === me.name) ?? null);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, me.name]);

  async function signIn(work: () => Promise<Me>) {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await work());
    } catch (caught) {
      setError(passkeyProblem(caught));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Sign in again"
      onClose={onClose}
      actions={
        <>
          {me.workLogin ? (
            <Button data-autofocus disabled={busy} onClick={() => void signIn(elsewhere)}>
              <Building2 size={16} strokeWidth={1.75} aria-hidden="true" />
              {busy ? "Waiting for your sign-in…" : "Use your work login"}
            </Button>
          ) : (
            <Button
              data-autofocus
              disabled={busy}
              onClick={() => void signIn(() => api.passkeySignIn())}
            >
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              {busy ? "Signing in…" : "Use your passkey"}
            </Button>
          )}
          {account && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void signIn(() => api.testSignIn(account.key))}
            >
              Use the demo account
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p>
        This needs a sign-in from the last 10 minutes, so nobody can do it from a screen you left
        open. It carries on by itself after that.
      </p>
      {me.workLogin && (
        <p className="muted small">
          Your organisation's sign-in opens in a new window and asks who you are, even if you're
          already signed in.
        </p>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}
