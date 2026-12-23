import { Avatar, Badge, Panel, StatusBadge } from "@arch-desk/ui";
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

function AgentCard({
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
    <Panel as="article" className={`agent agent-${status}`} label={label}>
      <h3 title={ref ?? undefined}>
        {/* Two of them would be SA, so the security architect is SE. */}
        <Avatar name={agent.name === "security-architect" ? "S E" : label} shape="square" />
        {label}
      </h3>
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
      <span className="agent-state">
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
      </span>
    </Panel>
  );
}

interface AgentLanesProps {
  page: ReviewedDesign;
  /** Whether go-live testing is switched on here. */
  testing: boolean;
  onOpen: (finding: DesignFinding) => void;
}

/** The agents, each with what it's doing now and what it found. */
export function AgentLanes({ page, testing, onOpen }: AgentLanesProps) {
  const { review, missing } = page;
  return (
    <>
      <section className="lane" aria-labelledby="lane-architecture">
        <div className="lane-head">
          <h2 id="lane-architecture">Architecture Team</h2>
          <span className="muted small">reviews the design</span>
        </div>
        {review ? (
          <div className="agents">
            {review.agents.map((agent) => (
              <AgentCard
                key={agent.name}
                agent={agent}
                // The chief architect joins the others' findings, and raises none itself.
                findings={review.findings.filter((each) => agent.findings.includes(each.id))}
                onOpen={onOpen}
              />
            ))}
          </div>
        ) : (
          <p className="lane-empty">
            {missing.length
              ? "Starts once everything intake asked for is in."
              : "Starts with the review."}
          </p>
        )}
      </section>
      {testing && (
        <section className="lane" aria-labelledby="lane-assurance">
          <div className="lane-head">
            <h2 id="lane-assurance">Assurance Team</h2>
            <span className="muted small">tests what was built</span>
          </div>
          <p className="lane-empty">
            {page.aiSystem
              ? "Starts once the design is signed and built."
              : "Not needed. This design has no AI in it."}
          </p>
        </section>
      )}
    </>
  );
}
