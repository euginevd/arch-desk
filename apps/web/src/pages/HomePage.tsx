import {
  AssistantMark,
  Badge,
  ButtonLink,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { ArrowRight, CalendarDays, Layers, MessageSquare, TriangleAlert, User } from "lucide-react";
import type { ReactNode } from "react";
import type { DecisionsApi, DesignSummary, Home, ToSign } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import { AskBox } from "../components/AskBox";
import { DateTile } from "../components/DateTile";
import { count } from "../design-words";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import {
  capital,
  Due,
  findingsOf,
  inWords,
  ledeOf,
  RECOMMENDATION,
  whyFirst,
} from "../review-words";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { POLL_MS, usePoll } from "../use-poll";
import { ago, day } from "../when";
import { toReview } from "./decisions/Evidence";
import { ResultBadge } from "./decisions/words";
import { RECOMMENDS } from "./design/Recommend";
import { toneOf } from "./go-live/words";
import "./HomePage.css";

type Work = NonNullable<Home["namedArchitect"]>;
/** Home is short. Reviews and Decisions have the rest. */
const [QUEUE, OTHERS, DATES, SERIOUS, RECENT] = [4, 3, 3, 3, 4];

/** The Reviewer portal's first page: the next decision, then what else waits on this person. */
export function HomePage({ api, me, onAsk }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const work = home?.namedArchitect;
  // Home is shared by the three products, and shows only the ones that are on.
  const architecture = me.features.includes("architecture-team");
  // A team can write at any time. Agents at work are worth a closer look.
  usePoll(reload, Boolean(work), work?.figures.underWay ? POLL_MS : 30_000);
  return (
    <div className="desk-home">
      <div className="ink-panel desk-top">
        <PageHeader {...greeting(me.name)} line={work && architecture && lineFor(work)} />
        {onAsk && <AskBox prompt="Ask about any design or past decision" onAsk={onAsk} />}
        {work && architecture && isQuiet(work) && <Figures work={work} />}
      </div>
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !home ? (
        <>
          <Loading>Loading what&apos;s waiting…</Loading>
          <Skeleton rows={4} />
        </>
      ) : (
        work &&
        (architecture ? (
          <Waiting
            work={work}
            recent={
              isQuiet(work) &&
              me.can.includes("decisions.read") && <Recent load={api.decisions.signed} />
            }
          />
        ) : (
          <div className="desk-cols desk-alone">
            <section className="desk-card" aria-labelledby="queue">
              <h2 id="queue">Waiting on you</h2>
              <Others rows={goLiveRows(work)} label="Waiting on you" />
            </section>
          </div>
        ))
      )}
    </div>
  );
}

/** "12 designs need you: 11 awaiting your decision and 1 interrupted review." The parts add up. */
function lineFor({ toSign, stopped, goLive }: Work): string {
  const waiting = toSign.length + stopped.length + goLive.length;
  if (!waiting) return `No designs are awaiting your decision.`;
  if (waiting === toSign.length) {
    return `${count(waiting, "design")} ${waiting === 1 ? "is" : "are"} awaiting your decision.`;
  }
  const parts = [
    ...(toSign.length ? [`${String(toSign.length)} awaiting your decision`] : []),
    ...(stopped.length ? [count(stopped.length, "interrupted review")] : []),
    ...(goLive.length ? [`${String(goLive.length)} on the way to going live`] : []),
  ];
  return `${count(waiting, "design")} ${waiting === 1 ? "needs" : "need"} you: ${sentence(parts)}.`;
}

/** "one, two and three" */
const sentence = (parts: readonly string[]) =>
  [parts.slice(0, -1).join(", "), ...parts.slice(-1)].filter(Boolean).join(" and ");

/** Nothing to decide first. On any other day the design that's next has that room. */
const isQuiet = ({ toSign, goLive }: Work) => !toSign.length && !goLive.length;

/** Where every design is, in four numbers. Each opens the list behind it. */
function Figures({ work: { toSign, figures } }: { work: Work }) {
  const all = [
    { label: "To decide", n: toSign.length, says: "awaiting your signature", to: "designs" },
    {
      label: "In AI review",
      n: figures.underWay,
      says: "nothing for you to do yet",
      to: "designs",
    },
    { label: "Back with teams", n: figures.withTeams, says: "changes requested", to: "designs" },
    { label: "Signed", n: figures.signedThisMonth, says: "this month", to: "decisions" },
  ];
  return (
    <ul className="ink-figures" aria-label="Where designs are">
      {all.map(({ label, n, says, to }) => (
        <li key={label}>
          <a href={href(to)}>
            <span>{label}</span>
            <b>{n}</b>
            <small>{says}</small>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The newest signed decisions, so the page is worth opening on a quiet day. */
function Recent({ load }: { load: DecisionsApi["signed"] }) {
  const { data } = useLoaded(load);
  const newest = (data ?? [])
    .toSorted((a, b) => (b.record.signature?.at ?? "").localeCompare(a.record.signature?.at ?? ""))
    .slice(0, RECENT);
  if (!newest.length) return null;
  return (
    <section className="desk-card" aria-labelledby="recent">
      <div className="desk-head">
        <h2 id="recent">Recently signed</h2>
        <a href={href("decisions")}>View all decisions</a>
      </div>
      <ul className="desk-rows" aria-label="Recently signed">
        {newest.map(({ record: { id, designName, signature, result, status } }) => (
          <li key={id}>
            <a href={href("decisions", id)}>
              <span className="desk-what">
                <b>{designName}</b>
                <small>
                  {id}
                  {signature && ` · ${signature.by.name}, ${day(signature.at)}`}
                </small>
              </span>
              <ResultBadge result={result} old={status === "superseded"} />
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Waiting({ work, recent }: { work: Work; recent: ReactNode }) {
  const [next, ...rest] = work.toSign;
  const queue = [...rest, ...work.stopped];
  // With no design to decide, a go-live that waits on them comes first instead.
  const live = next ? undefined : work.goLive[0];
  const lives = goLiveRows(live ? { ...work, goLive: work.goLive.slice(1) } : work);
  const others = [...evidenceRows(work), ...messageRows(work), ...lives];
  const dates = datesOf(work);
  // A card is only here while it has something to show.
  const queues = queue.length > 0 || others.length > 0;
  const beside = dates.length > 0 || work.pattern !== null;
  return (
    <>
      {next ? (
        <Priority design={next} others={rest} messages={work.messages} />
      ) : live ? (
        <section className="priority live" aria-label="Priority review">
          <div className="priority-main">
            <p className="priority-kicker">
              <Badge tone={toneOf(live.stage)}>AI testing</Badge>
              <span>{live.design.id}</span>
            </p>
            <h2>{live.design.name}</h2>
            <p>{live.stage.says}. No designs are awaiting your decision.</p>
            <div className="priority-go">
              <ButtonLink href={href("go-live", live.design.id)}>
                Open its AI testing
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </ButtonLink>
            </div>
          </div>
        </section>
      ) : (
        <section className="priority clear" aria-label="Priority review">
          <div className="priority-main">
            <h2>Nothing needs your decision right now.</h2>
            <p>A design shows here once the AI review has finished.</p>
          </div>
        </section>
      )}
      {(queues || beside) && (
        <div className={queues && beside ? "desk-cols" : "desk-cols desk-alone"}>
          {queues && (
            <section className="desk-card" aria-labelledby="queue">
              <div className="desk-head">
                <span className="tile-icon" aria-hidden="true">
                  <Layers size={20} strokeWidth={1.75} />
                </span>
                <div>
                  <h2 id="queue">{queue.length ? "Review queue" : "Also waiting on you"}</h2>
                  {queue.length > 0 && (
                    <p>
                      {count(queue.length, next ? "more design" : "design")}{" "}
                      {queue.length === 1 ? "needs" : "need"} you
                    </p>
                  )}
                </div>
                <a href={href("designs")}>View all reviews</a>
              </div>
              {queue.length > 0 && <Queue designs={queue.slice(0, QUEUE)} />}
              {others.length > 0 && (
                <>
                  {queue.length > 0 && <h3>Also waiting on you</h3>}
                  <Others rows={others.slice(0, OTHERS)} label="Also waiting on you" />
                </>
              )}
            </section>
          )}
          {beside && (
            <div className="desk-side">
              {dates.length > 0 && <Deadlines dates={dates} />}
              {work.pattern && <Emerging pattern={work.pattern} />}
            </div>
          )}
        </div>
      )}
      {recent}
    </>
  );
}

/** The one to decide first: why it's first, what the AI review says, and what's left to a person. */
function Priority({
  design,
  others,
  messages,
}: {
  design: ToSign;
  others: readonly DesignSummary[];
  messages: Work["messages"];
}) {
  const { id, draft, team, name, version, openFindings } = design;
  const message = messages.find((each) => each.design.id === id);
  const why = whyFirst(design, others);
  // With nothing serious open, what the review covered goes under the date instead.
  const calm = !draft?.open.some((each) => each.level !== "low");
  const context = draft && (ledeOf(draft.context, 200) ?? draft.summary);
  return (
    <section className="priority" aria-label="Priority review">
      <div className="priority-main">
        <p className="priority-kicker">
          <Badge tone="info">Priority review</Badge>
          <span>{team.name}</span>
          <span>{id}</span>
          <span>Version {version}</span>
        </p>
        <h2>{name}</h2>
        {why && <p className="priority-why">First because of {why}.</p>}
        {draft && (
          <>
            <div className={`recommends recommends-${draft.result}`}>
              <AgentIcon agent="chief-architect" />
              <p>
                <small>AI recommendation</small>
                <b>{RECOMMENDATION[draft.result]}</b>
              </p>
            </div>
            <div className={calm ? "priority-parts two" : "priority-parts"}>
              <div>
                <h3>Design context</h3>
                <p>{context}</p>
              </div>
              <div>
                <h3>Key findings</h3>
                <KeyFindings draft={draft} />
              </div>
              {!calm && (
                <div>
                  <h3>Review coverage</h3>
                  <Coverage draft={draft} />
                </div>
              )}
            </div>
            {draft.recommended.map(({ by, result }) => (
              <p key={by} className="priority-said">
                {by} {RECOMMENDS[result]}.
              </p>
            ))}
          </>
        )}
        <div className="priority-go">
          <ButtonLink href={href("designs", id)}>
            Review and decide
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </ButtonLink>
          <span>
            <User size={17} strokeWidth={1.75} aria-hidden="true" />
            Awaiting your decision
          </span>
          {openFindings > 0 && (
            <span>
              <TriangleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
              {count(openFindings, "finding")} to assess
            </span>
          )}
          {message && (
            <a href={messageTo(message)}>
              <MessageSquare size={17} strokeWidth={1.75} aria-hidden="true" />
              New message from {message.by}
            </a>
          )}
        </div>
      </div>
      <div className="priority-side">
        <div className="priority-due">
          <span className="tile-icon" aria-hidden="true">
            <CalendarDays size={20} strokeWidth={1.75} />
          </span>
          <p>
            <small>Decision due</small>
            <Due design={design} />
          </p>
        </div>
        {draft &&
          (calm ? (
            <div className="priority-covered">
              <h3>Review coverage</h3>
              <Coverage draft={draft} />
            </div>
          ) : (
            <Serious id={id} open={draft.open} />
          ))}
      </div>
    </section>
  );
}
type Draft = NonNullable<ToSign["draft"]>;

/** How many there are at each level, then the ones that aren't beside it already. */
function KeyFindings({ draft: { open, fixed } }: { draft: Draft }) {
  if (!open.length && !fixed) return <p>No open findings.</p>;
  const at = (level: string) => open.filter((each) => each.level === level);
  const [high, medium, low] = [at("high"), at("medium"), at("low")];
  return (
    <ul>
      {high.length > 0 && <li>{count(high.length, "high-severity finding")}</li>}
      {high.length > 0
        ? medium.slice(0, 2).map((each) => <li key={each.id}>{each.title}</li>)
        : medium.length > 0 && <li>{count(medium.length, "medium-severity finding")}</li>}
      {high.length > 0 && medium.length > 2 && <li>{medium.length - 2} more medium</li>}
      {low.length > 0 && <li>{low.length} low, advice only</li>}
      {fixed > 0 && <li>{fixed} fixed in this version</li>}
    </ul>
  );
}

/** What the AI review did, from its own record. */
function Coverage({ draft: { coverage } }: { draft: Draft }) {
  const { finished, of, standards, builtIn } = coverage;
  if (!of) return <p>Reviewed in a coding agent, outside arch-desk.</p>;
  if (builtIn) {
    return (
      <ul>
        <li>Built-in checks only, with no AI model</li>
        <li>They look for a few known problems, not every standard</li>
      </ul>
    );
  }
  return (
    <ul>
      <li>
        {finished.length === of
          ? `All ${inWords(of)} AI reviewers finished`
          : `${String(finished.length)} of ${String(of)} AI reviewers finished`}
      </li>
      {standards > 0 && <li>{count(standards, "standard")} checked</li>}
    </ul>
  );
}

/** The most serious open findings. Each one opens on its evidence. */
function Serious({ id, open }: { id: string; open: Draft["open"] }) {
  const high = open.filter((each) => each.level === "high");
  const list = high.length ? high : open.filter((each) => each.level === "medium");
  return (
    <>
      <h3>
        {high.length ? "High-risk findings" : "Medium-risk findings"} ({list.length})
      </h3>
      <ul className="serious" aria-label={high.length ? "High-risk findings" : "Findings"}>
        {list.slice(0, SERIOUS).map(({ id: finding, title, why, rule, level }) => (
          <li key={finding}>
            <a className={`serious-${level}`} href={href("designs", id, finding)}>
              <span>
                <b>{title}</b>
                <small>
                  {start(why)} <code>{rule}</code>
                </small>
              </span>
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
      {list.length > SERIOUS && (
        <a className="serious-all" href={href("designs", id)}>
          See all {list.length}
        </a>
      )}
    </>
  );
}

/** The designs after the first. Only ones this person has to act on. */
function Queue({ designs }: { designs: readonly DesignSummary[] }) {
  return (
    <table className="rows-table queue" aria-labelledby="queue">
      <thead>
        <tr>
          <th scope="col">Design</th>
          <th scope="col">Status</th>
          <th scope="col">Findings</th>
          <th scope="col">Due</th>
        </tr>
      </thead>
      <tbody>
        {designs.map((each) => {
          const interrupted = each.review?.status === "stopped";
          return (
            <tr key={each.id}>
              <th scope="row">
                <a className="row-link" href={href("designs", each.id)}>
                  {each.name}
                </a>
                <small>
                  {each.id} · {each.team.name} · Version {each.version}
                </small>
              </th>
              <td>
                {interrupted ? (
                  <Badge>Review interrupted</Badge>
                ) : (
                  <Badge tone="warn">Awaiting your decision</Badge>
                )}
              </td>
              <td>{interrupted ? each.stuck?.reason : findingsOf(each)}</td>
              <td>
                <Due design={each} />
                {interrupted && "Not set"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface Row {
  key: string;
  to: string;
  badge: ReactNode;
  title: string;
  sub: string;
  end?: ReactNode;
}

/** What waits on them that isn't a design to decide: messages and go-live checks. */
function Others({ rows, label }: { rows: readonly Row[]; label: string }) {
  if (!rows.length) return <p className="desk-none">Anything that needs you shows up here.</p>;
  return (
    <ul className="desk-rows" aria-label={label}>
      {rows.map(({ key, to, badge, title, sub, end }) => (
        <li key={key}>
          <a href={to}>
            {badge}
            <span className="desk-what">
              <b>{title}</b>
              <small>{sub}</small>
            </span>
            {end}
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

const messageTo = ({ id, design, comment }: Work["messages"][number]) =>
  comment
    ? href("designs", design.id, "comments", comment)
    : href("designs", design.id, "messages", id);

const messageRows = (work: Work): Row[] =>
  work.messages
    // The one on the priority review is on its card.
    .filter((each) => each.design.id !== work.toSign[0]?.id)
    .map((each) => ({
      key: `message ${each.id}`,
      to: messageTo(each),
      badge: <Badge tone="info">Message</Badge>,
      title: `${each.by} ${each.comment ? "commented on" : "wrote about"} ${each.design.name}`,
      sub: start(each.words),
      end: <small>{ago(each.at)}</small>,
    }));

/** Conditions the team has given evidence for, which close once a reviewer has read it. */
const evidenceRows = (work: Work): Row[] =>
  work.conditions.filter(toReview).map((each) => ({
    key: `evidence ${each.decisionId} ${String(each.n)}`,
    to: href("decisions", "conditions"),
    badge: <Badge tone="info">Evidence</Badge>,
    title: `Evidence to review for ${each.design.name}`,
    sub: start(each.text),
  }));

const goLiveRows = (work: Work): Row[] =>
  work.goLive.map(({ design, stage }) => ({
    key: `go-live ${design.id}`,
    to: href("go-live", design.id),
    badge: <Badge tone={toneOf(stage)}>AI testing</Badge>,
    title: design.name,
    sub: stage.says,
  }));

/** The words, cut at a space when there are many. */
const start = (words: string, most = 90) =>
  words.length <= most ? words : `${words.slice(0, most).replace(/\s+\S*$/, "")}…`;

/** What still has to happen after a signature: approval conditions, and exceptions that end. */
const datesOf = ({ conditions, exceptions, checkups }: Work) =>
  [
    ...conditions.map((each) => ({
      key: `${each.decisionId} ${String(each.n)}`,
      to: href("decisions", "conditions"),
      on: each.dueOn,
      late: each.state === "late",
      kind: "Approval condition",
      title: each.text,
      design: each.design.name,
    })),
    ...exceptions.map((each) => ({
      key: each.id,
      to: href("decisions", each.id),
      on: each.endsOn,
      late: each.state === "ended",
      kind: `Exception ${each.id} ${each.state === "ended" ? "has expired" : "expires"}`,
      title: each.title,
      design: each.designName,
    })),
    ...checkups.map((each) => ({
      key: `checkup ${each.decisionId}`,
      to: href("decisions"),
      on: each.dueOn,
      late: each.state === "due",
      kind: "Decision to check again",
      title: each.design.name,
      design: each.decisionId,
    })),
  ].sort((a, b) => a.on.localeCompare(b.on));

function Deadlines({ dates }: { dates: ReturnType<typeof datesOf> }) {
  const title = "Upcoming governance deadlines";
  return (
    <section className="desk-card" aria-labelledby="deadlines">
      <div className="desk-head">
        <h2 id="deadlines">{title}</h2>
        <a href={href("decisions", "conditions")}>
          {dates.length > DATES ? `All ${String(dates.length)}` : "See all"}
        </a>
      </div>
      <ul className="desk-dates" aria-label={title}>
        {dates.slice(0, DATES).map(({ key, to, on, late, kind, title: what, design }) => (
          <li key={key}>
            <a href={to}>
              <DateTile on={on} late={late} />
              <span className="desk-what">
                <b>{what}</b>
                <small>
                  {kind} · {design}
                </small>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The same gap in several designs, each linked to the finding that shows it. */
function Emerging({
  pattern: { rule, name, designs, days },
}: {
  pattern: NonNullable<Work["pattern"]>;
}) {
  return (
    <section className="desk-card emerging" aria-labelledby="emerging">
      <h2 id="emerging">
        <AssistantMark size={22} />
        Emerging patterns
      </h2>
      <p>
        {capital(inWords(designs.length, "design"))} in {days} days missed{" "}
        <a href={href("standards", rule)}>{name}</a>:{" "}
        {designs.map((each, i) => (
          <span key={each.id}>
            {i > 0 && ", "}
            <a href={href("designs", each.id, each.finding)}>{each.name}</a>
          </span>
        ))}
        .
      </p>
    </section>
  );
}
