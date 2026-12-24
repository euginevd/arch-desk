import { Button, ErrorNotice, Field, Input, LinkButton } from "@arch-desk/ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ApiError, type Connection, type RulesApi } from "../../api";
import { keepConnecting, peekGitHub, postManifest, takeGitHub } from "../../github-return";
import { useChange } from "../../use-loaded";
import { leave } from "../../work-login";

interface ConnectFormProps {
  api: Pick<RulesApi, "gitHub" | "gitHubMade">;
  /** The repo connected now, or null the first time. */
  now: Connection | null;
  onConnect: (repo: string, branch: string) => Promise<void>;
  /** Null the first time: there's nothing to go back to. */
  onCancel: (() => void) | null;
}

/**
 * Names the repo, and connects it through the organisation's own GitHub App. The server says what's
 * left to do on GitHub, and this carries on by itself when they come back.
 */
export function ConnectForm({ api, now, onConnect, onCancel }: ConnectFormProps) {
  const { busy, error, run } = useChange();
  const [repo, setRepo] = useState(() => peekGitHub()?.repo ?? now?.repo ?? "");
  const [branch, setBranch] = useState(() => peekGitHub()?.branch ?? now?.branch ?? "main");
  // Nearly every repo uses main, so the first time asks for a branch only when someone wants to.
  const [naming, setNaming] = useState(now !== null || branch !== "main");
  const branchBox = useRef<HTMLInputElement>(null);
  /** They've gone to GitHub, so nothing here should look ready to press. */
  const [leaving, setLeaving] = useState(false);

  const goTo = (away: () => void) => {
    setLeaving(true);
    away();
  };

  const connect = () =>
    run(async () => {
      const asked = { repo: repo.trim(), branch: branch.trim() };
      const next = await api.gitHub(asked.repo, asked.branch);
      if (next.step === "ready") return onConnect(asked.repo, asked.branch);
      keepConnecting(asked);
      goTo(() => {
        if (next.step === "create") postManifest(next.url, next.manifest);
        else leave(next.url);
      });
    });

  const carryOn = useEffectEvent(() => {
    const back = takeGitHub();
    if (!back) return;
    void run(async () => {
      if (back.from === "created") {
        // The app is made. Next is picking the repo it can read, on GitHub too.
        const { url } = await api.gitHubMade(back.code, back.state);
        keepConnecting(back);
        goTo(() => {
          leave(url);
        });
        return;
      }
      if (back.asked) {
        throw new ApiError(
          0,
          "GitHub has asked an owner of that account to approve it. Press Connect with GitHub again once they have.",
        );
      }
      await onConnect(back.repo, back.branch);
    });
  });
  useEffect(() => {
    carryOn();
  }, []);

  const waits = busy || leaving;
  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      <Field label="GitHub repo" hint="Its owner and name, or its address.">
        <Input
          mono
          required
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="your-company/architecture-standards"
          value={repo}
          onChange={(event) => {
            setRepo(event.target.value);
          }}
        />
      </Field>
      {naming && (
        <Field label="Branch">
          <Input
            mono
            ref={branchBox}
            required
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={branch}
            onChange={(event) => {
              setBranch(event.target.value);
            }}
          />
        </Field>
      )}
      <p className="muted small">
        Sign in to GitHub first. The first time, it asks you to create the connection and pick the
        repo. arch-desk can only read that repo, and never change it.
        {now === null && (
          <>
            {naming ? " " : " It reads the main branch. "}
            <LinkButton
              onClick={() => {
                setBranch("main");
                setNaming(!naming);
                // They pressed it to type a name, so the box it opens is ready for one.
                if (!naming) requestAnimationFrame(() => branchBox.current?.focus());
              }}
            >
              {naming ? "Use the main branch" : "Use another branch"}
            </LinkButton>
          </>
        )}
        {now && " Reviews keep using the version that's published now."}
      </p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" disabled={waits || !repo.trim() || !branch.trim()}>
          {leaving ? "Opening GitHub…" : busy ? "Connecting…" : "Connect with GitHub"}
        </Button>
        {onCancel && (
          <Button variant="secondary" disabled={waits} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
