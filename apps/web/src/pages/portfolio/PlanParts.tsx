import { Badge, EmptyState, LevelBadge, StatusBadge, Table } from "@arch-desk/ui";
import { CircleHelp, GitMerge, Scale } from "lucide-react";
import { AgentIcon } from "../../components/AgentIcon";
import type {
  PlanDraft,
  PlanFinding,
  PlanOpenPoint,
  PlanStep,
  Portfolio,
  PortfolioPlan,
  PortfolioSystem,
} from "../../api";
import { href } from "../../route";
import { whenSaid } from "../../when";
import { agentLabel } from "../design/words";
import { Roadmap } from "./Roadmap";
import { dollars, flagsOf, KIND, RESULT, STATUS, tidy } from "./words";

/** "No owner: Rates (RTE)." is a row: what's missing, then where. The codes are on the Systems tab. */
function pointParts({ kind, text }: PlanOpenPoint): [string, string] {
  if (kind === "disagreement") return ["Planners disagree", text];
  if (kind === "clash") return ["Changes clash", text];
  const [, lead, rest] = /^([^:.]{1,60}): (.+)$/s.exec(text) ?? [];
  return lead && rest
    ? [lead, rest.replace(/ \([A-Z][A-Z0-9-]*\)/g, "").replace(/\.$/, "")]
    : ["Not known", text.replace(/ \([A-Z][A-Z0-9-]*\)/g, "")];
}

/** How many systems a gap names. The Systems tab flags every one. */
const NAMED = 3;
function named(where: string) {
  const systems = where.split(", ");
  const more = systems.length - NAMED;
  return more > 1 ? `${systems.slice(0, NAMED).join(", ")} and ${String(more)} more` : where;
}

const Points = ({ points }: { points: readonly PlanOpenPoint[] }) => (
  <dl className="plan-open">
    {points.map((point) => {
      const Icon = POINT[point.kind];
      const [what, where] = pointParts(point);
      return (
        <div key={point.text} className={`plan-point-${point.kind}`}>
          <dt>
            <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
            {what}
          </dt>
          <dd>{tidy(point.kind === "gap" && what !== "Not known" ? named(where) : where)}</dd>
        </div>
      );
    })}
  </dl>
);

/** How many disagreements show before they fold away, so the changes aren't a long scroll down. */
const DISAGREE = 2;

function OpenPoints({ points }: { points: readonly PlanOpenPoint[] }) {
  const split = points.filter(({ kind }) => kind === "disagreement");
  const folds = split.length > DISAGREE;
  const shown = folds ? points.filter(({ kind }) => kind !== "disagreement") : points;
  return (
    <section aria-labelledby="plan-open">
      <h2 id="plan-open">Settle first</h2>
      {shown.length > 0 && <Points points={shown} />}
      {folds && (
        <details className="plan-split">
          <summary>{split.length} points the planners disagree on</summary>
          <Points points={split} />
        </details>
      )}
    </section>
  );
}
const POINT = { gap: CircleHelp, disagreement: Scale, clash: GitMerge };

/** The plan at a glance: what's missing, then what changes and in what order. */
export function ThePlan({ draft, onStep }: { draft: PlanDraft; onStep: (step: PlanStep) => void }) {
  return (
    <>
      {draft.openPoints.length > 0 && <OpenPoints points={draft.openPoints} />}
      <section aria-labelledby="plan-roadmap">
        <h2 id="plan-roadmap">Then change, in this order</h2>
        {draft.roadmap.length ? (
          <Roadmap steps={draft.roadmap} onOpen={onStep} />
        ) : (
          <p className="muted">Every system stays as it is.</p>
        )}
      </section>
    </>
  );
}

/** Every system, with who owns it, what it costs and what's flagged. */
export function Systems({
  systems,
  problems,
  draft,
  onOpen,
}: {
  systems: readonly PortfolioSystem[];
  problems: readonly string[];
  draft: PlanDraft | null;
  onOpen: (system: PortfolioSystem) => void;
}) {
  if (!systems.length) {
    return (
      <EmptyState title="There are no systems yet.">
        Add a file for each one to the systems folder in your rules repo, then sync it. Every design
        you sign joins the list by itself.
      </EmptyState>
    );
  }
  const results = new Map(draft?.results.map((each) => [each.system, each.result]));
  return (
    <>
      {problems.length > 0 && (
        <ul className="plan-unread" aria-label="Files that couldn't be read">
          {problems.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
      )}
      <Table label="Systems" stacks className="plan-systems">
        <thead>
          <tr>
            <th scope="col">System</th>
            <th scope="col">Owner</th>
            <th scope="col">Lifecycle</th>
            <th scope="col" className="plan-money">
              Cost a year
            </th>
            <th scope="col">Flagged</th>
            {draft && <th scope="col">Plan</th>}
          </tr>
        </thead>
        <tbody>
          {systems.map((system) => {
            const result = results.get(system.code);
            const flags = flagsOf(system, draft?.findings ?? []);
            return (
              <tr key={system.code} className={system.lifecycle === "retired" ? "gone" : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    onClick={() => {
                      onOpen(system);
                    }}
                  >
                    {system.name}
                  </button>
                  <small className="mono">{system.code}</small>
                </th>
                <td data-label="Owner">{system.owner ?? <Blank />}</td>
                <td className="plan-life" data-label="Lifecycle">
                  {system.lifecycle ?? <Blank />}
                </td>
                <td className="plan-money" data-label="Cost a year">
                  {system.yearlyCost === null ? <Blank /> : dollars(system.yearlyCost)}
                </td>
                <td data-label={flags.length ? "Flagged" : undefined}>
                  <span className="plan-flags">
                    {flags.map(({ says, tone }) => (
                      <Badge key={says} tone={tone}>
                        {says}
                      </Badge>
                    ))}
                  </span>
                </td>
                {draft && (
                  <td data-label={result ? "Plan" : undefined}>
                    {result && (
                      <span className={`plan-result plan-${result}`}>{RESULT[result]}</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}
const Blank = () => (
  <span className="plan-blank">
    <span aria-hidden="true">–</span>
    <span className="visually-hidden">Not given</span>
  </span>
);

/** What the planners found, the most serious first. The look is the design page's. */
export function PlanFindings({
  findings,
  names,
  rules,
}: {
  findings: readonly PlanFinding[];
  names: ReadonlyMap<string, string>;
  /** They can open the standards. */
  rules: boolean;
}) {
  if (!findings.length) {
    return <EmptyState title="Nothing was found.">The planners read every system.</EmptyState>;
  }
  return (
    <>
      <h2 className="visually-hidden">What the planners found</h2>
      {findings.map((each) => (
        <article key={each.id} className={`fcard fcard-${each.level}`}>
          <div className="fcard-head">
            <LevelBadge level={each.level} />
            <h3>{each.title}</h3>
            <span className="fcard-id mono">{each.id}</span>
          </div>
          <div className="fcard-evidence">
            <small>From the list</small>
            {each.evidence.map(({ system, quote }) => (
              <span key={`${system} ${quote}`}>
                <q>{quote}</q>
                {each.systems.length > 1 && <small> {names.get(system) ?? system}</small>}
              </span>
            ))}
          </div>
          <p className="fcard-fix">
            <b>What to do</b> {each.fix}
          </p>
          <div className="fcard-foot">
            <span className="fcard-rule">
              {each.rule && rules ? (
                <a href={href("standards", each.rule)} className="mono">
                  {each.rule}
                </a>
              ) : (
                (each.rule ?? KIND[each.kind])
              )}
            </span>
            <span className="found-by">
              <span>
                <AgentIcon agent={each.raisedBy.split("@")[0] ?? ""} />
                {agentLabel(each.raisedBy)}
              </span>
            </span>
          </div>
        </article>
      ))}
    </>
  );
}

/** The planners in the order they work, with how far each one is. */
export function Planners({ plan }: { plan: PortfolioPlan }) {
  return (
    <>
      <h2 className="visually-hidden">Who did what</h2>
      <ol className="plan-crew" aria-label="The planners' work">
        {plan.planners.map(({ step, name, title, does, ref, status, problem }) => (
          <li key={step} className={`plan-hand ${status}`}>
            <AgentIcon agent={name} />
            <div>
              <h3 title={ref ?? undefined}>{title}</h3>
              <p>{(status === "failed" && problem) || does}</p>
            </div>
            {status === "running" ? (
              <Badge tone="info">
                <span className="dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                Working
              </Badge>
            ) : (
              <StatusBadge status={status} />
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

/** Every plan there's been, newest first. */
export function Plans({ plans, open }: { plans: Portfolio["plans"]; open: string }) {
  return (
    <ul className="plan-history" aria-label="Plans">
      {plans.map(({ id, status, askedAt, decidedBy, decidedAt }) => (
        <li key={id}>
          <span>
            {id === open ? <b>{id}, open now</b> : <a href={href("portfolio", id)}>{id}</a>}
            <small>
              {decidedBy && decidedAt
                ? `${status === "sent-back" ? "Sent back" : "Signed"} by ${decidedBy}, ${whenSaid(decidedAt)}`
                : `Asked for ${whenSaid(askedAt)}`}
            </small>
          </span>
          <Badge tone={STATUS[status].tone}>{STATUS[status].says}</Badge>
        </li>
      ))}
    </ul>
  );
}
