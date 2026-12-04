import { ArrowLeft, LoaderCircle, ShieldCheck } from "lucide-react";
import { useEffect, useId, useState, type SubmitEvent } from "react";
import { ApiError, type Api, type Me, type TestAccount } from "../api";
import { TopBar } from "../components/TopBar";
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

export function SignInPage({ api, checking, problem, onSignedIn }: SignInPageProps) {
  const copy = SIDES[api.side];
  const ids = useId();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<TestAccount[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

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
    <div className="signin">
      <div className="page-glow" aria-hidden="true">
        <span className={`blob b1 ${api.side}`} />
        <span className="blob b2" />
      </div>
      <TopBar home={`/${api.side}`}>
        <span className="topbar-host">{copy.host}</span>
      </TopBar>
      <main className="signin-main" id="main">
        <a className="back" href={PROJECT_URL}>
          <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          Back to the project page
        </a>
        <section className="signin-card" aria-labelledby={`${ids}-title`} aria-busy={checking}>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 id={`${ids}-title`}>{copy.title}</h1>
          <p className="signin-lede">{copy.lede}</p>

          {checking ? (
            <p role="status" className="checking">
              <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
              Checking your sign-in…
            </p>
          ) : (
            <>
              {api.side === "app" ? (
                <>
                  <form className="signin-form" onSubmit={emailCode} noValidate>
                    <label htmlFor={`${ids}-email`}>Work email</label>
                    <input
                      id={`${ids}-email`}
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
                    <button type="submit" className="button primary wide">
                      Email me a sign-in code
                    </button>
                  </form>
                  <p className="or">
                    <span>or</span>
                  </p>
                  <button
                    type="button"
                    className="button secondary wide"
                    onClick={() => {
                      notYet("Passkey sign-in");
                    }}
                  >
                    Use a passkey
                  </button>
                  <button
                    type="button"
                    className="button secondary wide"
                    onClick={() => {
                      notYet("Microsoft sign-in");
                    }}
                  >
                    Sign in with Microsoft
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="button primary wide"
                    onClick={() => {
                      notYet("Entra ID sign-in");
                    }}
                  >
                    Sign in with Microsoft Entra ID
                  </button>
                  <p className="assure">
                    <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      ArcVault&apos;s own tenant only, with phishing-resistant MFA enforced there.
                      Every sign-in and every sign-off is written to the audit log.
                    </span>
                  </p>
                </>
              )}

              {message && (
                <p id={`${ids}-message`} className="field-error" role="alert">
                  {message}
                </p>
              )}
              {note && (
                <p className="field-note" role="status">
                  {note}
                </p>
              )}

              {accounts.length > 0 && (
                <div className="demo" role="group" aria-labelledby={`${ids}-demo`}>
                  <p id={`${ids}-demo`} className="demo-title">
                    {accounts.length > 1 ? "Demo accounts" : "Demo account"}
                    <span className="demo-tag">Local only</span>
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
                        <button
                          type="button"
                          className="button ghost"
                          disabled={busy !== null}
                          aria-label={`Try it as ${account.label.toLowerCase()}`}
                          onClick={() => void tryAccount(account)}
                        >
                          {busy === account.key ? "Signing in…" : "Try it"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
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
      </main>
    </div>
  );
}
