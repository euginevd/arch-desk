import {
  Badge,
  Button,
  ErrorNotice,
  Field,
  Loading,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Textarea,
} from "@arch-desk/ui";
import { ArrowLeft } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import type { Idea, IdeaPath, IdeaResult, IdeaReuse, IdeaRule } from "../../api";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { day } from "../../when";
import "../design/design.css";
import "../design/sign.css";
import { answered, QUESTIONS, RESULTS, stateOf } from "./words";

/** One idea: the questions and what to do next on the left, and its page on the right. */
export function IdeaPage({ api, me, id }: PageProps & { id: string }) {
  const load = useCallback(() => api.ideas.open(id), [api, id]);
  const { data: idea, error, set } = useLoaded(load);
  const change = useChange();
  const back = (
    <a className="crumb" href={href("ideas")}>
      <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
      Back to ideas
    </a>
  );
  if (!idea) {
    return (
      <>
        {back}
        <PageHeader title="Idea" />
        {error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : (
          <>
            <Loading>Opening the idea…</Loading>
            <Skeleton rows={6} />
          </>
        )}
      </>
    );
  }
  const run = (work: () => Promise<Idea>) =>
    void change.run(async () => {
      set(await work());
    });
  const asking = idea.own && idea.status === "open";
  const next = asking ? QUESTIONS.find(({ key }) => !idea.answers[key]) : undefined;
  const { says, tone } = stateOf(idea);
  return (
    <div className="idea">
      {back}
      <PageHeader
        title={idea.words}
        line={
          <span className="desk-meta">
            <span>{idea.id}</span>
            <span>
              {idea.own ? "Your idea" : `From ${idea.by}`}, {day(idea.at)}
            </span>
            {idea.sponsor && <span>Sponsor {idea.sponsor}</span>}
            <Badge tone={tone}>{says}</Badge>
          </span>
        }
      />
      <div className="idea-both">
        <Panel title="The idea">
          <dl className="idea-answers">
            {answered(idea).map((each) => (
              <div key={each.ask}>
                <dt>{each.ask}</dt>
                <dd>{each.says}</dd>
              </div>
            ))}
          </dl>
          {next && (
            <fieldset className="idea-ask" disabled={change.busy}>
              <legend>{next.ask}</legend>
              <small>
                Question {QUESTIONS.indexOf(next) + 1} of {QUESTIONS.length}
              </small>
              {next.choices.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    run(() => api.ideas.answer(id, { [next.key]: value }));
                  }}
                >
                  {label}
                </button>
              ))}
            </fieldset>
          )}
          {asking && !next && (
            <Next
              api={api.ideas}
              busy={change.busy}
              reuse={idea.page.reuse.length > 0}
              onSend={(sponsor) => {
                run(() => api.ideas.send(id, sponsor));
              }}
              onReuse={() => {
                run(() => api.ideas.reuse(id));
              }}
            />
          )}
          {idea.waits && (
            <Decide
              name={me.name}
              busy={change.busy}
              onDecide={(result, reasons) => {
                run(() => api.ideas.decide(id, { result, reasons }));
              }}
            />
          )}
          {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
          <After idea={idea} />
        </Panel>
        <Panel
          title="Early architecture check"
          note={idea.decided || idea.status === "reused" ? undefined : "Draft"}
          as="article"
        >
          {idea.decided ? (
            <p className="idea-signed">
              <b>{says}.</b> {idea.decided.reasons}
              <small>
                {idea.sponsor}, {day(idea.decided.at)}
              </small>
            </p>
          ) : (
            <p className="muted small">
              A match of your words with our own records, against version {idea.rulesVersion} of the
              rules. It's a draft until the sponsor decides.
            </p>
          )}
          <Part title="Reuse" line="What we already have that might do the job.">
            {idea.page.reuse.map((each) => (
              <ReuseRow key={each.id} item={each} reads={me.can.includes("decisions.read")} />
            ))}
            {!idea.page.reuse.length && <li className="muted">Nothing we have looks like this.</li>}
          </Part>
          <Part title="Rules" line="The ones likely to apply, and what could block it.">
            {idea.page.rules.map((each) => (
              <RuleRow key={each.id} rule={each} reads={me.can.includes("rules.read")} />
            ))}
            {!idea.page.rules.length && <li className="muted">No rule stands out.</li>}
          </Part>
          <Path path={idea.page.path} />
        </Panel>
      </div>
    </div>
  );
}

/** Where it's up to, once it has left its author. */
function After({ idea }: { idea: Idea }) {
  const says =
    idea.status === "reused"
      ? "Closed, to use what's already there."
      : idea.status === "sent" && !idea.waits
        ? `${idea.sponsor ?? "The sponsor"} has it. The answer shows here once they decide.`
        : idea.result === "go-ahead"
          ? "It's backed, and ready for a business case."
          : null;
  return says && <p className="idea-after">{says}</p>;
}

/** The page is whole, so its author picks where it goes. */
function Next({
  api,
  busy,
  reuse,
  onSend,
  onReuse,
}: {
  api: PageProps["api"]["ideas"];
  busy: boolean;
  /** Something on the page might already do the job. */
  reuse: boolean;
  onSend: (sponsor: string) => void;
  onReuse: () => void;
}) {
  const { data: sponsors, error } = useLoaded(api.sponsors);
  const [picked, setPicked] = useState("");
  const only = sponsors?.length === 1 ? sponsors[0]?.id : undefined;
  const sponsor = picked || only || "";
  return (
    <div className="idea-next">
      <h2>What would you like to do?</h2>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {sponsors?.length === 0 ? (
        <p>Nobody here can back it yet. Ask an admin to add your sponsor as a business user.</p>
      ) : (
        <>
          <Field label="Your sponsor" hint="The person who'd own the result.">
            <Select
              value={sponsor}
              onChange={(event) => {
                setPicked(event.target.value);
              }}
            >
              <option value="">Pick someone</option>
              {sponsors?.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            disabled={busy || !sponsor}
            onClick={() => {
              onSend(sponsor);
            }}
          >
            Send it to your sponsor
          </Button>
        </>
      )}
      {reuse && (
        <>
          <Button variant="secondary" disabled={busy} onClick={onReuse}>
            Use what we have
          </Button>
          <small>
            If something under Reuse already does the job, talk to its owner. This closes the idea.
          </small>
        </>
      )}
    </div>
  );
}

/** The gate out of Initiate: the sponsor backs it, or doesn't. */
function Decide({
  name,
  busy,
  onDecide,
}: {
  name: string;
  busy: boolean;
  onDecide: (result: IdeaResult, reasons: string) => void;
}) {
  const [result, setResult] = useState<IdeaResult>("go-ahead");
  const [reasons, setReasons] = useState("");
  return (
    <form
      className="idea-sign"
      aria-label="Your answer"
      onSubmit={(event) => {
        event.preventDefault();
        onDecide(result, reasons.trim());
      }}
    >
      <fieldset>
        <legend>Do you back it?</legend>
        <div className="sign-choices">
          {(Object.keys(RESULTS) as IdeaResult[]).map((each) => (
            <label key={each}>
              <input
                type="radio"
                name="result"
                checked={result === each}
                onChange={() => {
                  setResult(each);
                }}
              />
              <b>{RESULTS[each].says}</b>
              <small>{RESULTS[each].means}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Your reason" hint="It goes on the page, in your name.">
        <Textarea
          rows={3}
          maxLength={2000}
          value={reasons}
          onChange={(event) => {
            setReasons(event.target.value);
          }}
        />
      </Field>
      <Button type="submit" disabled={busy || !reasons.trim()}>
        Decide as {name}
      </Button>
      <small>No money is spent yet. This locks the page.</small>
    </form>
  );
}

function Part({ title, line, children }: { title: string; line: string; children: ReactNode }) {
  return (
    <section className="idea-part">
      <h3>{title}</h3>
      <p className="muted small">{line}</p>
      <ul>{children}</ul>
    </section>
  );
}

const KIND = { system: "System", design: "Signed design", blueprint: "Blueprint" } as const;

function ReuseRow({ item, reads }: { item: IdeaReuse; reads: boolean }) {
  const { kind, name, about, owner, lifecycle, source, because } = item;
  return (
    <li>
      <div>
        <b>{reads && kind === "design" ? <a href={href("designs", source)}>{name}</a> : name}</b>
        <small>
          {[KIND[kind], lifecycle, owner ? `Owner: ${owner}` : null].filter(Boolean).join(" · ")}
        </small>
        {about && <p>{about}</p>}
        <Source source={source} because={because} />
      </div>
    </li>
  );
}

function RuleRow({ rule, reads }: { rule: IdeaRule; reads: boolean }) {
  const { id, name, owner, text, blocks, source, because } = rule;
  return (
    <li>
      <div>
        <b>{reads ? <a href={href("standards", id)}>{`${id} ${name}`}</a> : `${id} ${name}`}</b>
        <small>Owner: {owner}</small>
        <p>{text}</p>
        {blocks && (
          <p className="idea-block">
            <b>Could block it:</b> {blocks}
          </p>
        )}
        <Source source={source} because={because} />
      </div>
    </li>
  );
}

/** Where it came from, and why it's here. */
const Source = ({ source, because }: { source: string; because: readonly string[] }) => (
  <small className="idea-source">
    From {source}. Matched on: {because.join(", ")}.
  </small>
);

function Path({ path }: { path: IdeaPath | null }) {
  return (
    <section className="idea-part">
      <h3>Path</h3>
      {path ? (
        <>
          <p>
            <b>A {path.review} design review.</b> {path.why.join(" ")}
          </p>
          <ol>
            {path.steps.map(({ who, does }) => (
              <li key={`${who} ${does}`}>
                <b>{who}</b> {does}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="muted small">This fills in once the questions are answered.</p>
      )}
    </section>
  );
}
