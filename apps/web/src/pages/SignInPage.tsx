import { Avatar, Button, ErrorNotice, Field, Footer, Input, Loading, Logo } from "@arch-desk/ui";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { ArrowLeft, ArrowRight, Building2, KeyRound } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { ApiError, type Me, problem as inWords, type SessionApi, type TestAccount } from "../api";
import { SignInHero } from "../components/SignInHero";
import { PROJECT_URL } from "../local";
import { firstPage } from "../menu";
import { portalAt, PORTALS, portalsOf } from "../portals";
import { go, href, useRoute } from "../route";
import { passkeyProblem } from "../passkey-problem";
import { keepPlace, leave } from "../work-login";

interface SignInPageProps {
  api: SessionApi;
  /** True while the app checks for an existing session: the card waits. */
  checking: boolean;
  /** Why the last check failed, when it wasn't simply "not signed in". */
  problem: string | null;
  /** Who is signed in already, and works in another portal. */
  now?: Me | null;
  /** From a one-time link to add a passkey: #/enrol/<token>. It never goes in a path. */
  token: string | null;
  onSignedIn: (me: Me) => void;
}

export function SignInPage({ api, checking, problem, now, token, onSignedIn }: SignInPageProps) {
  const ids = useId();
  const portal = PORTALS[portalAt(useRoute().page)];
  const [error, setError] = useState<string | null>(null);
  const [demoPeople, setDemoPeople] = useState<TestAccount[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState<{ name: string; passkey: boolean } | null>(null);
  const [label, setLabel] = useState("");
  const [workLogin, setWorkLogin] = useState(false);
  const supported = browserSupportsWebAuthn();
  // Browsers only offer passkeys over https or on localhost, so then it isn't the browser's age.
  const insecure = !supported && !window.isSecureContext;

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
    let live = true;
    api.signInOptions().then(
      (options) => {
        if (live) setWorkLogin(options.workLogin);
      },
      () => undefined, // The passkey button is there either way.
    );
    return () => {
      live = false;
    };
  }, [api]);

  useEffect(() => {
    let live = true;
    api.testAccounts().then(
      (list) => {
        if (live) setDemoPeople(list);
      },
      () => {
        // Not a demo: the server has no such page, so its button just doesn't show.
        if (live) setDemoPeople([]);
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
      if (token || window.location.hash.startsWith("#/sign-in/")) window.location.replace("#/");
      onSignedIn(me);
    } catch (caught) {
      setBusy(null);
      // Single sign-on is on, so their passkey opens the page that moves them to their work login.
      if (caught instanceof ApiError && caught.token) go("enrol", caught.token);
      else setError(words(caught));
    }
  }

  /** Leaves for the organisation's own sign-in. The server brings the browser back. */
  async function goToWork() {
    setBusy("work");
    setError(null);
    try {
      const url = await api.workSignIn({
        ...(token ? { token } : {}),
        // They may be signed in there as someone who can't come in here.
        ...(window.location.hash.startsWith("#/sign-in/") ? { choose: true } : {}),
      });
      keepPlace();
      leave(url);
    } catch (caught) {
      setBusy(null);
      setError(inWords(caught));
    }
  }

  const demoUsers = portal.demo.flatMap(
    (key: string) => demoPeople?.find((each) => each.key === key) ?? [],
  );
  // A demo at an insecure address has its own way in, so a passkey that can't work isn't offered.
  // Until the server says whether it's a demo, neither is shown.
  const hidePasskey = insecure && !token && (demoPeople === null || demoUsers.length > 0);
  const own = now ? portalsOf(now)[0] : undefined;
  const message = error ?? problem;
  // One main button: the work login where there is one, else the passkey.
  const workButton = workLogin && (!token || enrolling) && (
    <Button wide disabled={busy !== null} onClick={() => void goToWork()}>
      <Building2 size={16} strokeWidth={1.75} aria-hidden="true" />
      {busy === "work" ? "Opening your organisation's sign-in…" : "Sign in with your work login"}
    </Button>
  );

  return (
    <div className="signin">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="page-glow" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <header className="signin-top">
        <a href={PROJECT_URL}>
          <Logo line={portal.name} />
        </a>
        <a className="back" href={PROJECT_URL}>
          <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          All portals
        </a>
      </header>
      <main className="signin-main" id="main" tabIndex={-1}>
        <SignInHero />
        <div>
          <section className="signin-card" aria-labelledby={`${ids}-title`} aria-busy={checking}>
            <h2 id={`${ids}-title`}>Sign in</h2>
            {checking ? (
              <Loading>Checking your sign-in…</Loading>
            ) : (
              <>
                {message && <ErrorNotice>{message}</ErrorNotice>}
                {now && own && (
                  <p className="fine">
                    {now.name} is signed in now.{" "}
                    <a href={href(firstPage(own, now))}>Go to the {PORTALS[own].name}</a>, or sign
                    in here as someone else.
                  </p>
                )}
                {workButton}
                {enrolling && !enrolling.passkey && (
                  <p className="fine">
                    Hi {enrolling.name.split(" ")[0]}. arch-desk uses your work login now. Sign in
                    with it once here to keep your history and your teams. Your roles then come from
                    your organisation, and any passkey you have here stops working.
                  </p>
                )}
                {workButton && enrolling?.passkey && (
                  <p className="fine">
                    With a work login, your roles come from your organisation, and any passkey you
                    have here stops working. If you'd rather use a passkey, add one below.
                  </p>
                )}
                {enrolling && !enrolling.passkey ? null : enrolling && token ? (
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
                    <Button
                      wide
                      type="submit"
                      variant={workButton ? "secondary" : "primary"}
                      disabled={busy !== null || !supported}
                    >
                      <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
                      {busy === "enrol" ? "Waiting for your device…" : "Add a passkey"}
                    </Button>
                  </form>
                ) : hidePasskey ? null : (
                  <Button
                    wide
                    variant={workButton ? "secondary" : "primary"}
                    disabled={busy !== null || !supported}
                    onClick={() =>
                      void signIn("passkey", () => api.passkeySignIn(), passkeyProblem)
                    }
                  >
                    <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
                    {busy === "passkey" ? "Waiting for your device…" : "Sign in with a passkey"}
                  </Button>
                )}
                {!supported && !workButton && !hidePasskey && (
                  <ErrorNotice>
                    {insecure
                      ? "Passkeys need a secure address (https). Ask whoever runs arch-desk for its https link."
                      : "This browser can't use passkeys. Open arch-desk in a current Chrome, Edge, Safari or Firefox."}
                  </ErrorNotice>
                )}
                {demoUsers.length > 0 && !token && (!hidePasskey || workButton) && (
                  <p className="or">or</p>
                )}
                {!token &&
                  demoUsers.map(({ key, name, job, specialties }) => (
                    <Button
                      key={key}
                      wide
                      variant="secondary"
                      className="demo-person"
                      disabled={busy !== null}
                      onClick={() => void signIn(key, () => api.testSignIn(key), inWords)}
                    >
                      <Avatar name={name} />
                      <span>
                        {busy === key ? "Signing in…" : `Continue as ${name.split(" ")[0] ?? name}`}
                        <small>
                          {job}
                          {specialties.map((each) => (
                            <span key={each} className="tag">
                              {each}
                            </span>
                          ))}
                        </small>
                      </span>
                      <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  ))}
                {!token && !demoUsers.length && (
                  <p className="fine">
                    {workButton
                      ? "New here? Use your work login. It works once someone gives you a role in your organisation's directory."
                      : "New here? An admin adds you and sends you a link. For a new device, add its passkey from a device that's already signed in."}
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      </main>
      <Footer top={false} />
    </div>
  );
}
