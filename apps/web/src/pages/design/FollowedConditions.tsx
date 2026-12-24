import { Badge, Button, ErrorNotice } from "@arch-desk/ui";
import { useCallback, useState } from "react";
import type { ConditionRow, DecisionsApi, DesignCondition } from "../../api";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { dueIn, GiveEvidence, proofOf, toReview } from "../decisions/Evidence";

interface FollowedConditionsProps {
  api: DecisionsApi;
  design: string;
  decision: string;
  /** As the record has them, until what's happened since has loaded. */
  signed: readonly DesignCondition[];
  /** Whether this person's team gives the evidence. */
  gives: boolean;
  onDone: (says: string) => void;
}

/** What an approved design still owes: who answers for it, and what shows it was done. */
export function FollowedConditions(props: FollowedConditionsProps) {
  const { api, design, decision, signed, gives, onDone } = props;
  const {
    data: all,
    error,
    reload,
  } = useLoaded(useCallback(() => api.conditionsOf(design), [api, design]));
  const [giving, setGiving] = useState<ConditionRow | null>(null);
  const list = (all ?? []).filter((each) => each.decisionId === decision);
  if (!list.length) {
    return (
      <>
        <ul className="followed" aria-label="Conditions">
          {signed.map((each) => (
            <li key={each.text}>
              <p>{each.text}</p>
              <small>
                {each.owner}. Due {day(each.dueOn)}
              </small>
            </li>
          ))}
        </ul>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </>
    );
  }
  return (
    <>
      <ul className="followed" aria-label="Conditions">
        {list.map((each) => {
          const proof = proofOf(each);
          const asked = each.done ? null : each.evidence.at(-1);
          return (
            <li key={each.n}>
              <p>{each.text}</p>
              <small>
                {[...new Set([each.accountable?.name, each.owner].filter(Boolean))].join(", ")}. Due{" "}
                {day(each.dueOn)}
              </small>
              {asked?.kind === "more" && (
                <small>
                  {asked.by} needs more: {asked.note}
                </small>
              )}
              {each.done && <small>Confirmed by {each.done.by}</small>}
              <span className="dec-badges">
                <Badge tone={dueIn(each).tone}>{dueIn(each).says}</Badge>
                {proof && (
                  <Badge tone={proof.tone}>
                    {gives && toReview(each) ? "Evidence submitted" : proof.says}
                  </Badge>
                )}
              </span>
              {gives && !each.done && (
                <Button
                  variant="secondary"
                  small
                  aria-label={`Add evidence: ${each.text}`}
                  onClick={() => {
                    setGiving(each);
                  }}
                >
                  Add evidence
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {giving && (
        <GiveEvidence
          api={api}
          condition={giving}
          onClose={() => {
            setGiving(null);
          }}
          onDone={() => {
            setGiving(null);
            onDone("Evidence submitted. An architect reads it next.");
            reload().catch(() => undefined);
          }}
        />
      )}
    </>
  );
}
