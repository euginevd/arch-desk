import {
  Badge,
  Button,
  ButtonLink,
  ErrorNotice,
  LinkButton,
  Loading,
  PageHeader,
  Panel,
  type Tone,
} from "@arch-desk/ui";
import { Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import type {
  ConditionRow,
  DecisionRow,
  DesignProgress,
  Exception,
  RuleRow,
  Standards,
} from "../api";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { day } from "../when";
import { dueIn } from "./decisions/Evidence";
import { count, DaysLeft, daysLeft, ResultBadge } from "./decisions/words";
import { AuditorPack } from "./governance/AuditorPack";
import { type Figure, figuresOf, summaryOf, teamsOf, unowned } from "./governance/figures";
import "./governance/governance.css";

/** How many each list shows before it's opened up. */
const SHOWN = 3;
/** And of what's coming up. */
const COMING = 3;

interface Item {
  key: string;
  /** Left out when there's no page for it. */
  to?: string;
  title: string;
  about: string;
  /** Someone's own words, on a line of their own. */
  words?: string;
  end: ReactNode;
}

interface ListProps {
  title: string;
  /** Null while it loads. */
  items: readonly Item[] | null;
  error: string | null;
  /** The page that has them all, when there is one. The rest open up here. */
  all?: { to: string; says: string };
  /** What it says when there's nothing in it. */
  none: string;
  /** What's next, once these are dealt with. */
  later?: string | null;
  /** The first of those, shown while there's nothing above them. */
  soon?: readonly Item[];
}

function Rows({ label, items }: { label: string; items: readonly Item[] }) {
  return (
    <ul className="rows" aria-label={label}>
      {items.map(({ key, to, title, about, words, end }) => (
        <li key={key}>
          <span>
            {to ? <a href={to}>{title}</a> : <b>{title}</b>}
            <small>{about}</small>
            {words && <small className="gov-words">{words}</small>}
          </span>
          <span className="row-end">{end}</span>
        </li>
      ))}
    </ul>
  );
}

function List({ title, items, error, all, none, later, soon = [] }: ListProps) {
  const [every, setEvery] = useState(false);
  const more = !all && !every && items && items.length > SHOWN;
  return (
    <Panel
      title={title}
      className="gov-list"
      note={items && items.length > 0 ? items.length : undefined}
      actions={
        all && (
          <a className="small" href={all.to}>
            {all.says}
          </a>
        )
      }
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!items && !error && <Loading>Loading…</Loading>}
      {items &&
        (items.length ? (
          <Rows label={title} items={every ? items : items.slice(0, SHOWN)} />
        ) : (
          <p className="muted">{none}</p>
        ))}
      {more && (
        <LinkButton
          onClick={() => {
            setEvery(true);
          }}
        >
          Show all {items.length}
        </LinkButton>
      )}
      {items?.length === 0 && soon.length > 0 && (
        <>
          <h3 className="gov-soon">Coming up</h3>
          <Rows label="Coming up" items={soon.slice(0, COMING)} />
        </>
      )}
      {later && !(items?.length === 0 && soon.length > 0 && soon.length <= COMING) && (
        <p className="muted small">{later}</p>
      )}
    </Panel>
  );
}

const conditionItem = (each: ConditionRow): Item => ({
  key: `${each.decisionId} ${String(each.n)}`,
  to: href("decisions", each.decisionId),
  title: each.text,
  about: `${each.decisionId} · ${each.design.name} · ${each.accountable?.name ?? "No owner named"}`,
  end: <Badge tone={dueIn(each).tone}>{dueIn(each).says}</Badge>,
});

const exceptionItem = (each: Exception): Item => ({
  key: each.id,
  to: href("decisions", each.id),
  title: each.title,
  about: `${each.id} · ${each.rule} · ${each.designName} · ${each.riskOwner?.name ?? "No risk owner"}`,
  end: <DaysLeft exception={each} />,
});

const ruleItem = ({ id, name, owner, coverage }: RuleRow): Item => ({
  key: id,
  to: href("standards", id),
  title: name,
  about: `${id} · ${owner} · ${String(coverage.findingsThisMonth)} this month`,
  end: `${count(coverage.findings, "finding")} in ${count(coverage.designs, "design")}`,
});
const silentItem = ({ id, name, owner, coverage }: RuleRow): Item => ({
  key: id,
  to: href("standards", id),
  title: name,
  about: `${id} · ${owner}`,
  end: `Looked for in ${count(coverage.unclear, "review")}`,
});

const decisionItem = ({ record }: DecisionRow): Item => ({
  key: record.id,
  to: href("decisions", record.id),
  title: record.designName,
  about: [record.id, record.signature?.by.name, record.signature && day(record.signature.at)]
    .filter(Boolean)
    .join(" · "),
  ...(record.signature && { words: record.signature.reasons }),
  end: <ResultBadge result={record.result} old={record.status === "superseded"} />,
});

/** Nobody has moved it for days, its review stopped, or its decision is late. */
const isStuck = ({ stuck, answerIn }: DesignProgress) =>
  stuck !== null || (answerIn !== null && answerIn < 0);
const wentBack = ({ status, stuck }: DesignProgress) =>
  status.key === "changes" || stuck?.kind === "intake";

/** It has no link, because an architect can't open a design before it's decided. */
const designItem = (design: DesignProgress): Item => {
  const { id, name, team, days, who, status, stuck, answerIn, sentBack } = design;
  return {
    key: id,
    title: name,
    about: `${id} · ${team} · ${days ? `${count(days, "day")} here` : "since today"}`,
    words: sentBack
      ? `${sentBack.by}: ${sentBack.reasons}`
      : stuck && stuck.kind !== "slow"
        ? stuck.reason
        : who,
    end:
      stuck?.kind === "stopped" ? (
        <Badge tone="bad">Review stopped</Badge>
      ) : wentBack(design) ? (
        <Badge tone="warn">Sent back</Badge>
      ) : answerIn !== null && answerIn < 0 ? (
        <Badge tone="bad">Decision late</Badge>
      ) : stuck ? (
        <Badge tone="warn">Slow</Badge>
      ) : (
        status.says
      ),
  };
};

/** A version of the rules that isn't in use yet: published by an architect, once it has no problems. */
const versionItem = (waiting: NonNullable<Standards["waiting"]>): Item => {
  const { number, problems, added, changed, removed, loadedBy, loadedAt } = waiting;
  const what = [
    added && `${String(added)} new`,
    changed && `${String(changed)} changed`,
    removed && `${String(removed)} removed`,
  ].filter(Boolean);
  return {
    key: "rules",
    to: href("standards"),
    title: `Version ${String(number)} of the rules`,
    about: [
      ...(what.length ? [what.join(", ")] : []),
      `Loaded by ${loadedBy}, ${day(loadedAt)}`,
    ].join(" · "),
    end: problems ? (
      <Badge tone="bad">{count(problems, "problem")} to fix</Badge>
    ) : (
      <Badge tone="warn">Ready to publish</Badge>
    ),
  };
};

/** The answer first: whether anything is late, in one line. */
function verdict(
  late: number,
  expired: number,
  ending: number,
  stuck: number,
): { tone: Tone; says: string } {
  const past = [
    late && `${count(late, "condition")} ${late === 1 ? "is" : "are"} overdue`,
    expired && `${count(expired, "exception")} ${expired === 1 ? "has" : "have"} expired`,
    stuck && `${count(stuck, "design")} ${stuck === 1 ? "is" : "are"} stuck`,
  ].filter(Boolean);
  const soon = ending
    ? `${count(ending, "exception")} ${ending === 1 ? "expires" : "expire"} within a month`
    : "";
  if (past.length) return { tone: "bad", says: [...past, soon].filter(Boolean).join(", ") };
  if (soon) return { tone: "warn", says: `Nothing is overdue, and ${soon}` };
  return { tone: "good", says: "Nothing is overdue, and no exception expires within a month" };
}
const TONE_WORDS: Partial<Record<Tone, string>> = {
  bad: "Needs attention",
  warn: "Coming up",
  good: "In control",
};

/** For risk and audit, who can't open a rule or follow a design. */
const noRules = () => Promise.resolve(null);
const noDesigns = () => Promise.resolve([]);

/** Governance opens here: what needs an architect, what was decided, and how the rules are doing. */
export function GovernancePage({ api, me }: PageProps) {
  const readsRules = me.can.includes("rules.read");
  const conditions = useLoaded(api.decisions.conditions);
  const exceptions = useLoaded(api.decisions.exceptions);
  const signed = useLoaded(api.decisions.signed);
  const follows = me.can.includes("designs.progress");
  const designs = useLoaded(follows ? api.decisions.progress : noDesigns);
  const rules = useLoaded(readsRules ? api.rules.standards : noRules);

  const owed = conditions.data?.filter((each) => !each.done) ?? [];
  const late = owed.filter((each) => each.state === "late");
  const soon = owed.filter((each) => each.state === "soon");
  const later = owed.filter((each) => each.state === "later");
  const live = exceptions.data?.filter((each) => each.state !== "closed") ?? [];
  // The longest expired leads, then the next to expire.
  const ending = live
    .filter((each) => each.state !== "current")
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn));
  const expired = ending.filter((each) => daysLeft(each).tone === "bad");
  const current = live.filter((each) => each.state === "current");
  const next = later[0];
  const nothing = signed.data?.length === 0;
  const waiting = me.can.includes("rules.publish") ? rules.data?.waiting : null;
  const stuck = designs.data?.filter(isStuck) ?? [];
  const { tone, says } = verdict(
    late.length,
    expired.length,
    ending.length - expired.length,
    stuck.length,
  );
  // The longest wait leads in each part, as the server sent them.
  const back = designs.data?.filter((each) => !isStuck(each) && wentBack(each)) ?? [];
  const moving = designs.data?.filter((each) => !isStuck(each) && !wentBack(each)) ?? [];
  const loaded =
    conditions.data && exceptions.data && designs.data && (rules.data !== null || !readsRules);
  const still = [
    next && `${count(later.length, "more condition")} to meet, the next by ${day(next.dueOn)}.`,
    live.length > ending.length &&
      `${count(live.length - ending.length, "more exception")} to expire later.`,
  ].filter(Boolean);
  const alone = unowned(conditions.data ?? [], exceptions.data ?? []);
  const figures =
    signed.data && conditions.data && exceptions.data
      ? figuresOf(signed.data, conditions.data, exceptions.data)
      : [];
  const newest = [...(signed.data ?? [])].sort((a, b) =>
    (b.record.signature?.at ?? "").localeCompare(a.record.signature?.at ?? ""),
  );

  return (
    <div className="gov">
      <PageHeader
        {...greeting(me.name)}
        actions={
          loaded &&
          !nothing &&
          figures.length > 0 && (
            <CopySummary
              text={() => summaryOf({ company: me.workspace, says, figures, rules: rules.data })}
            />
          )
        }
      />
      {nothing ? (
        <div className="gov-verdict">
          <Badge>Nothing signed yet</Badge>
          <p>Decisions, conditions and exceptions show here once a reviewer signs one.</p>
          {me.can.includes("people.manage") && (
            <ButtonLink variant="secondary" href={href("settings", "people")}>
              Check who can sign
            </ButtonLink>
          )}
        </div>
      ) : (
        conditions.data &&
        exceptions.data &&
        designs.data && (
          <div className="gov-verdict" role="status">
            <Badge tone={tone}>{TONE_WORDS[tone]}</Badge>
            <p>{says}.</p>
          </div>
        )
      )}
      {!nothing && <Figures all={figures} />}
      <div className="gov-grid">
        <List
          title={me.can.includes("rules.publish") ? "Needs you" : "To follow up"}
          soon={[...later.map(conditionItem), ...current.map(exceptionItem)]}
          items={
            loaded
              ? [
                  ...(waiting ? [versionItem(waiting)] : []),
                  ...late.map(conditionItem),
                  ...expired.map(exceptionItem),
                  ...soon.map(conditionItem),
                  ...ending.filter((each) => !expired.includes(each)).map(exceptionItem),
                  // Not due yet, but nobody answers for it.
                  ...alone.conditions.filter((each) => each.state === "later").map(conditionItem),
                  ...alone.exceptions.filter((each) => each.state === "current").map(exceptionItem),
                ]
              : null
          }
          error={conditions.error ?? exceptions.error}
          none="Nothing right now."
          later={still.length ? still.join(" ") : null}
        />
        {follows && (
          <List
            title="Designs in progress"
            items={designs.data && [...stuck, ...back, ...moving].map(designItem)}
            error={designs.error}
            none="Every design has its decision."
          />
        )}
        <List
          title="Recent decisions"
          items={signed.data && newest.slice(0, SHOWN).map(decisionItem)}
          error={signed.error}
          all={{ to: href("decisions"), says: "See the decision log" }}
          none="None yet."
        />
        {!nothing && (
          <Teams signed={signed.data} conditions={conditions.data} error={signed.error} />
        )}
        {readsRules && <Rules data={rules.data} error={rules.error} />}
      </div>
      {me.features.includes("auditor-pack") && (
        <AuditorPack signed={signed.data} error={signed.error} />
      )}
    </div>
  );
}

function Figures({ all }: { all: readonly Figure[] }) {
  if (!all.length) return null;
  return (
    <ul className="gov-figures" aria-label="This quarter">
      {all.map(({ label, n, says, look }) => (
        <li key={label} className={look ? "look" : undefined}>
          <span>{label}</span>
          <b>{n}</b>
          <small>{says}</small>
        </li>
      ))}
    </ul>
  );
}

/** The page in a few lines, for someone who doesn't sign in here. */
function CopySummary({ text }: { text: () => string }) {
  const [now, setNow] = useState<"copied" | "failed" | null>(null);
  return (
    <>
      <span role="status" className="gov-said muted small">
        {now === "failed" && "Your browser didn't allow that."}
      </span>
      <Button
        variant="secondary"
        onClick={() => {
          navigator.clipboard.writeText(text()).then(
            () => {
              setNow("copied");
            },
            () => {
              setNow("failed");
            },
          );
        }}
      >
        <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
        {now === "copied" ? "Copied" : "Copy a summary"}
      </Button>
    </>
  );
}

/** How each project team's designs are going, the busiest first. */
function Teams({
  signed,
  conditions,
  error,
}: {
  signed: readonly DecisionRow[] | null;
  conditions: readonly ConditionRow[] | null;
  error: string | null;
}) {
  return (
    <List
      title="How teams are going"
      items={
        signed &&
        conditions &&
        teamsOf(signed, conditions).map(({ team, signed: n, first, owed, late }) => ({
          key: team,
          title: team,
          about: `${String(n)} signed · ${String(first)} approved first time`,
          end: late ? (
            <Badge tone="bad">{late} overdue</Badge>
          ) : owed ? (
            count(owed, "open condition")
          ) : (
            "Nothing owed"
          ),
        }))
      }
      error={error}
      none="None yet."
    />
  );
}

/** The rules designs miss most, and the ones they never mention. */
function Rules({ data, error }: { data: Standards | null; error: string | null }) {
  const missed = data?.rules
    .filter((rule) => rule.coverage.findings > 0)
    .sort(({ coverage: a }, { coverage: b }) => b.findings - a.findings || b.designs - a.designs);
  // Reviewers looked for these every time, and no design has settled one either way.
  const silent = data?.rules
    .filter(({ coverage: c }) => c.unclear > 0 && !c.compliant && !c.nonCompliant)
    .sort(({ coverage: a }, { coverage: b }) => b.unclear - a.unclear);
  // The built-in checks never say that a rule is met, so with only those there's nothing to go by.
  const known = data?.rules.some(({ coverage: c }) => c.compliant > 0);
  const all = { to: href("standards"), says: "See all rules" };
  const unpublished = data && !data.inUse ? "No rules are published yet." : null;
  return (
    <>
      <List
        title="Rules designs miss most"
        items={missed?.map(ruleItem) ?? null}
        error={error}
        all={all}
        none={unpublished ?? "No design has an open finding against a rule."}
      />
      <List
        title="Rules designs never mention"
        items={known === false ? [] : (silent?.map(silentItem) ?? null)}
        error={error}
        all={all}
        none={
          unpublished ??
          (known
            ? "Designs have covered every rule reviewers looked for."
            : "Not known yet. It needs a review by an AI model, because the built-in checks can't tell.")
        }
      />
    </>
  );
}
