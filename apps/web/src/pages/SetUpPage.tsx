import {
  Button,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Loading,
  PageHeader,
  Panel,
} from "@arch-desk/ui";
import { useCallback, useState } from "react";
import type { Api, Me, Rule, RulesApi, RulesSetUp, Version } from "../api";
import { LogoPicker } from "../components/LogoPicker";
import { Step, Steps } from "../components/Steps";
import { href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { connectAndLoad } from "./rules/connect";
import { ConnectForm } from "./rules/ConnectForm";
import { RuleWords } from "./rules/RuleWords";
import { count, TYPE } from "./rules/words";
import "./rules/connection.css";
import "./SetUpPage.css";

interface SetUpPageProps {
  api: Api;
  me: Me;
  /** Reads the person again. The portals open once that says it's set up. */
  refresh: () => Promise<void>;
}

/** All a new install shows: whose it is, where their standards are, and turning them on. */
export function SetUpPage({ api, me, refresh }: SetUpPageProps) {
  const { data, error, reload } = useLoaded(api.rules.setUp);
  /** Which finished step they've gone back to. */
  const [again, setAgain] = useState<"company" | "standards" | null>(null);
  const company = again === "company" || !me.named;
  const loaded = data && loadedFrom(data);
  const standards = !company && (again === "standards" || !loaded);
  const check = !company && !standards;
  return (
    <div className="set-up">
      <PageHeader
        title={`Welcome, ${me.name.split(" ")[0] ?? me.name}`}
        line="Three short steps, and then everyone can start."
      />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !data ? (
        <Loading>Loading the setup steps…</Loading>
      ) : (
        <Panel label="Setup">
          <Steps label="Setup steps">
            <Step
              n={1}
              is={company ? "now" : "done"}
              title="Your company"
              says={
                company ? (
                  "Its name and logo go on every page and every document."
                ) : (
                  <>
                    {me.workspace}.{" "}
                    <LinkButton
                      onClick={() => {
                        setAgain("company");
                      }}
                    >
                      Change <span className="visually-hidden">your company</span>
                    </LinkButton>
                  </>
                )
              }
            >
              {company && (
                <Company
                  api={api}
                  me={me}
                  refresh={refresh}
                  onDone={() => {
                    setAgain(null);
                  }}
                />
              )}
            </Step>
            <Step
              n={2}
              is={standards ? "now" : loaded ? "done" : "later"}
              title="Your standards"
              says={
                !standards && loaded ? (
                  <>
                    {data.connection?.repo === data.sample
                      ? "The sample standards"
                      : data.connection?.repo}
                    .{" "}
                    {!company && (
                      <LinkButton
                        onClick={() => {
                          setAgain("standards");
                        }}
                      >
                        Change <span className="visually-hidden">where your standards are</span>
                      </LinkButton>
                    )}
                  </>
                ) : (
                  "The rules every design is checked against. Where do you keep them?"
                )
              }
            >
              {standards && (
                <Sources
                  api={api.rules}
                  data={data}
                  onLoaded={async () => {
                    await reload();
                    setAgain(null);
                  }}
                />
              )}
            </Step>
            <Step
              n={3}
              is={check ? "now" : "later"}
              title="Check them"
              says={
                check
                  ? "This is what we found. Nothing is checked against it until you turn it on."
                  : "See what we found, then turn it on."
              }
            >
              {check && loaded && (
                <Found
                  api={api.rules}
                  version={loaded}
                  reload={reload}
                  onOn={async () => {
                    window.location.hash = href("overview");
                    await refresh();
                  }}
                />
              )}
            </Step>
          </Steps>
        </Panel>
      )}
    </div>
  );
}

/** What was read from the place that's connected now, if anything was. */
const loadedFrom = ({ connection, versions: [newest] }: RulesSetUp): Version | null =>
  connection && newest?.repo === connection.repo && newest.branch === connection.branch
    ? newest
    : null;

interface CompanyProps {
  api: Api;
  me: Me;
  refresh: () => Promise<void>;
  onDone: () => void;
}

function Company({ api, me, refresh, onDone }: CompanyProps) {
  const { busy, error, run } = useChange();
  const [name, setName] = useState(me.workspace);
  const [said, setSaid] = useState("");
  const save = async (work: () => Promise<unknown>, words: string) => {
    setSaid("");
    const worked = await run(async () => {
      await work();
      await refresh();
    });
    if (worked) setSaid(words);
  };
  return (
    <form
      className="set-up-form"
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await api.settings.rename(name.trim());
          await refresh();
          onDone();
        });
      }}
    >
      <Field label="Company name">
        <Input
          required
          maxLength={60}
          autoComplete="organization"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </Field>
      <LogoPicker api={api.settings} me={me} busy={busy} save={save} />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" disabled={busy || !name.trim()}>
          Continue
        </Button>
        <span className="muted small" role="status">
          {said}
        </span>
      </div>
    </form>
  );
}

/** Where a company may keep its standards. Only GitHub can be read today. */
const SOURCES = [
  { id: "confluence", name: "Confluence", ready: false },
  { id: "sharepoint", name: "SharePoint", ready: false },
  { id: "github", name: "GitHub", ready: true },
  { id: "files", name: "File upload", ready: false },
] as const;

interface SourcesProps {
  api: RulesApi;
  data: RulesSetUp;
  onLoaded: () => Promise<void>;
}

function Sources({ api, data, onLoaded }: SourcesProps) {
  const { connection, installUrl, sample } = data;
  const own = connection && connection.repo !== sample ? connection : null;
  const [gitHub, setGitHub] = useState(own !== null);
  const { busy, error, run } = useChange();
  const [trouble, setTrouble] = useState<string | null>(connection?.lastProblem ?? null);
  const connect = async (repo: string, branch: string) => {
    setTrouble(null);
    const { loaded, problem } = await connectAndLoad(api, repo, branch);
    setTrouble(problem);
    if (loaded !== null) await onLoaded();
  };
  return (
    <>
      <ul className="sources" aria-label="Where your standards are kept">
        {SOURCES.map(({ id, name, ready }) => (
          <li key={id}>
            <button
              type="button"
              disabled={!ready || busy}
              aria-pressed={ready ? gitHub : undefined}
              onClick={() => {
                setGitHub(true);
              }}
            >
              <b>{name}</b>
              <small>{ready ? "A repo with your standards in it" : "Coming soon"}</small>
            </button>
          </li>
        ))}
      </ul>
      {gitHub && (
        <div className="set-up-source">
          <ConnectForm now={own} installUrl={installUrl} onConnect={connect} onCancel={null} />
        </div>
      )}
      {sample && (
        <p className="set-up-or">
          Nothing ready yet?{" "}
          <LinkButton disabled={busy} onClick={() => void run(() => connect(sample, "main"))}>
            {busy ? "Reading the sample…" : "Start with a sample"}
          </LinkButton>
          . You can swap it for your own later.
        </p>
      )}
      {(error ?? trouble) && <ErrorNotice>{error ?? trouble}</ErrorNotice>}
    </>
  );
}

interface FoundProps {
  api: RulesApi;
  version: Version;
  reload: () => Promise<void>;
  onOn: () => Promise<void>;
}

function Found({ api, version, reload, onOn }: FoundProps) {
  const { busy, error, run } = useChange();
  const broken = version.status === "broken";
  const readAgain = (
    <Button
      variant="secondary"
      disabled={busy}
      onClick={() =>
        void run(async () => {
          await api.sync();
          await reload();
        })
      }
    >
      {busy ? "Working…" : "Read them again"}
    </Button>
  );
  if (broken) {
    return (
      <>
        <p>
          <b>{count(version.problems.length, "file needs", "files need")} fixing first.</b> Fix{" "}
          {version.problems.length === 1 ? "it" : "them"} where you keep your standards, then read
          them again.
        </p>
        <ul className="set-up-problems">
          {version.problems.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {readAgain}
      </>
    );
  }
  return (
    <>
      <Rules api={api} version={version.number} />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button
          disabled={busy || version.ruleCount === 0}
          onClick={() =>
            void run(async () => {
              await api.publish(version.number);
              await onOn();
            })
          }
        >
          {busy ? "Working…" : "Turn them on"}
        </Button>
        {readAgain}
      </div>
    </>
  );
}

const KINDS: readonly Rule["type"][] = ["standard", "principle", "pattern"];

/** What was found, a line for each kind. Each opens to show what's in it. */
function Rules({ api, version }: { api: RulesApi; version: number }) {
  const load = useCallback(() => api.changes(version), [api, version]);
  const { data, error } = useLoaded(load);
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Reading what was found…</Loading>;
  if (!data.added.length) return <p>There are no standards there yet.</p>;
  return (
    <ul className="found" aria-label="What we found">
      {KINDS.flatMap((type) => {
        const rules = data.added.filter((rule) => rule.type === type);
        if (!rules.length) return [];
        const { one, many } = TYPE[type];
        return [
          <li key={type}>
            <details>
              <summary>{count(rules.length, one.toLowerCase(), many.toLowerCase())}</summary>
              <ul>
                {rules.map((rule) => (
                  <li key={rule.id}>
                    <b>{rule.name}</b>
                    <p>
                      <RuleWords links={false}>{rule.text}</RuleWords>
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          </li>,
        ];
      })}
    </ul>
  );
}
