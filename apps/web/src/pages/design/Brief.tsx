import { flowchart } from "@arch-desk/diagrams";
import { Badge, Button, EmptyState, LevelBadge, LinkButton, StatusBadge } from "@arch-desk/ui";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { DesignBrief, DesignFinding, ReviewedDesign } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { ledeOf } from "../../review-words";
import { day } from "../../when";
import { Together } from "./AgentLanes";
import { EvidenceWords, FoundBy, RuleLink } from "./FindingList";
import type { Doing } from "./FindingPanel";
import { Flowchart, type Pin } from "./Flowchart";
import { agentLabel, byUrgency, plural } from "./words";
import "./brief.css";

interface BriefProps {
  page: ReviewedDesign;
  /** What changed since the version before. null until it's loaded, or when there's none. */
  changes: DesignBrief["changes"];
  /** Whether this person can open the standards. */
  rules: boolean;
  /** Whether they can accept a finding until a date. */
  accepts: boolean;
  onOpen: (finding: DesignFinding, start?: Doing) => void;
  /** Shows the finding's words in the whole design. */
  onShow: (finding: DesignFinding) => void;
  onMissed?: (() => void) | undefined;
  /** Adds a finding of their own. */
  onAdd?: (() => void) | undefined;
}

/** The design's own picture, when it has one that can be drawn. */
function chartOf({ sections }: ReviewedDesign) {
  for (const { text } of sections) {
    const code = /```mermaid\s*\n([\s\S]*?)```/.exec(text)?.[1];
    const chart = code && flowchart(code);
    if (chart) return chart;
  }
  return null;
}

const TONE = { high: "bad", medium: "warn", low: "good" } as const;

/**
 * What a reviewer or an approver needs to weigh it up: what it is, what changed, and what matters, the most
 * serious first. The whole design is one tab away.
 */
export function Brief(props: BriefProps) {
  const { page, changes, rules, accepts, onOpen, onShow, onMissed, onAdd } = props;
  const findings = byUrgency(page.review?.findings ?? []);
  const matters = findings.filter((each) => each.level !== "low" || each.status !== "open");
  const low = findings.filter((each) => each.level === "low" && each.status === "open");
  const weigh = matters.filter((each) => each.status === "open").length;
  const lede = ledeOf(
    page.sections.find((each) => /summary|overview/i.test(each.heading))?.text ?? "",
  );
  const chart = chartOf(page);
  const pins = matters.flatMap((each, i): Pin[] =>
    each.status === "open"
      ? [{ n: i + 1, tone: TONE[each.level], about: `${each.where} ${each.title}` }]
      : [],
  );
  return (
    <div className="brief">
      {(lede ?? chart ?? changes) && (
        <section className="brief-card" aria-label="What it is">
          {lede && <p className="brief-lede">{lede}</p>}
          {changes && <Since changes={changes} />}
          {chart && <Flowchart chart={chart} pins={pins} />}
        </section>
      )}
      <section aria-labelledby="matters">
        <h2 id="matters" className="brief-head">
          What matters
          <small>
            {!weigh
              ? "Nothing left to assess"
              : page.decision?.decided
                ? `${String(weigh)} still open`
                : `${plural(weigh, "finding")} to assess${weigh > 1 ? ", most serious first" : ""}`}
          </small>
        </h2>
        {matters.length > 0 && (
          <ul className="matters" aria-label="Findings">
            {matters.map((each, i) => (
              <Matter
                key={each.id}
                {...{ finding: each, n: i + 1, rules, accepts, onOpen, onShow }}
                version={page.shown}
                first={i === 0 && each.status === "open"}
              />
            ))}
          </ul>
        )}
        {!findings.length && (
          <EmptyState title="No problems found.">
            {page.decision?.builtIn
              ? "Built-in checks only, with no AI model. They look for a few known problems, not every standard."
              : "Every reviewer checked its part against the standards."}
          </EmptyState>
        )}
        {!findings.length && <Together page={page} />}
        {low.length > 0 && (
          <p className="brief-low">
            {plural(low.length, "low finding")}, advice only:{" "}
            {low.map((each) => (
              <LinkButton
                key={each.id}
                onClick={() => {
                  onOpen(each);
                }}
              >
                {each.title}
              </LinkButton>
            ))}
          </p>
        )}
        {(onAdd ?? onMissed) && (
          <p className="brief-low">
            Did the reviewers miss something?{" "}
            {onAdd && <LinkButton onClick={onAdd}>Add a finding</LinkButton>}
            {onMissed && <LinkButton onClick={onMissed}>Record a missed problem</LinkButton>}
          </p>
        )}
      </section>
    </div>
  );
}

/** What this version changed, on one line. The words open under it. */
function Since({ changes }: { changes: NonNullable<DesignBrief["changes"]> }) {
  const [open, setOpen] = useState(false);
  const { since, sections, of, fixed, fresh } = changes;
  return (
    <>
      <p className="since">
        <b>Since version {since}</b>
        <span>
          {/* A section that was taken out is one more than there are now. */}
          {sections.length > of
            ? `${plural(sections.length, "section")} changed`
            : `${String(sections.length)} of ${plural(of, "section")} changed`}
        </span>
        <span>{fixed ? `${plural(fixed, "finding")} fixed` : "Nothing fixed"}</span>
        <span>{fresh ? `${String(fresh)} new` : "None new"}</span>
        {sections.length > 0 && (
          <LinkButton
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
            }}
          >
            {open ? "Hide what changed" : "Show what changed"}
          </LinkButton>
        )}
      </p>
      {open && (
        <ul className="since-list" aria-label="What changed">
          {sections.map(({ heading, before, after }) => (
            <li key={heading}>
              <b>{heading || "Before the first heading"}</b>
              {before && (
                <del>
                  <span className="visually-hidden">Taken out: </span>
                  {before}
                </del>
              )}
              {after && (
                <ins>
                  <span className="visually-hidden">Added: </span>
                  {after}
                </ins>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface MatterProps extends Pick<BriefProps, "rules" | "accepts" | "onOpen" | "onShow"> {
  finding: DesignFinding;
  /** The number on its pin. */
  n: number;
  version: number;
  /** The most serious one starts open. */
  first: boolean;
}

function Matter({ finding, n, version, first, rules, accepts, onOpen, onShow }: MatterProps) {
  const { status, level, claim, exception, reasons, provisional } = finding;
  const open = status === "open";
  // Only worth the room when they don't agree on how serious it is.
  const differ = new Set(reasons.map((each) => each.level)).size > 1;
  return (
    <li>
      <details className={`matter${open ? ` matter-${level}` : " shut"}`} open={first}>
        <summary>
          <span className={`pin pin-${open ? TONE[level] : "done"}`} aria-hidden="true">
            {open ? n : "✓"}
          </span>
          <b>{finding.title}</b>
          {open ? (
            <LevelBadge level={level} />
          ) : status === "fixed" ? (
            <Badge tone="good">Fixed in version {version}</Badge>
          ) : exception ? (
            <Badge tone="info">Accepted until {day(exception.endsOn)}</Badge>
          ) : (
            <StatusBadge status={status} />
          )}
          {open && claim && !claim.checked && <Badge tone="info">Marked fixed</Badge>}
          <ChevronDown size={17} strokeWidth={1.75} aria-hidden="true" />
        </summary>
        <div className="matter-body">
          <p>{finding.why}</p>
          <div className="matter-quote">
            <p>
              <EvidenceWords evidence={finding.evidence} by={finding.addedBy?.name} />
            </p>
            <p className="matter-from">
              {finding.section && (
                <LinkButton
                  onClick={() => {
                    onShow(finding);
                  }}
                >
                  {finding.where}
                </LinkButton>
              )}
              <RuleLink finding={finding} link={rules} />
            </p>
          </div>
          <p className="matter-fix">
            <b>Suggested fix</b>
            {finding.fix}
          </p>
          {differ ? (
            <div className="matter-split">
              {reasons.map((each) => (
                <div key={each.agent}>
                  <span>
                    <AgentIcon agent={each.agent.split("@")[0] ?? ""} />
                    {agentLabel(each.agent)}
                  </span>
                  <LevelBadge level={each.level} />
                  <p>{each.why}</p>
                </div>
              ))}
            </div>
          ) : (
            <FoundBy finding={finding} />
          )}
          {!provisional && (
            <div className="matter-do">
              {open && accepts && (
                <Button
                  variant="secondary"
                  small
                  onClick={() => {
                    onOpen(finding, "accept");
                  }}
                >
                  Accept until a date
                </Button>
              )}
              <Button
                variant="secondary"
                small
                onClick={() => {
                  onOpen(finding);
                }}
              >
                {finding.raisedBy.length ? "Ask or see more" : "See more"}
              </Button>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}
