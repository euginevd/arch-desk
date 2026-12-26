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
} from "@arch-desk/ui";
import { ArrowLeft } from "lucide-react";
import { useCallback, useState } from "react";
import type { WorkRequest } from "../../api";
import { StageLine } from "../../components/Stages";
import type { PageProps } from "../../menu";
import { go, href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";
import { day } from "../../when";
import "../design/design.css";
import "../design/sign.css";
import { BusinessCase } from "./BusinessCase";
import { Notes } from "./Notes";
import { Also, Decided, Facts, Part, PastRow, Path, ReuseRow, RuleRow } from "./parts";
import { SponsorPage } from "./SponsorPage";
import { Talk } from "./Talk";
import { Trail } from "./Trail";
import { answered, costWords, KINDS, phasesOf, questionsFor, SIZES, stateOf } from "./words";

/** Between two looks while the desk is answering. */
const ANSWER_MS = 1000;

/** One request: the talk and what to do next on the left, and its page on the right. */
export function RequestPage({ api, me, id }: PageProps & { id: string }) {
  const load = useCallback(() => api.requests.open(id), [api, id]);
  const { data: request, error, set, reload } = useLoaded(load);
  const change = useChange();
  const answering = request?.talk.at(-1)?.status === "waiting";
  usePoll(
    reload,
    (answering || request?.advising === true || request?.case?.drafting === true) && !change.busy,
    ANSWER_MS,
  );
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
  const phases = phasesOf(request);
  const costs = request.costs && costWords(request.costs);
  const onNote = (words: string) => run(() => api.requests.note(id, words));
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
        actions={phases && <StageLine stages={phases} />}
      />
      {phases && !asking && <Trail request={request} />}
      {request.casePage ? (
        <BusinessCase
          // A new draft, or someone else's turn, starts the page again from what's saved.
          key={`${String(request.case?.drafting)} ${String(request.case?.status)} ${String(request.case?.writes)}`}
          api={api.requests}
          request={request}
          first={request.casePage}
          name={me.name}
          confirms={me.can.includes("conditions.close")}
          onChange={set}
          onGone={() => {
            go("early-checks");
          }}
        />
      ) : request.backs ? (
        <SponsorPage
          request={request}
          name={me.name}
          busy={change.busy}
          error={change.error}
          onNote={onNote}
          onDecide={(result, reasons) => {
            void run(() => api.requests.decide(id, { result, reasons }));
          }}
        />
      ) : (
        <div className="request-both">
          <Panel title="The request">
            <After request={request} />
            {asking && request.talk.length > 0 && (
              <Talk
                turns={request.talk}
                open={request.talks}
                ready={!next}
                busy={change.busy}
                onSay={(words) => run(() => api.requests.say(id, words))}
              />
            )}
            <dl className="request-answers">
              {!asking && request.title && (
                <div className="is-wide">
                  <dt>{request.own ? "In your words" : "In their words"}</dt>
                  <dd>{request.words}</dd>
                </div>
              )}
              {answered(request).map((each, at, all) => (
                <div
                  key={each.ask}
                  className={at === all.length - 1 && at % 2 === 0 ? "is-wide" : undefined}
                >
                  <dt>{each.ask}</dt>
                  <dd>{each.says}</dd>
                </div>
              ))}
              {!!request.facts?.length && (
                <div className="is-wide">
                  <dt>{request.own ? "What else you said" : "What else they said"}</dt>
                  <dd>
                    <Facts of={request.facts} />
                  </dd>
                  {asking && (
                    <small>Your sponsor reads this. If it&apos;s wrong, tell the desk.</small>
                  )}
                </div>
              )}
              {costs && (
                <div className="is-wide">
                  <dt>What does it cost today?</dt>
                  <dd>{costs.says}</dd>
                  <small>{costs.sum}</small>
                </div>
              )}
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
            <Notes
              notes={request.notes}
              to={request.own ? askerOf(request) : null}
              busy={change.busy}
              onSend={onNote}
              asker
            >
              <h2>Messages{askerOf(request) ? ` with ${askerOf(request) ?? ""}` : ""}</h2>
            </Notes>
            {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
            {request.own && (asking || request.status === "sent") && (
              <Withdraw
                sent={!asking}
                busy={change.busy || answering}
                onWithdraw={() => {
                  void run(() => api.requests.withdraw(id));
                }}
              />
            )}
          </Panel>
          <Panel
            title="Early architecture check"
            note={asking || request.status === "sent" ? "Draft" : undefined}
            as="article"
          >
            <p className="muted small">
              From our own records, against version {request.rulesVersion} of the rules.
              {asking && " If something's wrong, tell the desk."}
            </p>
            <Part title="Duplicates" line="Past requests like this one, and how they went.">
              {request.page.duplicates.map((each) => (
                <PastRow
                  key={each.id}
                  past={each}
                  busy={change.busy || answering}
                  onJoin={
                    asking && each.by !== request.by
                      ? () => {
                          void run(() => api.requests.join(id, each.id));
                        }
                      : undefined
                  }
                />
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
            <Part
              title="Rules"
              line="The ones likely to apply. Open one to see what could block it."
            >
              {request.page.rules.map((each) => (
                <RuleRow key={each.id} rule={each} reads={me.can.includes("rules.read")} />
              ))}
              {!request.page.rules.length && <li className="muted">No rule stands out.</li>}
            </Part>
            <Also page={request.page} />
            <Path path={request.page.path} />
          </Panel>
        </div>
      )}
    </div>
  );
}

/** Who can ask about it now: its sponsor, then whoever writes the business case. */
const askerOf = ({ status, sponsor, case: written }: WorkRequest) =>
  status === "sent" ? sponsor : written?.status === "open" ? written.writer : null;

/** Where the business case is, for whoever asked. */
function caseWords({ sponsor, case: written }: WorkRequest): string {
  const signs = sponsor ?? "The sponsor";
  if (written?.status === "sent") return `The business case is written. ${signs} has it to sign.`;
  return written?.writer
    ? `${written.writer} is writing the business case, and may ask you something here.`
    : "Next is the business case. Whoever writes it may ask you something here.";
}

/** Where it's up to, once it has left its author. */
function After({ request }: { request: WorkRequest }) {
  const says =
    request.status === "reused"
      ? "Closed, to use what's already there."
      : request.status === "withdrawn"
        ? "You took this back. Nobody else can see it."
        : request.status === "sent" && !request.waits
          ? `${request.sponsor ?? "The sponsor"} has it. Anything they ask or decide shows here.`
          : null;
  if (request.joinedTo) {
    return (
      <p className="request-after">
        You joined <a href={href("early-checks", request.joinedTo)}>{request.joinedTo}</a>. The
        answer shows there.
      </p>
    );
  }
  if (request.decided && request.result) {
    return (
      <>
        {request.asks === "you" && (
          <p className="request-after is-yours">
            {askerOf(request)} asked you something. Answer it under Messages.
          </p>
        )}
        <Decided
          result={request.result}
          reasons={request.decided.reasons}
          by={`${request.sponsor ?? "The sponsor"}, ${day(request.decided.at)}`}
          next={request.result === "go-ahead" ? caseWords(request) : undefined}
        />
      </>
    );
  }
  if (request.asks === "you") {
    return (
      <p className="request-after is-yours">
        {request.sponsor ?? "Your sponsor"} asked you something. Answer it under Messages.
      </p>
    );
  }
  return says && <p className="request-after">{says}</p>;
}

/** Taking it back. It asks once more, because it can't be undone. */
function Withdraw({
  sent,
  busy,
  onWithdraw,
}: {
  sent: boolean;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button
        type="button"
        className="request-link"
        onClick={() => {
          setSure(true);
        }}
      >
        {sent ? "Take this request back" : "I don't need this any more"}
      </button>
    );
  }
  return (
    <div className="request-sure" role="group" aria-label="Take it back">
      <p>
        {sent ? "Your sponsor won't see it any more, and gets told." : "This closes it."} It
        can&apos;t be opened again.
      </p>
      <Button variant="secondary" disabled={busy} onClick={onWithdraw}>
        Yes, take it back
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          setSure(false);
        }}
      >
        Keep it
      </Button>
    </div>
  );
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
        </>
      )}
      <div className="request-act">
        <Button
          disabled={busy || !sponsor}
          onClick={() => {
            onSend(sponsor);
          }}
        >
          Send it to your sponsor
        </Button>
        {reuse && (
          <Button variant="secondary" disabled={busy} onClick={onReuse}>
            Use what we have
          </Button>
        )}
      </div>
      {reuse && (
        <small>
          If something under Reuse already does the job, use that and talk to its owner. This closes
          the request.
        </small>
      )}
    </div>
  );
}
