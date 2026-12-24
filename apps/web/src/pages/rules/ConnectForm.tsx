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
  onConnect: (repo: string, branch: string) => Promise<void>;
  /** Null the first time: there's nothing to go back to. */
  onCancel: (() => void) | null;
}

type Choice = Extract<NextStep, { step: "choose" }>;

/**
 * One button that goes to GitHub, where they make the connection and pick the repo. It carries on
 * by itself when they come back. They only choose here when GitHub gave more than one repo.
 */
export function ConnectForm({ api, now, account, onConnect, onCancel }: ConnectFormProps) {
  const [does, setDoes] = useState<"connecting" | "leaving" | null>(() =>
    // Just back from GitHub, so it carries on straight away.
    peekGitHub() ? "connecting" : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  /** The company account that owns the repo, or null for their own. */
  const [company, setCompany] = useState<string | null>(null);
  const companyBox = useRef<HTMLInputElement>(null);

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
  const choose = async (next: Choice) => {
    const [only, ...others] = next.repos;
    if (only && !others.length && (only.name !== now?.repo || now.access !== "app")) {
      await onConnect(only.name, only.branch);
    } else setChoice(next);
    setDoes(null);
  };

  const begin = () =>
    run(async () => {
      const next = await api.gitHub(company?.trim() || undefined);
      if (next.step === "choose") return choose(next);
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
  const naming = company !== null;
  useEffect(() => {
    if (naming) companyBox.current?.focus();
  }, [naming]);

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
  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        void begin();
      }}
    >
      <p>
        {account
          ? `Your GitHub app is still set up, in ${account}'s account. There's nothing to create again.`
          : "Sign in to GitHub first, then pick the repo there. arch-desk can only read it."}
      </p>
      {company !== null && (
        <Field label="Company account on GitHub" hint="The first part of the repo's address.">
          <Input
            mono
            ref={companyBox}
            required
            maxLength={39}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            placeholder="your-company"
            value={company}
            onChange={(event) => {
              setCompany(event.target.value);
            }}
          />
        </Field>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" disabled={busy || company?.trim() === ""}>
          {does === "leaving"
            ? "Opening GitHub…"
            : does === "connecting"
              ? "Connecting…"
              : "Connect GitHub"}
        </Button>
        {cancel}
      </div>
      <p className="muted small">
        {company === null
          ? "Is the repo in a company account? "
          : "Is the repo in your own account? "}
        <LinkButton
          disabled={busy}
          onClick={() => {
            setCompany(company === null ? "" : null);
          }}
        >
          {company === null ? "Name the company account" : "Use my own account"}
        </LinkButton>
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
