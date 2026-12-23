import { AssistantMark, Button, ButtonLink } from "@arch-desk/ui";
import { evidencePackUrl } from "../../api/review";
import type { ReviewedDesign } from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { at, checks, headline, type May, RESULT } from "./words";

interface VerdictProps {
  page: ReviewedDesign;
  may: May;
  busy: boolean;
  onSign: () => void;
  onSendBack: () => void;
  onNewVersion: () => void;
  onCarryOn: () => void;
  /** Asks the desk about this design. */
  onAsk?: (() => void) | undefined;
}

/** Where the review is up to, what's needed next, and the checks behind it. */
export function Verdict({
  page,
  may,
  busy,
  onSign,
  onSendBack,
  onNewVersion,
  onCarryOn,
  onAsk,
}: VerdictProps) {
  const { review, decision, add } = page;
  const { by, title, reason } = headline(page, may);
  // Who failed, when what's missing doesn't already name it.
  const named = review?.gaps.join(" ").toLowerCase() ?? "";
  const failed = (review?.status === "stopped" ? review.agents : []).filter(
    (each) => each.status === "failed" && !named.includes(each.label.toLowerCase()),
  );
  const signed = decision?.status === "signed" || decision?.status === "superseded";
  const conditions = signed ? (decision.says?.conditions ?? []) : [];
  const decided = decision?.decided;
  return (
    <section className="verdict" aria-labelledby="verdict">
      <div className="verdict-main">
        <p className="verdict-by">
          <AssistantMark size={18} working={review?.status === "running"} /> {by}
        </p>
        <h2 id="verdict">{title}</h2>
        {reason && <p className="verdict-reason">{reason}</p>}

        {add.length > 0 && (
          <ul className="verdict-list" aria-label="What to add">
            {add.map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        )}
        {review && review.gaps.length > 0 && (
          <ul className="verdict-list" aria-label="What's missing">
            {review.gaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        )}
        {failed.length > 0 && (
          <ul className="verdict-list" aria-label="Who couldn't finish">
            {failed.map((agent) => (
              <li key={agent.name}>
                <b>{agent.label}:</b> {agent.says}
              </li>
            ))}
          </ul>
        )}
        {conditions.length > 0 && (
          <ul className="verdict-list" aria-label="Conditions">
            {conditions.map((each) => (
              <li key={`${each.text} ${each.dueOn}`}>
                {each.text}{" "}
                <span className="muted">
                  {each.owner}, by {day(each.dueOn)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {may.decide &&
          decision?.blocks.map((block) => (
            <p key={block.reason} className="verdict-block">
              {block.message}
            </p>
          ))}
        {/* Why someone who usually signs can't touch this one. */}
        {!may.decide &&
          decision?.blocks
            .filter((block) => block.reason === "own-design")
            .map((block) => (
              <p key={block.reason} className="verdict-block">
                {block.message}
              </p>
            ))}

        <div className="actions verdict-action">
          {may.decide && (
            <>
              <Button onClick={onSign}>
                {decision?.blocks.length ? "Review the draft" : "Review and sign"}
              </Button>
              <Button variant="secondary" onClick={onSendBack}>
                Send back
              </Button>
            </>
          )}
          {may.carryOn && (
            <Button disabled={busy} onClick={onCarryOn}>
              {review ? "Carry on the review" : "Start the review"}
            </Button>
          )}
          {may.newVersion && (
            <Button
              variant={
                review?.status === "signed" || review?.status === "stopped"
                  ? "secondary"
                  : "primary"
              }
              onClick={onNewVersion}
            >
              Send in a new version
            </Button>
          )}
          {signed && may.pack && (
            <>
              <ButtonLink href={evidencePackUrl(decision.id)} download>
                Download the evidence pack
              </ButtonLink>
              <ButtonLink variant="secondary" href={href("decisions", decision.id)}>
                See the record
              </ButtonLink>
            </>
          )}
          {onAsk && review && review.status !== "queued" && review.status !== "running" && (
            <Button variant="secondary" onClick={onAsk}>
              Ask the agents why
            </Button>
          )}
          {review?.status === "drafted" && !may.decide && may.latest && (
            <span className="muted small">Waiting for a named architect to sign.</span>
          )}
          {review?.status === "stopped" && !may.carryOn && may.latest && (
            <span className="muted small">A named architect can carry it on.</span>
          )}
        </div>

        {decided && (
          <p className="verdict-more muted small">
            {signed && decision.says && `${RESULT[decision.says.result]}. `}
            {signed ? "Signed" : "Sent back"} by {decided.by}, {at(decided.at)}
            {signed && `. Record ${decision.id}`}
            {decision.replaces && `, which replaced ${decision.replaces}`}
            {decision.replacedBy && `, now replaced by ${decision.replacedBy}`}
          </p>
        )}
      </div>
      <div className="verdict-checks">
        <h3>Checks</h3>
        <ul>
          {checks(page).map((check) => (
            <li key={check.says} className={`check-${check.is}`}>
              <span className="check-dot" aria-hidden="true" />
              {check.says}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
