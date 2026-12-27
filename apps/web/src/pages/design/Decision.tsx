import { AssistantMark, Avatar, Button, ButtonLink, LevelBadge, LinkButton } from "@arch-desk/ui";
import { MessageSquare } from "lucide-react";
import type { ReactNode } from "react";
import type { DesignFinding, ReviewedDesign } from "../../api";
import { evidencePackUrl } from "../../api/review";
import { AgentIcon } from "../../components/AgentIcon";
import { href } from "../../route";
import { day } from "../../when";
import { at, byUrgency, headline, type May } from "./words";

interface DecisionProps {
  page: ReviewedDesign;
  may: May;
  busy: boolean;
  onOpen: (finding: DesignFinding) => void;
  onNewVersion: () => void;
  /** Opens the findings to fix them one by one. Not there when there are none, or it is in a repository. */
  onResolve?: (() => void) | undefined;
  onCarryOn: () => void;
  /** Writes to the person who asked for changes. */
  onReply?: (() => void) | undefined;
  /** Asks the desk about this design. */
  onAsk?: (() => void) | undefined;
  /** Its go-live page, once it's a signed AI system and that team is on. */
  goLive?: string | undefined;
  /** The conditions as they're followed up, once it's approved. */
  followed?: ReactNode;
  /** Where a reviewer signs, or sends it back. */
  children?: ReactNode;
}

/** Who's speaking: an agent, intake, or the person who decided. */
function By({ page, by }: { page: ReviewedDesign; by: string }) {
  const { decision, review } = page;
  const decided = decision?.decided;
  if (decision && decided) {
    const signed = decision.status !== "sent-back";
    const did = !signed
      ? "Changes requested"
      : decision.status === "rejected"
        ? "Rejected"
        : "Signed";
    return (
      <p className="decision-by">
        <Avatar name={decided.by} />
        <span>
          {did} by {decided.by}, {at(decided.at)}
          {signed && (
            <>
              . Record <span className="decision-id">{decision.id}</span>
            </>
          )}
          {decision.replaces && `, which superseded ${decision.replaces}`}
          {decision.replacedBy && `, now superseded by ${decision.replacedBy}`}
        </span>
      </p>
    );
  }
  return (
    <p className="decision-by">
      {by === "Chief reviewer" ? (
        <AgentIcon agent="chief-architect" />
      ) : (
        <AssistantMark size={26} working={review?.status === "running"} />
      )}
      {decision?.status === "draft" && decision.says ? `The ${by} suggests` : by}
    </p>
  );
}

function Points({ label, items }: { label: string; items: readonly ReactNode[] }) {
  return items.length ? (
    <ul className="decision-list" aria-label={label}>
      {items.map((each, i) => (
        <li key={i}>{each}</li>
      ))}
    </ul>
  ) : null;
}

/** What the project team still has to answer, one line a finding. */
function ToAnswer({ findings, titled, onOpen }: Pick<DecisionProps, "onOpen"> & Findings) {
  const open = byUrgency(findings).filter((each) => each.status === "open" && !each.provisional);
  if (!open.length) return null;
  return (
    <section className="decision-answer" aria-label="Address the findings">
      {titled && <h3>Address the findings</h3>}
      <p className="decision-reason">
        {open.length === 1
          ? "Open it to see what it needs, then change the design and submit it again."
          : `Open each of the ${String(open.length)} findings to see what it needs, then change the design and submit it again.`}
      </p>
      <ul>
        {open.map((each) => (
          <li key={each.id}>
            <button
              type="button"
              onClick={() => {
                onOpen(each);
              }}
            >
              <LevelBadge level={each.level} />
              <span>
                {each.title}
                {each.claim && !each.claim.checked && <small>You marked it fixed</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
interface Findings {
  findings: readonly DesignFinding[];
  /** Off where the heading above it says enough. */
  titled: boolean;
}

/** Beside the evidence, always in view: what's been decided, or what this person does next. */
export function Decision({
  page,
  may,
  busy,
  onOpen,
  onNewVersion,
  onResolve,
  onCarryOn,
  onReply,
  onAsk,
  goLive,
  followed,
  children,
}: DecisionProps) {
  const { review, decision, add } = page;
  const { by, title, reason } = headline(page, may);
  // Who failed, when what's missing doesn't already name it.
  const named = review?.gaps.join(" ").toLowerCase() ?? "";
  const failed = (review?.status === "stopped" ? review.agents : []).filter(
    (each) => each.status === "failed" && !named.includes(each.label.toLowerCase()),
  );
  const rejected = decision?.status === "rejected";
  const signed = rejected || decision?.status === "signed" || decision?.status === "superseded";
  // Nothing is met when it goes back, so its conditions wait on the signing step.
  const says = decision?.says;
  // Sent back, the draft's own conditions were never anyone's decision.
  const back = decision?.status === "sent-back" || review?.status === "sent-back";
  const conditions =
    says && says.result !== "send-back" && !rejected && !back ? says.conditions : [];
  const theirs = may.newVersion && !signed;
  /** Whether anything is theirs to do, or it's only waiting on someone else. */
  const owes =
    add.length > 0 ||
    !!review?.gaps.length ||
    failed.length > 0 ||
    says?.result === "send-back" ||
    !!review?.findings.some((each) => each.status === "open" && !each.provisional);
  const todo = theirs && owes;
  /** Who asked, when it's this person's to change. */
  const asker = back && theirs ? decision?.decided?.by.split(" ")[0] : undefined;
  return (
    <aside className="decision" aria-labelledby="verdict">
      <div className="decision-says">
        <By page={page} by={by} />
        <h2 id="verdict" tabIndex={-1}>
          {title}
        </h2>
        {asker ? (
          <>
            <blockquote className="decision-quote">{reason}</blockquote>
            <p className="decision-reason">
              Change the design, then submit it. The AI reviewers check it again before it goes back
              for a decision. Not sure what {asker} means? Reply first.
            </p>
          </>
        ) : reason && decision?.decided ? (
          <blockquote className="decision-quote">{reason}</blockquote>
        ) : (
          reason && <p className="decision-reason">{reason}</p>
        )}
        {todo && <h3>What you need to do</h3>}
        {theirs && !owes && !back && review?.status !== "stopped" && (
          <p className="decision-reason">
            There's nothing for you to do. The decision shows here and on Home.
          </p>
        )}
        <Points label="What to add" items={add} />
        <Points label="What's missing" items={review?.gaps ?? []} />
        <Points
          label="Who couldn't finish"
          items={failed.map((agent) => (
            <>
              <b>{agent.label}:</b> {agent.says}
            </>
          ))}
        />
        {may.claim && review && !rejected && (
          <ToAnswer findings={review.findings} titled={!todo} onOpen={onOpen} />
        )}
        {conditions.length > 0 && <h3>Conditions</h3>}
        {followed}
        <Points
          label="Conditions"
          items={(followed ? [] : conditions).map((each) => (
            <>
              {each.text}
              <small>
                {each.owner}, by {day(each.dueOn)}
              </small>
            </>
          ))}
        />
        {/* Why someone who usually signs can't touch this one. */}
        {!may.decide &&
          decision?.blocks
            .filter((block) => block.reason === "own-design")
            .map((block) => (
              <p key={block.reason} className="decision-block">
                {block.message}
              </p>
            ))}
        {review?.status === "stopped" && !may.carryOn && may.latest && (
          <p className="muted small">A reviewer can carry it on.</p>
        )}
      </div>
      {children}
      <div className="decision-do">
        {may.carryOn && (
          <Button disabled={busy} onClick={onCarryOn}>
            {review ? "Carry on the review" : "Start the review"}
          </Button>
        )}
        {onResolve && (
          <Button disabled={busy} onClick={onResolve}>
            Address the findings
          </Button>
        )}
        {rejected && may.own && !may.newVersion && (
          <>
            <p className="muted small">A different approach starts as a new design.</p>
            <ButtonLink variant="secondary" href={href("requester", "draft")}>
              Start a new design
            </ButtonLink>
          </>
        )}
        {may.newVersion && (
          <Button
            variant={
              onResolve || !(owes || back) || signed || review?.status === "stopped"
                ? "secondary"
                : "primary"
            }
            onClick={onNewVersion}
          >
            {onResolve ? "Upload revised design" : "Submit revised design"}
          </Button>
        )}
        {asker && onReply && (
          <Button variant="secondary" onClick={onReply}>
            <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
            Reply to {asker}
          </Button>
        )}
        {signed && may.pack && (
          <>
            <ButtonLink href={evidencePackUrl(decision.id)} download>
              Download the evidence pack
            </ButtonLink>
            <a className="small" href={href("decisions", decision.id)}>
              See the record
            </a>
          </>
        )}
        {goLive &&
          (may.pack ? (
            <a className="small" href={goLive}>
              See its AI testing
            </a>
          ) : (
            <ButtonLink href={goLive}>See its AI testing</ButtonLink>
          ))}
        {/* Once a person has decided, the agents can't say why. */}
        {onAsk &&
          !decision?.decided &&
          review &&
          review.status !== "queued" &&
          review.status !== "running" && (
            <LinkButton className="small" onClick={onAsk}>
              Ask the agents why
            </LinkButton>
          )}
      </div>
    </aside>
  );
}
