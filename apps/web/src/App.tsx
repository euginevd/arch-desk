import { ErrorBoundary } from "@arcvault/web-core/ErrorBoundary";
import { guarded } from "@arcvault/web-core/guarded";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createApi, isUnauthorised, type Me } from "./api";
import { Console } from "./console/Console";
import { DeskShell } from "./pages/DeskShell";
import { SignInPage } from "./pages/SignInPage";
import { sideFor } from "./sides";

type State =
  | { status: "checking" }
  | { status: "signed-out"; problem: string | null }
  | { status: "signed-in"; me: Me };

interface AppProps {
  pathname?: string;
}

export function App({ pathname = window.location.pathname }: AppProps) {
  const side = sideFor(pathname);
  const [state, setState] = useState<State>({ status: "checking" });

  const signedOut = useCallback(() => {
    setState({ status: "signed-out", problem: null });
  }, []);
  // Any call the API refuses with 401 (an expired session) brings the sign-in page back.
  const api = useMemo(() => guarded(createApi(side), signedOut, isUnauthorised), [side, signedOut]);

  // The bare address opens the customer console.
  useEffect(() => {
    if (pathname === "/") window.history.replaceState(null, "", "/app");
  }, [pathname]);

  useEffect(() => {
    let live = true;
    createApi(side)
      .me()
      .then(
        (me) => {
          if (live) setState({ status: "signed-in", me });
        },
        (error: unknown) => {
          if (!live) return;
          setState({
            status: "signed-out",
            problem: isUnauthorised(error) ? null : "We couldn't reach the server. Try again soon.",
          });
        },
      );
    return () => {
      live = false;
    };
  }, [side]);

  useEffect(() => {
    const where = side === "desk" ? "Architect desk" : "Customer console";
    document.title =
      state.status === "signed-in" ? `${where} · ArcVault desk` : `Sign in · ArcVault desk`;
  }, [side, state.status]);

  const wayBack = <a href={side === "desk" ? "/desk" : "/app"}>go back to the start</a>;

  return (
    <ErrorBoundary wayBack={wayBack}>
      {state.status === "signed-in" ? (
        side === "desk" ? (
          <DeskShell api={api} me={state.me} onSignedOut={signedOut} />
        ) : (
          <Console api={api} me={state.me} onSignedOut={signedOut} />
        )
      ) : (
        <SignInPage
          api={api}
          checking={state.status === "checking"}
          problem={state.status === "signed-out" ? state.problem : null}
          onSignedIn={(me) => {
            setState({ status: "signed-in", me });
          }}
        />
      )}
    </ErrorBoundary>
  );
}
