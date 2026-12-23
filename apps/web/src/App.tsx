import { APP } from "./local";
import { ErrorBoundary } from "@arch-desk/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createApi, type Me } from "./api";
import { SignInAgain } from "./components/SignInAgain";
import { Workspace } from "./components/Workspace";
import { SignedInAgainPage } from "./pages/SignedInAgainPage";
import { SignInPage } from "./pages/SignInPage";
import { anotherDoor } from "./portals";
import { useRoute } from "./route";
import { signInProblem } from "./work-login";

type State =
  | { status: "checking" }
  | { status: "signed-out"; problem: string | null }
  | { status: "signed-in"; me: Me };

/** One question at a time. Everyone who asks while it's open gets the same answer. */
function oneQuestion() {
  let waiting: ((answer: boolean) => void)[] = [];
  return {
    ask: () => new Promise<boolean>((resolve) => waiting.push(resolve)),
    answer: (answer: boolean) => {
      const asked = waiting;
      waiting = [];
      for (const resolve of asked) resolve(answer);
    },
  };
}

export function App() {
  const route = useRoute();
  const [state, setState] = useState<State>({ status: "checking" });
  const [asking, setAsking] = useState(false);
  const [question] = useState(oneQuestion);

  const signedOut = useCallback(() => {
    setState({ status: "signed-out", problem: null });
  }, []);
  const signedIn = useCallback((me: Me) => {
    setState({ status: "signed-in", me });
  }, []);
  const signInAgain = useCallback(() => {
    setAsking(true);
    return question.ask();
  }, [question]);
  const answer = (same: boolean) => {
    setAsking(false);
    question.answer(same);
  };
  const api = useMemo(
    () => createApi({ onSignedOut: signedOut, signInAgain }),
    [signedOut, signInAgain],
  );

  useEffect(() => {
    let live = true;
    api.session.me().then(
      (me) => {
        if (live) signedIn(me);
      },
      () => {
        // A 401 has already brought up the sign-in page. Anything else is worth saying.
        if (!live) return;
        setState((now) =>
          now.status === "checking"
            ? { status: "signed-out", problem: "We couldn't reach the server. Try again soon." }
            : now,
        );
      },
    );
    return () => {
      live = false;
    };
  }, [api, signedIn]);

  // A one-time link opens the sign-in page, even for someone who's signed in. So does a work login
  // that didn't work.
  const signIn = route.page === "enrol" || route.page === "sign-in";
  const someone = state.status === "signed-in" ? state.me : null;
  // One portal's door never opens another portal, so it asks for someone who works there.
  const elsewhere =
    someone && !signIn && anotherDoor(someone, window.location.hash) ? someone : null;
  const me = signIn || elsewhere ? null : someone;
  // Another page opens at its top, not where the last one was scrolled to.
  const [first = "", second = ""] = route.path;
  const place = [route.page, first, second].join("/");
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [place]);
  useEffect(() => {
    if (!me) document.title = "Sign in · arch-desk";
  }, [me]);

  // This window was opened only to sign in again.
  if (route.page === "signed-in-again") return <SignedInAgainPage result={route.path[0] ?? ""} />;

  return (
    <ErrorBoundary wayBack={<a href={APP}>go back to the start</a>}>
      {me ? (
        // Someone else signing in starts afresh, so nobody sees the last person's answers.
        <Workspace
          key={me.email}
          api={api}
          me={me}
          route={route}
          onMe={signedIn}
          onSignedOut={signedOut}
        />
      ) : (
        <SignInPage
          key={signIn ? route.path[0] : `sign-in ${elsewhere?.email ?? ""}`}
          api={api.session}
          checking={state.status === "checking"}
          problem={
            route.page === "sign-in"
              ? signInProblem(route.path[0])
              : state.status === "signed-out"
                ? state.problem
                : null
          }
          now={elsewhere}
          token={route.page === "enrol" ? (route.path[0] ?? null) : null}
          onSignedIn={signedIn}
        />
      )}
      {me && asking && (
        <SignInAgain
          api={api.session}
          me={me}
          onSignedIn={(again) => {
            // Someone else may have signed in. Then it's their app now, and nothing runs again.
            signedIn(again);
            answer(again.email === me.email);
          }}
          onClose={() => {
            answer(false);
          }}
        />
      )}
    </ErrorBoundary>
  );
}
