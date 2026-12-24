import { Avatar, Badge, EmptyState, LevelBadge, LinkButton, StatusBadge } from "@arch-desk/ui";
import type { DesignFinding, Evidence, ReviewedDesign } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { href } from "../../route";
import { Together } from "./AgentLanes";
import { agentLabel, byUrgency } from "./words";

/** Quoted from the design, or worked out by whoever raised it. The label is always there. */
export function EvidenceWords({ evidence, by }: { evidence: Evidence; by?: string | undefined }) {
  return evidence.kind === "quoted" ? (
    <>
      <small>Quoted from the design</small>
      <q>{evidence.quote}</q>
    </>
  ) : (
    <>
      <small>Worked out by {by ?? "the agent"}</small>
      <span>{evidence.reasoning}</span>
    </>
  );
}

/** The standard it comes from, which opens it. */
export function RuleLink({ finding, link }: { finding: DesignFinding; link: boolean }) {
  const { rule, ruleIs } = finding;
  const words = (
    <>
      <span className="mono">{rule}</span>
      {ruleIs && ` ${ruleIs.name}`}
    </>
  );
  return link && ruleIs ? <a href={href("standards", rule)}>{words}</a> : <span>{words}</span>;
}

/** The agents that raised it, each with its icon and its full name, or the person who added it. */
export function FoundBy({ finding }: { finding: Pick<DesignFinding, "raisedBy" | "addedBy"> }) {
  const { raisedBy, addedBy } = finding;
  return (
    <span className="found-by">
      {addedBy && (
        <span>
          <Avatar name={addedBy.name} />
          Added by {addedBy.name}
        </span>
      )}
      {raisedBy.map((ref) => (
        <span key={ref}>
          <AgentIcon agent={ref.split("@")[0] ?? ref} />
          {agentLabel(ref)}
        </span>
      ))}
    </span>
  );
}

function Card({
  finding,
  rules,
  onOpen,
}: {
  finding: DesignFinding;
  rules: boolean;
  onOpen: (finding: DesignFinding) => void;
}) {
  const { status, claim, provisional } = finding;
  return (
    <li className={status === "open" ? `fcard fcard-${finding.level}` : "fcard fcard-shut"}>
      <div className="fcard-head">
        <LevelBadge level={finding.level} />
        <h3>
          <button
            type="button"
            onClick={() => {
              onOpen(finding);
            }}
          >
            {finding.title}
          </button>
        </h3>
        {status !== "open" ? (
          <StatusBadge status={status} />
        ) : claim && !claim.checked ? (
          <Badge tone="info">Marked fixed</Badge>
        ) : null}
        <span className="mono fcard-id">{provisional ? "Just found" : finding.id}</span>
      </div>
      <p className="fcard-evidence">
        <EvidenceWords evidence={finding.evidence} by={finding.addedBy?.name} />
      </p>
      <p className="fcard-fix">
        <b>What to do</b> {finding.fix}
      </p>
      <div className="fcard-foot">
        <span className="fcard-rule">
          <RuleLink finding={finding} link={rules} />
        </span>
        <FoundBy finding={finding} />
      </div>
    </li>
  );
}

interface FindingListProps {
  page: ReviewedDesign;
  /** Whether this person can open the standards. */
  rules: boolean;
  onOpen: (finding: DesignFinding) => void;
  /** Records a problem the agents missed. Left out when this person can't. */
  onMissed?: (() => void) | undefined;
}

/** What the agents found: how serious, the design's own words, and the standard behind it. */
export function FindingList({ page, rules, onOpen, onMissed }: FindingListProps) {
  const findings = page.review?.findings ?? [];
  const working = ["queued", "running"].includes(page.review?.status ?? "");
  return (
    <>
      {findings.length ? (
        <ul className="fcards" aria-label="Findings">
          {byUrgency(findings).map((each) => (
            <Card key={each.id} finding={each} rules={rules} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <>
          <EmptyState title={page.review && !working ? "No problems found." : "Nothing yet."}>
            {!page.review
              ? "Findings show here once the review starts."
              : working
                ? "Findings show here as the agents raise them."
                : page.review.status === "stopped"
                  ? "The review stopped part way, so this isn't the whole answer."
                  : page.decision?.builtIn
                    ? "Built-in checks only, with no AI model. They look for a few known problems, not every standard."
                    : "Every agent checked its part."}
          </EmptyState>
          {!working && <Together page={page} />}
        </>
      )}
      {onMissed && (
        <p className="fcards-foot">
          Did the agents miss something?{" "}
          <LinkButton onClick={onMissed}>Record a missed problem</LinkButton>
        </p>
      )}
    </>
  );
}
