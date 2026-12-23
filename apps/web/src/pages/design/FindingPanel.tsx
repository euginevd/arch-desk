import {
  Avatar,
  Button,
  Drawer,
  ErrorNotice,
  LevelBadge,
  LinkButton,
  StatusBadge,
} from "@arch-desk/ui";
import { useState } from "react";
import type { DesignFinding, ReviewApi, ReviewedDesign } from "../../api";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { AgentIcon } from "../../components/AgentIcon";
import { EvidenceWords, RuleLink } from "./FindingList";
import { AcceptForm, FixedForm, MarkForm } from "./FindingForms";
import { Questions } from "./Questions";
import { agentLabel, agentList, at, type May } from "./words";

function Claim({
  finding,
  own,
  onTakeBack,
  busy,
}: {
  finding: DesignFinding;
  own: boolean;
  busy: boolean;
  onTakeBack: () => void;
}) {
  const { claim, status } = finding;
  if (!claim) return null;
  return (
    <div className="claim">
      <p>
        <b>
          {claim.by} marked it fixed on version {claim.version}
        </b>
        , {at(claim.at)}
      </p>
      <p>{claim.note}</p>
      <p className="muted small">
        {!claim.checked
          ? "The next version's review checks it. Until then it's still open."
          : status === "fixed"
            ? "This version's review checked, and it's fixed."
            : "This version's review checked, and found it's still there."}
      </p>
      {own && !claim.checked && status !== "fixed" && (
        <LinkButton disabled={busy} onClick={onTakeBack}>
          Take it back
        </LinkButton>
      )}
    </div>
  );
}

export type Doing = "fixed" | "accept" | "ask" | "mark";

interface FindingPanelProps {
  api: ReviewApi;
  page: ReviewedDesign;
  finding: DesignFinding;
  may: May;
  /** What it opens ready to do. */
  start?: Doing | undefined;
  /** Whether this person can open the standards. */
  rules: boolean;
  /** Shows its words in the design. Left out where they show already. */
  onShow?: (() => void) | undefined;
  /** Starts a message about it. */
  onWrite: () => void;
  onClose: () => void;
  onChanged: (says: string) => Promise<void>;
}

/** One finding, beside the part of the design it's about. */
export function FindingPanel({
  api,
  page,
  finding,
  may,
  start,
  rules,
  onShow,
  onWrite,
  onClose,
  onChanged,
}: FindingPanelProps) {
  const [doing, setDoing] = useState<Doing | null>(start ?? null);
  const change = useChange();
  const { review, decision } = page;
  const { ruleIs, exception, reasons, mark, provisional, raisedBy, addedBy } = finding;
  // The agents only answer for what they raised.
  const agents = raisedBy.length > 0;
  const reviewId = review?.id ?? "";
  const open = finding.status === "open";
  const done = async (says: string) => {
    await onChanged(says);
    setDoing(null);
  };
  const actions: { id: Doing; label: string; shows: boolean }[] = [
    {
      id: "fixed",
      label: finding.claim && !finding.claim.checked ? "Change the note" : "Mark as fixed",
      shows: may.claim && open,
    },
    { id: "accept", label: "Accept until a date", shows: may.decide && open },
    {
      id: "ask",
      label: finding.questions ? `Questions (${String(finding.questions)})` : "Ask why",
      shows: agents && (may.ask || finding.questions > 0),
    },
    { id: "mark", label: mark ? "Change your mark" : "Right or wrong?", shows: agents && may.mark },
  ];
  return (
    <Drawer
      title={addedBy ? `Added by ${addedBy.name}` : agentList(raisedBy)}
      mark={
        addedBy ? (
          <Avatar name={addedBy.name} />
        ) : (
          <AgentIcon agent={raisedBy[0]?.split("@")[0] ?? ""} />
        )
      }
      onClose={onClose}
    >
      <div className="finding">
        <div className="chips">
          <LevelBadge level={finding.level} />
          <StatusBadge status={finding.status} />
          {!provisional && <span className="mono small muted">{finding.id}</span>}
        </div>
        <h2>{finding.title}</h2>
        {provisional && (
          <p className="muted small">
            Just found. The chief architect hasn&apos;t joined it to the draft yet, so nothing can
            be done to it.
          </p>
        )}
        <dl className="kv">
          <dt>Where</dt>
          <dd>{finding.where}</dd>
          <dt>Evidence</dt>
          <dd className="evidence">
            <EvidenceWords evidence={finding.evidence} by={addedBy?.name} />
            {onShow && (
              <LinkButton className="small" onClick={onShow}>
                See it in the design
              </LinkButton>
            )}
          </dd>
          <dt>Standard</dt>
          <dd>
            <RuleLink finding={finding} link={rules} />
            {ruleIs && (
              <>
                {" "}
                ({ruleIs.strength})<small className="muted">{ruleIs.text}</small>
              </>
            )}
          </dd>
          <dt>Why</dt>
          <dd>{finding.why}</dd>
          <dt>What to do</dt>
          <dd>{finding.fix}</dd>
          {exception && (
            <>
              <dt>Accepted</dt>
              <dd>
                By {exception.acceptedBy.name}, until {day(exception.endsOn)}
                {exception.state === "ended" && " (ended)"}
                <small className="muted">
                  {exception.id}: {exception.reason}
                </small>
              </dd>
            </>
          )}
          {mark && (
            <>
              <dt>Marked</dt>
              <dd>
                {mark.right ? "Right" : "Wrong"}, by {mark.by}
                {mark.note && <small className="muted">{mark.note}</small>}
              </dd>
            </>
          )}
        </dl>
        {reasons.length > 1 && (
          <details className="reasons">
            <summary>How each architect put it</summary>
            {reasons.map((each) => (
              <div key={each.agent}>
                <p>
                  <b>{agentLabel(each.agent)}</b> <LevelBadge level={each.level} />
                </p>
                <p>{each.why}</p>
                <p className="evidence">
                  <EvidenceWords evidence={each.evidence} />
                </p>
              </div>
            ))}
          </details>
        )}
        <Claim
          finding={finding}
          own={may.claim}
          busy={change.busy}
          onTakeBack={() =>
            void change.run(async () => {
              await api.claimFixed(reviewId, finding.id, null);
              await done(`Took back the note on ${finding.id}`);
            })
          }
        />
        {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
        {!provisional && (
          <>
            <div className="actions">
              {actions
                .filter((each) => each.shows)
                .map(({ id, label }) => (
                  <Button
                    key={id}
                    variant="secondary"
                    aria-expanded={doing === id}
                    onClick={() => {
                      setDoing(doing === id ? null : id);
                    }}
                  >
                    {label}
                  </Button>
                ))}
              {may.write && (
                <Button variant="secondary" onClick={onWrite}>
                  {may.own ? "Write to the architect" : "Write to the team"}
                </Button>
              )}
            </div>
            {doing === "fixed" && open && (
              <FixedForm api={api} finding={finding} reviewId={reviewId} onDone={done} />
            )}
            {doing === "accept" && open && decision && (
              <AcceptForm api={api} finding={finding} decisionId={decision.id} onDone={done} />
            )}
            {doing === "mark" && (
              <MarkForm api={api} finding={finding} reviewId={reviewId} onDone={done} />
            )}
            {doing === "ask" && (
              <Questions api={api} reviewId={reviewId} finding={finding} canAsk={may.ask} />
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
