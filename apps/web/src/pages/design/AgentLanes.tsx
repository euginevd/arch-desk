import { Badge, EmptyState, StatusBadge } from "@arch-desk/ui";
import { AgentIcon } from "../../components/AgentIcon";
import type { DesignFinding, ReviewAgent, ReviewedDesign } from "../../api";

const LEVEL = { high: "High", medium: "Medium", low: "Low" };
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
  const { status, label, says, checked, ref } = agent;
  return (
    <li className={`agent agent-${status}`}>
      <AgentIcon agent={agent.name} />
      <div>
        <h3 title={ref ?? undefined}>{label}</h3>
        <p>{says}</p>
        {findings.map((finding) => (
          <FindingButton key={finding.id} finding={finding} onOpen={onOpen} />
        ))}
        {status === "done" && checked && (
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
    <ul className="agents" aria-label="The agents' work">
      {review.agents.map((agent) => (
        <AgentRow
          key={agent.name}
          agent={agent}
          // The chief architect joins the others' findings, and raises none itself.
          findings={review.findings.filter((each) => agent.findings.includes(each.id))}
          onOpen={onOpen}
        />
      ))}
    </ul>
  );
}
