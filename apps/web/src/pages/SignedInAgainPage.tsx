import { SIGN_IN } from "../local";
import { AppShell, ErrorNotice } from "@arch-desk/ui";
import { useEffect } from "react";
import { signInProblem, tellSignedInAgain } from "../work-login";

/** The end of the window that was opened to sign in again. It tells the first one, then closes. */
export function SignedInAgainPage({ result }: { result: string }) {
  const ok = result === "ok";
  useEffect(() => {
    document.title = "Sign in again · arch-desk";
    tellSignedInAgain(result);
    window.close();
  }, [result]);
  // Some browsers won't let a page close itself after it's been to another site.
  return (
    <AppShell home={SIGN_IN}>
      <div className="signin">
        <section className="signin-card" aria-labelledby="signed-in-again">
          <h1 id="signed-in-again">{ok ? "You're signed in again" : "That didn't work"}</h1>
          {!ok && <ErrorNotice>{signInProblem(result)}</ErrorNotice>}
          <p className="page-line">You can close this window and go back to arch-desk.</p>
        </section>
      </div>
    </AppShell>
  );
}
