import { Button, ErrorNotice, Field, Input, LinkButton } from "@arch-desk/ui";
import { useEffect, useRef, useState } from "react";
import { ApiError, type Connection } from "../../api";
import { useChange } from "../../use-loaded";

interface ConnectFormProps {
  /** The repo connected now, or null the first time. */
  now: Connection | null;
  /** What to fill in the first time, if there's a repo to suggest. */
  suggested?: string | null | undefined;
  /** Where to install the GitHub App. Null when this server has none. */
  installUrl: string | null;
  onConnect: (repo: string, branch: string) => Promise<void>;
  /** Null the first time: there's nothing to go back to. */
  onCancel: (() => void) | null;
}

const Install = ({ url, children }: { url: string; children: string }) => (
  <a href={url} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** Names the repo and its branch. The server checks it can read them before it saves. */
export function ConnectForm({ now, suggested, installUrl, onConnect, onCancel }: ConnectFormProps) {
  const { busy, error, run } = useChange();
  const [repo, setRepo] = useState(now?.repo ?? suggested ?? "");
  const [branch, setBranch] = useState(now?.branch ?? "main");
  // Nearly every repo uses main, so the first time asks for a branch only when someone wants to.
  const [naming, setNaming] = useState(now !== null);
  const branchBox = useRef<HTMLInputElement>(null);
  const asked = naming && now === null;
  // The button they pressed has gone, so the box it opened takes its place.
  useEffect(() => {
    if (asked) branchBox.current?.focus();
  }, [asked]);
  /** Set when the app is what's missing. */
  const [install, setInstall] = useState<string | null>(null);

  const connect = () =>
    run(async () => {
      setInstall(null);
      try {
        await onConnect(repo.trim(), branch.trim());
      } catch (caught) {
        if (caught instanceof ApiError) setInstall(caught.installUrl ?? null);
        throw caught;
      }
    });

  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      <Field
        label="GitHub repo"
        hint={
          suggested && repo === suggested
            ? "This demo's sample standards. You can use your own repo instead."
            : "Its owner and name, or its address."
        }
      >
        <Input
          mono
          required
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="your-company/architecture-rules"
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
        {installUrl ? (
          <>
            A public repo needs nothing more. For a private one,{" "}
            <Install url={installUrl}>install the GitHub App</Install> on that repo first. It can
            only read files.
          </>
        ) : (
          "This server has no GitHub App, so it can only read a public repo."
        )}
        {!naming && (
          <>
            {" "}
            It reads the main branch.{" "}
            <LinkButton
              onClick={() => {
                setNaming(true);
              }}
            >
              Use another branch
            </LinkButton>
          </>
        )}
        {now && " Reviews keep using the version that's published now."}
      </p>
      {error && (
        <ErrorNotice>
          {error}
          {install && (
            <>
              {" "}
              <Install url={install}>Install the GitHub App</Install>
            </>
          )}
        </ErrorNotice>
      )}
      <div className="actions">
        <Button type="submit" disabled={busy || !repo.trim() || !branch.trim()}>
          {busy ? "Checking the repo…" : "Connect"}
        </Button>
        {onCancel && (
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
