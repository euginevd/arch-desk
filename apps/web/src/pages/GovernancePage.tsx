import {
  Badge,
  ButtonLink,
  ErrorNotice,
  LinkButton,
  Loading,
  PageHeader,
  Panel,
  type Tone,
} from "@arch-desk/ui";
import { type ReactNode, useState } from "react";
import type { ConditionRow, Exception, RuleRow } from "../api";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { day } from "../when";
import { dueIn } from "./decisions/Evidence";
import { count, DaysLeft, daysLeft } from "./decisions/words";
import { AuditorPack } from "./governance/AuditorPack";
import "./governance/governance.css";

/** How many each list shows before it's opened up. */
const SHOWN = 5;

interface Item {
  key: string;
  to: string;
  title: string;
  about: string;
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
}

function List({ title, items, error, all, none, later }: ListProps) {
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
          <ul className="rows" aria-label={title}>
            {items
              .slice(0, every ? undefined : SHOWN)
              .map(({ key, to, title: what, about, end }) => (
                <li key={key}>
                  <span>
                    <a href={to}>{what}</a>
                    <small>{about}</small>
                  </span>
                  <span className="row-end">{end}</span>
                </li>
              ))}
          </ul>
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
      {later && <p className="muted small">{later}</p>}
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

/** The answer first: whether anything is late, in one line. */
function verdict(late: number, expired: number, ending: number): { tone: Tone; says: string } {
  const past = [
    late && `${count(late, "condition")} ${late === 1 ? "is" : "are"} overdue`,
    expired && `${count(expired, "exception")} ${expired === 1 ? "has" : "have"} expired`,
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

/** Governance opens here: what's overdue, what's about to be, and the evidence for an auditor. */
export function GovernancePage({ api, me }: PageProps) {
  const readsRules = me.can.includes("rules.read");
  const conditions = useLoaded(api.decisions.conditions);
  const exceptions = useLoaded(api.decisions.exceptions);
  const signed = useLoaded(api.decisions.signed);

  const owed = conditions.data?.filter((each) => !each.done) ?? [];
  const late = owed.filter((each) => each.state === "late");
  const live = exceptions.data?.filter((each) => each.state !== "closed") ?? [];
  // The longest expired leads, then the next to expire.
  const ending = live
    .filter((each) => each.state !== "current")
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn));
  const expired = ending.filter((each) => daysLeft(each).tone === "bad").length;
  const next = owed.find((each) => each.state !== "late");
  const nothing = signed.data?.length === 0;
  const { tone, says } = verdict(late.length, expired, ending.length - expired);

  return (
    <>
      <PageHeader
        title="Governance"
        line="What needs action, which rules designs miss, and the evidence for an auditor."
      />
      {nothing ? (
        <div className="gov-verdict">
          <Badge>Nothing signed yet</Badge>
          <p>Conditions and exceptions show here once a reviewer signs a decision.</p>
          {me.can.includes("people.manage") && (
            <ButtonLink variant="secondary" href={href("settings", "people")}>
              Check who can sign
            </ButtonLink>
          )}
        </div>
      ) : (
        conditions.data &&
        exceptions.data && (
          <div className="gov-verdict" role="status">
            <Badge tone={tone}>{TONE_WORDS[tone]}</Badge>
            <p>{says}.</p>
          </div>
        )
      )}
      <div className="gov-grid">
        <List
          title="Overdue conditions"
          items={conditions.data && late.map(conditionItem)}
          error={conditions.error}
          none="None are overdue."
          later={
            next
              ? `${String(owed.length - late.length)} more to meet, the next by ${day(next.dueOn)}.`
              : null
          }
        />
        <List
          title="Expiring exceptions"
          items={exceptions.data && ending.map(exceptionItem)}
          error={exceptions.error}
          none="None expire within a month."
          later={
            live.length > ending.length
              ? `${String(live.length - ending.length)} more expire later.`
              : null
          }
        />
        {readsRules && <Broken api={api} />}
        <AuditorPack signed={signed.data} error={signed.error} />
      </div>
    </>
  );
}

/** The standards that the most findings are against. */
function Broken({ api }: Pick<PageProps, "api">) {
  const { data, error } = useLoaded(api.rules.standards);
  const broken = data?.rules
    .filter((rule) => rule.coverage.findings > 0)
    .sort(({ coverage: a }, { coverage: b }) => b.findings - a.findings || b.designs - a.designs);
  return (
    <List
      title="Most-broken rules"
      items={broken?.map(ruleItem) ?? null}
      error={error}
      all={{ to: href("standards"), says: "See all rules" }}
      none={
        data && !data.inUse
          ? "No rules are published yet."
          : "No design has an open finding against a rule."
      }
    />
  );
}
