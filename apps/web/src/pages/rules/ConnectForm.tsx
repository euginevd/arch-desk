import { Button, ErrorNotice, Field, Input, LinkButton, Select } from "@arch-desk/ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ApiError, type Connection, type NextStep, problem, type RulesApi } from "../../api";
import { keepPlace, peekGitHub, postManifest, takeGitHub } from "../../github-return";
import { leave } from "../../work-login";

interface ConnectFormProps {
  api: Pick<RulesApi, "gitHub" | "gitHubMade">;
  /** The repo connected now, or null the first time. */
  now: Connection | null;
  /** Whose GitHub account the app is in, or null before there is one. */
  account: string | null;
  /** Shows the repo and branch before connecting again, in case they want another. */
  ask?: boolean;
  onConnect: (repo: string, branch: string) => Promise<void>;
  /** Null the first time: there's nothing to go back to. */
  onCancel: (() => void) | null;
}

type Choice = Extract<NextStep, { step: "choose" }>;

/** The account's name, even when they paste its address or a repo's. */
const nameIn = (typed: string) =>
  typed
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "");

/**
 * One button that goes to GitHub, where they make the connection and pick the repo. It carries on
 * by itself when they come back. They only choose here when GitHub gave more than one repo.
 */
export function ConnectForm({ api, now, account, ask, onConnect, onCancel }: ConnectFormProps) {
  const [does, setDoes] = useState<"connecting" | "leaving" | null>(() =>
    // Just back from GitHub, so it carries on straight away.
    peekGitHub() ? "connecting" : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [organisation, setOrganisation] = useState("");
  /** The app is set up, and they want one in a different account. */
  const [another, setAnother] = useState(false);
  const box = useRef<HTMLInputElement>(null);

  const finish = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (caught) {
      setError(problem(caught));
      setDoes(null);
    }
  };
  const run = (work: () => Promise<void>) => {
    setDoes("connecting");
    setError(null);
    return finish(work);
  };
  /** They're off to GitHub, so nothing here should look ready to press. */
  const goTo = (away: () => void) => {
    keepPlace();
    setDoes("leaving");
    away();
  };
  const connect = (repo: string, branch: string) =>
    run(async () => {
      await onConnect(repo, branch);
      setDoes(null);
    });

  /** One repo they haven't connected yet needs no choosing. */
  const choose = async (next: Choice, show = false) => {
    const [only, ...others] = next.repos;
    if (!show && only && !others.length && (only.name !== now?.repo || now.access !== "app")) {
      await onConnect(only.name, only.branch);
    } else setChoice(next);
    setDoes(null);
  };

  /** `owner` is the GitHub account the app goes in, or undefined for their own. */
  const begin = (owner?: string) =>
    run(async () => {
      const next = await api.gitHub(owner);
      if (next.step === "choose") return choose(next, ask && account !== null);
      goTo(() => {
        if (next.step === "create") postManifest(next.url, next.manifest);
        else leave(next.url);
      });
    });

  const carryOn = useEffectEvent(() => {
    const back = takeGitHub();
    if (!back) return;
    void finish(async () => {
      if (back.from === "created") {
        // The app is made. Next is picking the repo it can read, on GitHub too.
        const { url } = await api.gitHubMade(back.code, back.state);
        goTo(() => {
          leave(url);
        });
        return;
      }
      if (back.asked) {
        throw new ApiError(
          0,
          "GitHub has asked an owner of that account to approve it. Press Connect GitHub again once they have.",
        );
      }
      const next = await api.gitHub();
      if (next.step === "choose") return choose(next);
      throw new ApiError(0, "No repo was picked on GitHub. Press Connect GitHub to try again.");
    });
  });
  useEffect(() => {
    const soon = setTimeout(carryOn);
    return () => {
      clearTimeout(soon);
    };
  }, []);

  // They opened the box to type a name, so it's ready for one.
  useEffect(() => {
    if (another) box.current?.focus();
  }, [another]);

  const busy = does !== null;
  const cancel = onCancel && (
    <Button variant="secondary" disabled={busy} onClick={onCancel}>
      Cancel
    </Button>
  );
  if (choice) {
    return (
      <Choose
        choice={choice}
        now={now}
        busy={busy}
        error={error}
        onConnect={connect}
        onOthers={() => {
          goTo(() => {
            leave(choice.url);
          });
        }}
        cancel={cancel}
      />
    );
  }
  // Once the app is set up, there's no account to name.
  const setUp = another ? null : account;
  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        void begin(setUp ?? organisation);
      }}
    >
      <p>
        {setUp
          ? `Your GitHub app is still set up, in ${setUp}'s account. There's nothing to create again.`
          : "Sign in to GitHub first, then pick the repo there. arch-desk can only read it."}
      </p>
      {!setUp && (
        <Field label="Your GitHub organisation" hint="The first part of your repo's address.">
          <Input
            mono
            ref={box}
            required
            maxLength={200}
            pattern="[A-Za-z0-9\-]{1,39}"
            title="Letters, numbers and hyphens"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            placeholder="your-company"
            value={organisation}
            onChange={(event) => {
              setOrganisation(nameIn(event.target.value));
            }}
          />
        </Field>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" disabled={busy}>
          {does === "leaving"
            ? "Opening GitHub…"
            : does === "connecting"
              ? "Connecting…"
              : "Connect GitHub"}
        </Button>
        {cancel}
      </div>
      <p className="muted small">
        {account ? (
          <LinkButton
            disabled={busy}
            onClick={() => {
              setAnother(!another);
            }}
          >
            {another ? `Keep using ${account}` : "Use a different GitHub account"}
          </LinkButton>
        ) : (
          <>
            Using a personal account?{" "}
            <LinkButton disabled={busy} onClick={() => void begin()}>
              Connect without an organisation
            </LinkButton>
          </>
        )}
      </p>
    </form>
  );
}

interface ChooseProps {
  choice: Choice;
  now: Connection | null;
  busy: boolean;
  error: string | null;
  onConnect: (repo: string, branch: string) => Promise<void>;
  onOthers: () => void;
  cancel: React.ReactNode;
}

/** Which repo, of those arch-desk was given, and which branch of it. */
function Choose({ choice, now, busy, error, onConnect, onOthers, cancel }: ChooseProps) {
  const { repos } = choice;
  const first = repos.find(({ name }) => name === now?.repo) ?? repos[0];
  const [repo, setRepo] = useState(first?.name ?? "");
  const [branch, setBranch] = useState(
    first && first.name === now?.repo ? now.branch : (first?.branch ?? ""),
  );
  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onConnect(repo, branch.trim());
      }}
    >
      <Field label="Which repo has your standards?">
        <Select
          value={repo}
          onChange={(event) => {
            setRepo(event.target.value);
            setBranch(repos.find(({ name }) => name === event.target.value)?.branch ?? "");
          }}
        >
          {repos.map(({ name }) => (
            <option key={name}>{name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Branch">
        <Input
          mono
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
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" disabled={busy || !branch.trim()}>
          {busy ? "Connecting…" : "Connect this repo"}
        </Button>
        {cancel}
      </div>
      <p className="muted small">
        Not listed?{" "}
        <LinkButton disabled={busy} onClick={onOthers}>
          Pick other repos on GitHub
        </LinkButton>
      </p>
    </form>
  );
}
