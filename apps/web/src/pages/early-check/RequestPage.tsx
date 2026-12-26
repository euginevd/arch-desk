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
import type {
  WorkRequest,
  CheckPath,
  RequestResult,
  CheckReuse,
  CheckRule,
  PastRequest,
} from "../../api";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";
import { day } from "../../when";
import "../design/design.css";
import "../design/sign.css";
import { Talk } from "./Talk";
import { answered, KINDS, OUTCOMES, questionsFor, RESULTS, SIZES, stateOf } from "./words";

/** Between two looks while the desk is answering. */
const ANSWER_MS = 1000;

/** One request: the talk and what to do next on the left, and its page on the right. */
export function RequestPage({ api, me, id }: PageProps & { id: string }) {
  const load = useCallback(() => api.requests.open(id), [api, id]);
  const { data: request, error, set, reload } = useLoaded(load);
  const change = useChange();
  const answering = request?.talk.at(-1)?.status === "waiting";
  usePoll(reload, answering && !change.busy, ANSWER_MS);
  const back = (
    <a className="crumb" href={href("early-checks")}>
      <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
      Back to requests
    </a>
  );
  if (!request) {
    return (
      <>
        {back}
        <PageHeader title="Request" />
        {error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : (
          <>
            <Loading>Opening the request…</Loading>
            <Skeleton rows={6} />
          </>
        )}
      </>
    );
  }
  const run = (work: () => Promise<WorkRequest>) =>
    change.run(async () => {
      set(await work());
    });
  const asking = request.own && request.status === "open";
  const questions = questionsFor(request);
  const next = asking ? questions.find(({ key }) => !request.answers[key]) : undefined;
  // They pick their answers only when the desk can't talk it through.
  const picks = !request.talks || request.talk.at(-1)?.status === "failed";
  const known = !asking || !request.talk.length || request.title !== null;
  const { says, tone } = stateOf(request);
  return (
    <div className="request">
      {back}
      <PageHeader
        title={request.title ?? request.words}
        line={
          <span className="desk-meta">
            <span>{request.id}</span>
            {known && <span>{KINDS[request.kind].says}</span>}
            {request.size && <span>{SIZES[request.size]}</span>}
            <span>
              {request.own ? "Your request" : `From ${request.by}`}, {day(request.at)}
            </span>
            {request.sponsor && <span>Sponsor {request.sponsor}</span>}
            <Badge tone={tone}>{says}</Badge>
          </span>
        }
      />
      <div className="request-both">
        <Panel title="The request">
          {asking && request.talk.length > 0 && (
            <Talk
              turns={request.talk}
              open={request.talks}
              busy={change.busy}
              onSay={(words) => run(() => api.requests.say(id, words))}
            />
          )}
          <dl className="request-answers">
            {!asking && request.title && (
              <div>
                <dt>{request.own ? "In your words" : "In their words"}</dt>
                <dd>{request.words}</dd>
              </div>
            )}
            {answered(request).map((each) => (
              <div key={each.ask}>
                <dt>{each.ask}</dt>
                <dd>{each.says}</dd>
              </div>
            ))}
          </dl>
          {next && picks && !answering && (
            <fieldset className="request-ask" disabled={change.busy}>
              <legend>{next.ask}</legend>
              <small>
                Question {questions.indexOf(next) + 1} of {questions.length}
              </small>
              {next.choices.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    void run(() => api.requests.answer(id, { [next.key]: value }));
                  }}
                >
                  {label}
                </button>
              ))}
            </fieldset>
          )}
          {asking && !next && (
            <Next
              api={api.requests}
              named={request.namedSponsor}
              busy={change.busy || answering}
              reuse={request.page.reuse.length > 0}
              onSend={(sponsor) => {
                void run(() => api.requests.send(id, sponsor));
              }}
              onReuse={() => {
                void run(() => api.requests.reuse(id));
              }}
            />
          )}
          {request.waits && (
            <Decide
              name={me.name}
              busy={change.busy}
              onDecide={(result, reasons) => {
                void run(() => api.requests.decide(id, { result, reasons }));
              }}
            />
          )}
          {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
          <After request={request} />
        </Panel>
        <Panel
          title="Early architecture check"
          note={request.decided || request.status === "reused" ? undefined : "Draft"}
          as="article"
        >
          {request.decided ? (
            <p className="request-signed">
              <b>{says}.</b> {request.decided.reasons}
              <small>
                {request.sponsor}, {day(request.decided.at)}
              </small>
            </p>
          ) : (
            <p className="muted small">
              A match of your words with our own records, against version {request.rulesVersion} of
              the rules. It's a draft until the sponsor decides.
            </p>
          )}
          <Part title="Duplicates" line="Past requests like this one, and how they went.">
            {request.page.duplicates.map((each) => (
              <PastRow key={each.id} past={each} />
            ))}
            {!request.page.duplicates.length && (
              <li className="muted">Nobody has asked for anything like this.</li>
            )}
          </Part>
          <Part title="Reuse" line="What we already have that might do the job.">
            {request.page.reuse.map((each) => (
              <ReuseRow key={each.id} item={each} reads={me.can.includes("decisions.read")} />
            ))}
            {!request.page.reuse.length && (
              <li className="muted">Nothing we have looks like this.</li>
            )}
          </Part>
          <Part title="Rules" line="The ones likely to apply, and what could block it.">
            {request.page.rules.map((each) => (
              <RuleRow key={each.id} rule={each} reads={me.can.includes("rules.read")} />
            ))}
            {!request.page.rules.length && <li className="muted">No rule stands out.</li>}
          </Part>
          <Path path={request.page.path} />
        </Panel>
      </div>
    </div>
  );
}

/** Where it's up to, once it has left its author. */
function After({ request }: { request: WorkRequest }) {
  const says =
    request.status === "reused"
      ? "Closed, to use what's already there."
      : request.status === "sent" && !request.waits
        ? `${request.sponsor ?? "The sponsor"} has it. The answer shows here once they decide.`
        : request.result === "go-ahead"
          ? "It's backed, and ready for a business case."
          : null;
  return says && <p className="request-after">{says}</p>;
}

/** The page is whole, so its author picks where it goes. */
function Next({
  api,
  named,
  busy,
  reuse,
  onSend,
  onReuse,
}: {
  api: PageProps["api"]["requests"];
  /** Who they told the desk. */
  named: string | null;
  busy: boolean;
  /** Something on the page might already do the job. */
  reuse: boolean;
  onSend: (sponsor: string) => void;
  onReuse: () => void;
}) {
  const { data: sponsors, error } = useLoaded(api.sponsors);
  const [picked, setPicked] = useState("");
  const only = sponsors?.length === 1 ? sponsors[0]?.id : undefined;
  const sponsor = picked || named || only || "";
  return (
    <div className="request-next">
      <h2>What would you like to do?</h2>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {sponsors?.length === 0 ? (
        <p>Nobody here can back it yet. Ask an admin to give your sponsor the Sponsor role.</p>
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
            If something under Reuse already does the job, talk to its owner. This closes the
            request.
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
  onDecide: (result: RequestResult, reasons: string) => void;
}) {
  const [result, setResult] = useState<RequestResult>("go-ahead");
  const [reasons, setReasons] = useState("");
  return (
    <form
      className="request-sign"
      aria-label="Your answer"
      onSubmit={(event) => {
        event.preventDefault();
        onDecide(result, reasons.trim());
      }}
    >
      <fieldset>
        <legend>Do you back it?</legend>
        <div className="sign-choices">
          {(Object.keys(RESULTS) as RequestResult[]).map((each) => (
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
    <section className="request-part">
      <h3>{title}</h3>
      <p className="muted small">{line}</p>
      <ul>{children}</ul>
    </section>
  );
}

const KIND = { system: "System", design: "Signed design", blueprint: "Blueprint" } as const;

/** Who asked, when and how it went. What they wrote stays theirs. */
function PastRow({ past }: { past: PastRequest }) {
  const { says, tone } = OUTCOMES[past.outcome];
  return (
    <li>
      <div>
        <b>
          {past.by}, {day(past.at)}
        </b>{" "}
        <Badge tone={tone}>{says}</Badge>
        <small>
          {past.id} · {KINDS[past.kind].says}
        </small>
        <small className="request-source">Matched on: {past.because.join(", ")}.</small>
      </div>
    </li>
  );
}

function ReuseRow({ item, reads }: { item: CheckReuse; reads: boolean }) {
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

function RuleRow({ rule, reads }: { rule: CheckRule; reads: boolean }) {
  const { id, name, owner, text, blocks, source, because } = rule;
  return (
    <li>
      <div>
        <b>{reads ? <a href={href("standards", id)}>{`${id} ${name}`}</a> : `${id} ${name}`}</b>
        <small>Owner: {owner}</small>
        <p>{text}</p>
        {blocks && (
          <p className="request-block">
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
  <small className="request-source">
    From {source}. Matched on: {because.join(", ")}.
  </small>
);

function Path({ path }: { path: CheckPath | null }) {
  return (
    <section className="request-part">
      <h3>Path</h3>
      {path ? (
        <>
          <p>
            <b>{SIZES[path.size]}.</b> {path.sizeWhy}
          </p>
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
