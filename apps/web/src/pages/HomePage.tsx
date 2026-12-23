import {
  AssistantMark,
  Badge,
  ButtonLink,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Home, ToSign } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import { AskBox } from "../components/AskBox";
import { DateTile } from "../components/DateTile";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { capital, inWords, question, RiskBadge, TimeLeft } from "../review-words";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { POLL_MS, usePoll } from "../use-poll";
import { ago } from "../when";
import { RECOMMENDS } from "./design/Recommend";
import { toneOf } from "./go-live/words";
import "./HomePage.css";

type Work = NonNullable<Home["namedArchitect"]>;
/** Home is short. Reviews and Decisions have the rest. */
const [ROWS, DATES] = [5, 4];

/** The Architect portal's first page: the next decision, then what else waits on this person. */
export function HomePage({ api, me, onAsk }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const work = home?.namedArchitect;
  // Home is shared by the three products, and shows only the ones that are on.
  const architecture = me.features.includes("architecture-team");
  // A team can write at any time. Agents at work are worth a closer look.
  usePoll(reload, Boolean(work), work?.figures.underWay ? POLL_MS : 30_000);
  return (
    <div className="desk-home">
      <div className="desk-top">
        <PageHeader
          {...greeting(me.name)}
          line={work && architecture && lineFor(work, me.can.includes("decisions.decide"))}
        />
        <AskBox prompt="Ask about any design or past decision" onAsk={onAsk} />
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
          <Waiting work={work} signs={me.can.includes("decisions.decide")} />
        ) : (
          <div className="desk-cols desk-alone">
            <WaitingRows rows={goLiveRows(work)} title="Waiting on you" />
          </div>
        ))
      )}
    </div>
  );
}

/** "Six designs are waiting on you. Three are quick." Reviews counts them the same way. */
function lineFor({ toSign, stopped }: Work, signs: boolean): string {
  const waiting = toSign.length + stopped.length;
  if (!waiting) return `No designs are waiting for your ${signs ? "decision" : "review"}.`;
  const quick = toSign.filter(({ serious }) => !serious.high && !serious.medium).length;
  const all = `${capital(inWords(waiting, "design"))} ${waiting === 1 ? "is" : "are"} waiting on you.`;
  return quick && quick < waiting
    ? `${all} ${capital(inWords(quick))} ${quick === 1 ? "is" : "are"} quick.`
    : all;
}

function Waiting({ work, signs }: { work: Work; signs: boolean }) {
  const [next, ...rest] = work.toSign;
  const rows = rowsFor(work, rest);
  const { underWay, withTeams } = work.figures;
  return (
    <>
      {next ? (
        <Next design={next} signs={signs} />
      ) : (
        <section
          className="next clear"
          aria-label={signs ? "Your next decision" : "Your next review"}
        >
          <div className="next-main">
            <h2>Nothing needs your {signs ? "decision" : "review"} right now.</h2>
            <p>A design shows here once the architects have finished with it.</p>
          </div>
        </section>
      )}
      <div className="desk-cols">
        <WaitingRows rows={rows} title={next ? "Then these" : "Waiting on you"}>
          <p className="desk-rest">
            <span>
              {underWay} with the AI architects, {withTeams} back with their teams
            </span>
            <a href={href("designs")}>See all reviews</a>
          </p>
        </WaitingRows>
        <div className="desk-side">
          <FollowUp work={work} title={signs ? "Dates you set" : "Dates to watch"} />
          {work.pattern && <Noticed pattern={work.pattern} />}
        </div>
      </div>
    </>
  );
}

/** What waits, a few at a time. */
function WaitingRows({
  rows,
  title,
  children,
}: {
  rows: readonly Row[];
  title: string;
  children?: ReactNode;
}) {
  return (
    <section className="desk-card" aria-labelledby="then">
      <h2 id="then">
        {title}
        {rows.length > 0 && <span className="list-count">{rows.length}</span>}
      </h2>
      {rows.length ? (
        <ul className="desk-rows" aria-label="Waiting on you">
          {rows.slice(0, ROWS).map(({ key, to, badge, title, sub, end }) => (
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
      ) : (
        <p className="desk-none">Anything else that needs you shows up here.</p>
      )}
      {children}
    </section>
  );
}

const SUGGESTS = {
  approve: "The Chief architect suggests signing it.",
  "approve-with-conditions": "The Chief architect suggests signing it, with conditions.",
  "send-back": "The Chief architect suggests sending it back.",
} as const;

/** The one to decide first, as a question. */
function Next({ design, signs }: { design: ToSign; signs: boolean }) {
  const { draft, serious, team, name, version, answerIn } = design;
  return (
    <section className="next" aria-label={signs ? "Your next decision" : "Your next review"}>
      <div className="next-main">
        <p className="next-kicker">
          <b>{signs ? "Decide" : "Review"} this first</b>
          <span>{team.name}</span>
          <span>Version {version}</span>
        </p>
        <h2>{draft ? question(name, draft.result, draft.conditions) : name}</h2>
        {draft && (
          <div className="next-says">
            <AgentIcon agent="chief-architect" />
            <p>
              <b>{SUGGESTS[draft.result]}</b> {draft.summary}
            </p>
          </div>
        )}
        <div className="next-go">
          <ButtonLink href={href("designs", design.id)}>
            Open the {signs ? "decision" : "review"}
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </ButtonLink>
          <TimeLeft days={answerIn} />
        </div>
      </div>
      <ul className="next-side">
        <li>
          <RiskBadge design={design} />
          <span>{draft?.weigh ?? "It meets every must"}</span>
        </li>
        {serious.high + serious.medium > 1 && (
          <li>
            <Badge tone="warn">{serious.high + serious.medium} to weigh</Badge>
            <span>Each one has a suggested fix</span>
          </li>
        )}
        {draft?.recommended.map(({ by, result }) => (
          <li key={by}>
            <Badge tone="info">Reviewed</Badge>
            <span>
              {by} {RECOMMENDS[result]}
            </span>
          </li>
        ))}
        {draft && draft.fixed.length > 0 && (
          <li>
            <Badge tone="good">{draft.fixed.length} fixed</Badge>
            <span>{draft.fixed[0]}</span>
          </li>
        )}
      </ul>
    </section>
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

/** Everything else that waits on them: designs to sign first, then the rest. */
function rowsFor(work: Work, toSign: readonly ToSign[]): Row[] {
  return [
    ...toSign.map((each) => ({
      key: each.id,
      to: href("designs", each.id),
      badge: <RiskBadge design={each} />,
      title: each.name,
      sub: each.draft?.weigh ?? "Meets every must, with nothing to weigh",
      end: <TimeLeft days={each.answerIn} />,
    })),
    ...work.messages.map((each) => ({
      key: `message ${each.id}`,
      to: each.comment
        ? href("designs", each.design.id, "comments", each.comment)
        : href("designs", each.design.id, "messages", each.id),
      badge: <Badge tone="info">Message</Badge>,
      title: `${each.by} ${each.comment ? "commented on" : "wrote about"} ${each.design.name}`,
      sub: start(each.words),
      end: <small>{ago(each.at)}</small>,
    })),
    ...goLiveRows(work),
    ...work.stopped.map((each) => ({
      key: `stopped ${each.id}`,
      to: href("designs", each.id),
      badge: <Badge tone="bad">Stopped</Badge>,
      title: each.name,
      sub: each.stuck?.reason ?? "The review stopped. You can carry it on.",
    })),
  ];
}

const goLiveRows = (work: Work): Row[] =>
  work.goLive.map(({ design, stage }) => ({
    key: `go-live ${design.id}`,
    to: href("go-live", design.id),
    badge: <Badge tone={toneOf(stage)}>Go-live</Badge>,
    title: design.name,
    sub: stage.says,
  }));

/** The words, cut at a space when there are many. */
const start = (words: string, most = 90) =>
  words.length <= most ? words : `${words.slice(0, most).replace(/\s+\S*$/, "")}…`;

/** The dates they set: conditions to be met, and gaps they accepted until then. */
function FollowUp({ work: { conditions, exceptions }, title }: { work: Work; title: string }) {
  const dates = [
    ...conditions.map((each) => ({
      key: `${each.decisionId} ${String(each.n)}`,
      to: href("decisions", "conditions"),
      on: each.dueOn,
      late: each.state === "late",
      title: each.text,
      sub: `${each.design.name}. ${each.owner}`,
    })),
    ...exceptions.map((each) => ({
      key: each.id,
      to: href("decisions", each.id),
      on: each.endsOn,
      late: each.state === "ended",
      title: each.title,
      sub: `${each.designName}. ${each.state === "ended" ? "Accepted until then, and it's still open" : "Accepted until then"}`,
    })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  return (
    <section className="desk-card" aria-labelledby="follow-up">
      <h2 id="follow-up">
        {title}
        <a href={href("decisions", "conditions")}>
          {dates.length > DATES ? `All ${String(dates.length)}` : "See all"}
        </a>
      </h2>
      {dates.length ? (
        <ul className="desk-dates" aria-label={title}>
          {dates.slice(0, DATES).map(({ key, to, on, late, title, sub }) => (
            <li key={key}>
              <a href={to}>
                <DateTile on={on} late={late} />
                <span className="desk-what">
                  <b>{title}</b>
                  <small>{sub}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="desk-none">Conditions show here once a design is signed with some.</p>
      )}
    </section>
  );
}

/** The same gap in several designs. It's usually cheaper to fix once, at the start. */
function Noticed({
  pattern: { rule, name, designs, days },
}: {
  pattern: NonNullable<Work["pattern"]>;
}) {
  return (
    <section className="desk-card noticed" aria-labelledby="noticed">
      <h2 id="noticed">
        <AssistantMark size={24} />
        Desk noticed
      </h2>
      <p>
        {capital(inWords(designs.length, "design"))} in the last {days} days missed the same
        standard, <a href={href("standards", rule)}>{name}</a>.
      </p>
      <p className="noticed-in">
        {designs.map((each) => (
          <a key={each.id} href={href("designs", each.id)}>
            {each.name}
          </a>
        ))}
      </p>
    </section>
  );
}
