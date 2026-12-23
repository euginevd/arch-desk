import { AppShell, Badge, Button, ErrorNotice, Field, Input, Loading, Notice } from "@arch-desk/ui";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { type Me, problem as inWords, type SessionApi, type TestAccount } from "../api";
import { DemoBanner } from "../components/DemoBanner";
import { LOCAL_SIGN_IN, PROJECT_URL } from "../local";
import { passkeyProblem } from "../passkey-problem";

interface SignInPageProps {
  api: SessionApi;
  /** True while the app checks for an existing session: the card waits. */
  checking: boolean;
  /** Why the last check failed, when it wasn't simply "not signed in". */
  problem: string | null;
  /** From a one-time link to add a passkey: #/enrol/<token>. It never goes in a path. */
  token: string | null;
  onSignedIn: (me: Me) => void;
}

export function SignInPage({ api, checking, problem, token, onSignedIn }: SignInPageProps) {
  const ids = useId();
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<TestAccount[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState<{ name: string } | null>(null);
  const [label, setLabel] = useState("");
  const supported = browserSupportsWebAuthn();

  useEffect(() => {
    if (!token) return;
    let live = true;
    api.enrolment(token).then(
      (found) => {
        if (live) setEnrolling(found);
      },
      (caught: unknown) => {
        if (live) setError(passkeyProblem(caught));
      },
    );
    return () => {
      live = false;
    };
  }, [api, token]);

  useEffect(() => {
    if (!LOCAL_SIGN_IN) return;
    let live = true;
    api.testAccounts().then(
      (list) => {
        if (live) setAccounts(list);
      },
      () => {
        // No demo accounts from the server: the box just doesn't show.
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  async function signIn(key: string, work: () => Promise<Me>, words: (caught: unknown) => string) {
    setBusy(key);
    setError(null);
    try {
      const me = await work();
      // The link is spent: take it out of the address bar and the history.
      if (token) window.location.replace("#/home");
      onSignedIn(me);
    } catch (caught) {
      setBusy(null);
      setError(words(caught));
    }
  }

  const message = error ?? problem;

  return (
    <>
      {accounts.length > 0 && <DemoBanner />}
      <AppShell home="/">
        <div className="page-glow" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="signin">
          <a className="back" href={PROJECT_URL}>
            <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
            Back to the project page
          </a>
          <section className="signin-card" aria-labelledby={`${ids}-title`} aria-busy={checking}>
            <h1 id={`${ids}-title`}>Sign in to arch-desk</h1>
            <p className="page-line">
              Every design is checked against your organisation's own standards, and a person signs
              each decision.
            </p>

            {checking ? (
              <Loading>Checking your sign-in…</Loading>
            ) : (
              <>
                {enrolling && token ? (
                  <form
                    className="signin-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void signIn(
                        "enrol",
                        () => api.addPasskey(token, label.trim()),
                        passkeyProblem,
                      );
                    }}
                  >
                    <p className="muted">
                      Hi {enrolling.name.split(" ")[0]}. This link adds a passkey for arch-desk,
                      once. Your device asks for your face, fingerprint or PIN.
                    </p>
                    <Field label="Name this passkey (optional)">
                      <Input
                        maxLength={60}
                        placeholder="Work laptop"
                        value={label}
                        onChange={(event) => {
                          setLabel(event.target.value);
                        }}
                      />
                    </Field>
                    <Button wide type="submit" disabled={busy !== null || !supported}>
                      <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
                      {busy === "enrol" ? "Waiting for your device…" : "Add a passkey"}
                    </Button>
                  </form>
                ) : (
                  <Button
                    wide
                    disabled={busy !== null || !supported}
                    onClick={() =>
                      void signIn("passkey", () => api.passkeySignIn(), passkeyProblem)
                    }
                  >
                    <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
                    {busy === "passkey" ? "Waiting for your device…" : "Sign in with a passkey"}
                  </Button>
                )}
                {!supported && (
                  <ErrorNotice>
                    This browser can't use passkeys. Open arch-desk in a current Chrome, Edge,
                    Safari or Firefox.
                  </ErrorNotice>
                )}
                <Notice
                  tone="accent"
                  icon={<ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Your passkey stays on your device: Face ID, Touch ID, Windows Hello or a security
                  key.
                </Notice>

                {message && <ErrorNotice>{message}</ErrorNotice>}

                {accounts.length > 0 && (
                  <div className="demo" role="group" aria-labelledby={`${ids}-demo`}>
                    <p id={`${ids}-demo`} className="demo-title">
                      Or pick a role to try
                      <Badge>Demo</Badge>
                    </p>
                    <ul>
                      {accounts.map((account) => (
                        <li key={account.key}>
                          <span>
                            <span className="demo-name">{account.label}</span>
                            <span className="demo-sub">{account.name}</span>
                          </span>
                          <Button
                            variant="secondary"
                            disabled={busy !== null}
                            small
                            aria-label={`Try it as ${account.label.toLowerCase()}`}
                            onClick={() =>
                              void signIn(account.key, () => api.testSignIn(account.key), inWords)
                            }
                          >
                            {busy === account.key ? "Signing in…" : "Try it"}
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <p className="fine">Everything in the demo is made up.</p>
                  </div>
                )}

                {!token && (
                  <p className="fine">
                    New here? An administrator adds you and sends you a link. For a new device, add
                    its passkey from a device that's already signed in.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      </AppShell>
    </>
  );
}
