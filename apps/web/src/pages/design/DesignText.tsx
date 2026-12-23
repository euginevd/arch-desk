import { Badge, Button, Notice, Panel, StatusBadge } from "@arch-desk/ui";
import { memo } from "react";
import type { DesignFinding, DesignSection, ReviewedDesign } from "../../api";
import { day } from "../../when";
import { FindingButton } from "./AgentLanes";
import { Markdown } from "./Markdown";
import { agentLabel, list, plural } from "./words";

export const sectionId = (id: string) => `design-${id}`;

const from = ({ source }: ReviewedDesign) =>
  source.kind === "repo"
    ? `From ${source.repo} at ${source.commit.slice(0, 7)}: ${list(source.files)}`
    : `From ${list(source.files)}`;

function Beside({
  findings,
  onOpen,
}: {
  findings: readonly DesignFinding[];
  onOpen: (finding: DesignFinding) => void;
}) {
  return (
    <ul className="beside">
      {findings.map((finding) => (
        <li key={finding.id}>
          <FindingButton finding={finding} onOpen={onOpen} />
          <small>
            {finding.provisional ? "Just found" : finding.id}, by the{" "}
            {list(finding.raisedBy.map((ref) => agentLabel(ref).toLowerCase()))}
            {finding.claim && !finding.claim.checked && finding.status === "open" && (
              <>
                {" "}
                <Badge tone="info">Marked fixed</Badge>
              </>
            )}
          </small>
        </li>
      ))}
    </ul>
  );
}

const Section = memo(function Section({
  section,
  quote,
  open,
}: {
  section: DesignSection;
  quote: string | null;
  open: boolean;
}) {
  const Heading = section.level > 2 ? "h4" : "h3";
  return (
    <div className={open ? "words open" : "words"}>
      {section.heading && <Heading>{section.heading}</Heading>}
      {section.text ? (
        <Markdown text={section.text} quote={quote} />
      ) : (
        !section.heading && <p className="muted">Nothing here.</p>
      )}
    </div>
  );
});

interface DesignTextProps {
  page: ReviewedDesign;
  /** The finding that's open, to mark its words. */
  open: DesignFinding | null;
  onOpen: (finding: DesignFinding) => void;
  /** Records a problem the agents missed. Left out when this person can't. */
  onMissed?: () => void;
}

/** The design's own words, with each finding beside the part it's about. */
export function DesignText({ page, open, onOpen, onMissed }: DesignTextProps) {
  const findings = page.review?.findings ?? [];
  const known = new Set(page.sections.map((each) => each.id));
  const whole = findings.filter((each) => !each.section || !known.has(each.section));
  return (
    <Panel
      className="design-text"
      title="The design"
      note={
        <>
          {from(page)}
          {findings.length > 0 && (
            <StatusBadge status="open">
              {plural(findings.filter((f) => f.status === "open").length, "open finding")}
            </StatusBadge>
          )}
        </>
      }
      actions={
        onMissed &&
        !page.textDeleted && (
          <Button variant="secondary" small onClick={onMissed}>
            Record a missed problem
          </Button>
        )
      }
    >
      {page.textDeleted && (
        <Notice tone="info">
          The design&apos;s words and files were deleted on {day(page.textDeleted.at)}, because your
          organisation only keeps them for so long. The findings and the decision stay. Its
          fingerprint (SHA-256) is <code>{page.textDeleted.sha256}</code>.
        </Notice>
      )}
      {whole.length > 0 && (
        <section className="design-part" aria-label="About the whole design">
          <div className="words">
            <p className="muted">
              {page.textDeleted
                ? "What the agents found, without the words beside it."
                : "These are about the whole design, not one part of it."}
            </p>
          </div>
          <Beside findings={whole} onOpen={onOpen} />
        </section>
      )}
      {page.sections.map((section) => {
        const own = findings.filter((each) => each.section === section.id);
        const isOpen = open?.section === section.id;
        return (
          <section
            key={section.id}
            id={sectionId(section.id)}
            className="design-part"
            aria-label={section.heading || "Before the first heading"}
          >
            <Section
              section={section}
              open={isOpen}
              quote={isOpen && open.evidence.kind === "quoted" ? open.evidence.quote : null}
            />
            {own.length > 0 && <Beside findings={own} onOpen={onOpen} />}
          </section>
        );
      })}
    </Panel>
  );
}
