import { Badge, EmptyState, StatusBadge } from "@arch-desk/ui";
import { AgentIcon } from "../../components/AgentIcon";
import { count } from "../../design-words";
import type { DesignFinding, ReviewAgent, ReviewedDesign, RuleNamed } from "../../api";

const LEVEL = { high: "High", medium: "Medium", low: "Low" };
/** What each one looks at, for someone who hasn't met them. */
const LOOKS_AT: Partial<Record<string, string>> = {
  "chief-architect": "Joins what the others found, and drafts the decision",
  "enterprise-architect": "Fit with the principles, and with what already exists",
  "domain-architect": "Data, applications and technology",
  "solution-architect": "Requirements, trade-offs and cost",
  "security-architect": "Access, threats and controls",
};
const TYPES = [
  ["principle", "Principles"],
  ["standard", "Standards"],
  ["pattern", "Patterns"],
] as const;

const SETTLED = { fixed: "Fixed", accepted: "Accepted" };

/** A finding as one line to open. Once it's settled, its status says more than its level. */
export function FindingButton({
  finding,
  onOpen,
}: {
  finding: DesignFinding;
  onOpen: (finding: DesignFinding) => void;
}) {
  const { level, status } = finding;
  return (
    <button
      type="button"
      className={status === "open" ? "find" : "find shut"}
      onClick={() => {
        onOpen(finding);
      }}
    >
      <b className={`find-${status === "open" ? level : status}`}>
        {status === "open" ? LEVEL[level] : SETTLED[status]}
      </b>{" "}
      {finding.title}
    </button>
  );
}

function AgentRow({
  agent,
  findings,
  onOpen,
}: {
  agent: ReviewAgent;
  findings: readonly DesignFinding[];
  onOpen: (finding: DesignFinding) => void;
}) {
  const { status, label, says, checked, rules, ref } = agent;
  const { met = [], silent = [] } = rules ?? {};
  const named = met.length + silent.length > 0;
  const facts = [
    met.length ? `${count(met.length, "rule")} met` : "",
    silent.length ? `${count(silent.length, "rule")} not mentioned` : "",
  ].filter(Boolean);
  return (
    <li className={`agent agent-${status}`}>
      <AgentIcon agent={agent.name} />
      <div>
        <h3 title={ref ?? undefined}>{label}</h3>
        {LOOKS_AT[agent.name] && <p>{LOOKS_AT[agent.name]}</p>}
        <p className="agent-says">
          {says}
          {status === "done" && facts.length > 0 && ` · ${facts.join(" · ")}`}
        </p>
        {findings.map((finding) => (
          <FindingButton key={finding.id} finding={finding} onOpen={onOpen} />
        ))}
        {status === "done" && checked && !named && (
          <details>
            <summary>What it checked</summary>
            <p>{checked}</p>
          </details>
        )}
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
  );
}

/** The rules by name, under what kind they are. */
function RuleNames({ title, rules }: { title: string; rules: readonly RuleNamed[] }) {
  return (
    <details>
      <summary>{title}</summary>
      {TYPES.map(([type, heading]) => {
        const own = rules.filter((each) => each.type === type);
        return (
          own.length > 0 && (
            <div key={type}>
              <h4>{heading}</h4>
              <ul>
                {own.map(({ id, name }) => (
                  <li key={id}>
                    {name} <small>{id}</small>
                  </li>
                ))}
              </ul>
            </div>
          )
        );
      })}
    </details>
  );
}

/** What all of them found together, once they're done: each rule counts once. */
function Together({ page }: { page: ReviewedDesign }) {
  const { agents = [], findings = [] } = page.review ?? {};
  const reviewers = agents.filter((each) => each.rules);
  if (!reviewers.length || agents.some((each) => each.status !== "done")) return null;
  const broken = new Set(findings.map((each) => each.rule));
  const once = (pick: (agent: ReviewAgent) => readonly RuleNamed[], not: ReadonlySet<string>) => [
    ...new Map(
      reviewers
        .flatMap(pick)
        .filter(({ id }) => !not.has(id))
        .map((each) => [each.id, each]),
    ).values(),
  ];
  const met = once((each) => each.rules?.met ?? [], broken);
  const silent = once(
    (each) => each.rules?.silent ?? [],
    new Set([...broken, ...met.map(({ id }) => id)]),
  );
  const all = broken.size + met.length + silent.length;
  if (!all) return null;
  return (
    <section className="agents-together" aria-label="What they checked">
      <h3>They checked the design against {count(all, "rule")}</h3>
      <dl>
        <div>
          <dt>Broken</dt>
          <dd>{broken.size}</dd>
        </div>
        <div>
          <dt>Met</dt>
          <dd>{met.length}</dd>
        </div>
        <div>
          <dt>Not mentioned</dt>
          <dd>{silent.length}</dd>
        </div>
      </dl>
      {silent.length > 0 && (
        <>
          <p>
            The ones not mentioned aren't problems by themselves, and many won't apply. If one does,
            the next version can say how it's met, so the reviewer doesn't have to ask.
          </p>
          <RuleNames title={`See the ${String(silent.length)} not mentioned`} rules={silent} />
        </>
      )}
      {met.length > 0 && <RuleNames title={`See the ${String(met.length)} met`} rules={met} />}
    </section>
  );
}

interface AgentLanesProps {
  page: ReviewedDesign;
  onOpen: (finding: DesignFinding) => void;
}

/** The agents, each with what it's doing now, what it found and what it checked. */
export function AgentLanes({ page, onOpen }: AgentLanesProps) {
  const { review, missing } = page;
  if (!review) {
    return (
      <EmptyState title="The agents haven't started.">
        {missing.length
          ? "They start once everything intake asked for is in."
          : "They start with the review."}
      </EmptyState>
    );
  }
  return (
    <>
      <Together page={page} />
      <ul className="agents" aria-label="The agents' work">
        {review.agents.map((agent) => (
          <AgentRow
            key={agent.name}
            agent={agent}
            // The chief reviewer joins the others' findings, and raises none itself.
            findings={review.findings.filter((each) => agent.findings.includes(each.id))}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </>
  );
}
