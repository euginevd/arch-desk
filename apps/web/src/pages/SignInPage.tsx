import { AppShell, Badge, Button, ErrorNotice, Field, Input, Loading, Notice } from "@arch-desk/ui";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useId, useState, type SubmitEvent } from "react";
import { ApiError, type Api, type Me, type TestAccount } from "../api";
import { LOCAL_SIGN_IN, PROJECT_URL, SIDES } from "../sides";

interface SignInPageProps {
  api: Api;
  /** True while the app checks for an existing session: the card waits. */
  checking: boolean;
  /** Why the last check failed, when it wasn't simply "not signed in". */
  problem: string | null;
  onSignedIn: (me: Me) => void;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** A one-time link to add a passkey: /desk#/enrol/<token>. The token never goes in a path. */
const ENROL = /^#\/enrol\/([A-Za-z0-9_-]{20,100})$/;

/** What went wrong with a passkey, in words. The browser's own errors are terse. */
export function passkeyProblem(caught: unknown): string {
  if (caught instanceof ApiError) return caught.message;
  const name = caught instanceof Error ? caught.name : "";
  if (name === "NotAllowedError" || name === "AbortError") {
    return "The passkey prompt was closed or timed out. Try again when you're ready.";
  }
  if (name === "InvalidStateError") return "This device already has a passkey for the desk.";
  return "The passkey didn't work. Try again.";
}

export function SignInPage({ api, checking, problem, onSignedIn }: SignInPageProps) {
  const copy = SIDES[api.side];
  const ids = useId();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<TestAccount[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [token] = useState(() =>
    api.side === "desk" ? (ENROL.exec(window.location.hash)?.[1] ?? null) : null,
  );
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

  async function passkey(work: () => Promise<Me>, key: string) {
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      const me = await work();
      // The link is spent: take it out of the address bar and the history.
      if (token) window.history.replaceState(null, "", "/desk#/home");
      onSignedIn(me);
    } catch (caught) {
      setBusy(null);
      setError(passkeyProblem(caught));
    }
  }

  useEffect(() => {
    if (!LOCAL_SIGN_IN) return;
    let live = true;
    api.testAccounts().then(
      (list) => {
        if (live) setAccounts(list);
      },
      () => {
        // No demo accounts from the API: the box just doesn't show.
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  // The real sign-in services aren't connected in this build yet: say so plainly.
  function notYet(what: string) {
    setError(null);
    setNote(
      `${what} isn't connected yet.${LOCAL_SIGN_IN ? " Use a demo account below for now." : ""}`,
    );
  }

  function emailCode(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!EMAIL.test(email.trim())) {
      setNote(null);
      setError("Enter your work email, like you@yourorg.com.au.");
      return;
    }
    notYet("Email sign-in");
  }

  async function tryAccount(account: TestAccount) {
    setBusy(account.key);
    setError(null);
    setNote(null);
    try {
      onSignedIn(await api.testSignIn(account.key));
    } catch (caught) {
      setBusy(null);
      setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
    }
  }

  const message = error ?? problem;

  return (
    <AppShell home={`/${api.side}`} user={<span className="signin-host">{copy.host}</span>}>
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
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 id={`${ids}-title`}>{copy.title}</h1>
          <p className="page-line">{copy.lede}</p>

          {checking ? (
            <Loading>Checking your sign-in…</Loading>
          ) : (
            <>
              {api.side === "app" ? (
                <>
                  <form className="signin-form" onSubmit={emailCode} noValidate>
                    <Field label="Work email">
                      <Input
                        type="email"
                        autoComplete="username"
                        placeholder="you@yourorg.com.au"
                        aria-invalid={error !== null && !busy}
                        aria-describedby={message ? `${ids}-message` : undefined}
                        value={email}
                        onChange={(event) => {
                          setEmail(event.target.value);
                        }}
                      />
                    </Field>
                    <Button wide type="submit">
                      Email me a sign-in code
                    </Button>
                  </form>
                  <p className="or">
                    <span>or</span>
                  </p>
                  <Button
                    variant="secondary"
                    wide
                    onClick={() => {
                      notYet("Passkey sign-in");
                    }}
                  >
                    Use a passkey
                  </Button>
                  <Button
                    variant="secondary"
                    wide
                    onClick={() => {
                      notYet("Microsoft sign-in");
                    }}
                  >
                    Sign in with Microsoft
                  </Button>
                </>
              ) : (
                <>
                  {enrolling && token ? (
                    <form
                      className="signin-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void passkey(() => api.addPasskey(token, label.trim()), "enrol");
                      }}
                    >
                      <p className="muted">
                        Hi {enrolling.name.split(" ")[0]}. This link adds a passkey for the desk,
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
                      onClick={() => void passkey(() => api.passkeySignIn(), "passkey")}
                    >
                      <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
                      {busy === "passkey" ? "Waiting for your device…" : "Sign in with a passkey"}
                    </Button>
                  )}
                  {!supported && (
                    <ErrorNotice>
                      This browser can't use passkeys. Open the desk in a current Chrome, Edge,
                      Safari or Firefox.
                    </ErrorNotice>
                  )}
                  <Notice
                    tone="accent"
                    icon={<ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Your passkey stays on your device: Face ID, Touch ID, Windows Hello or a
                    security key. Every sign-in and every sign-off is written to the audit log.
                  </Notice>
                </>
              )}

              {message && <ErrorNotice id={`${ids}-message`}>{message}</ErrorNotice>}
              {note && <Notice role="status">{note}</Notice>}

              {accounts.length > 0 && (
                <div className="demo" role="group" aria-labelledby={`${ids}-demo`}>
                  <p id={`${ids}-demo`} className="demo-title">
                    {accounts.length > 1 ? "Demo accounts" : "Demo account"}
                    <Badge>Local only</Badge>
                  </p>
                  <ul>
                    {accounts.map((account) => (
                      <li key={account.key}>
                        <span>
                          <span className="demo-name">{account.label}</span>
                          <span className="demo-sub">
                            {account.name}
                            {account.org ? `, ${account.org}` : ""}
                          </span>
                        </span>
                        <Button
                          variant="secondary"
                          disabled={busy !== null}
                          small
                          aria-label={`Try it as ${account.label.toLowerCase()}`}
                          onClick={() => void tryAccount(account)}
                        >
                          {busy === account.key ? "Signing in…" : "Try it"}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {api.side === "desk" && !token && (
                <p className="fine">
                  New device? Add its passkey from Settings on a device that's already signed in.
                </p>
              )}
              {api.side === "app" && (
                <p className="fine">
                  Your admin invites you. If your organisation uses Microsoft Entra ID, it can
                  connect it once and you sign in with your work account.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}
