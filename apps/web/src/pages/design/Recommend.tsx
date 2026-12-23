import { Avatar, Button, ErrorNotice, Field, LinkButton, Textarea } from "@arch-desk/ui";
import { useState } from "react";
import type { DesignDecision, DesignResult, ReviewApi } from "../../api";
import { useChange } from "../../use-loaded";
import { at, RESULT } from "./words";
import "./recommend.css";

type Recommendations = DesignDecision["recommendations"];

export const RECOMMENDS: Record<DesignResult, string> = {
  approve: "recommends approving it",
  "approve-with-conditions": "recommends approving it with conditions",
  "send-back": "recommends requesting changes",
  reject: "recommends rejecting it",
};

/** What each reviewer thinks it should come to, for whoever decides. */
export function Recommendations({ list }: { list: Recommendations }) {
  if (!list.length) return null;
  return (
    <section className="recommended" aria-labelledby="recommended">
      <h2 id="recommended">What reviewers say</h2>
      <ul>
        {list.map(({ by, result, note, at: when }) => (
          <li key={by}>
            <Avatar name={by} />
            <div>
              <p>
                <b>{by}</b> {RECOMMENDS[result]}
              </p>
              <p>{note}</p>
              <small>{at(when)}</small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface RecommendProps {
  api: ReviewApi;
  decision: DesignDecision;
  onDone: (says: string) => Promise<void>;
}

/** A reviewer's own answer. It goes to the approver, who decides. */
export function Recommend({ api, decision, onDone }: RecommendProps) {
  const mine = decision.recommendations.find((each) => each.mine);
  const [result, setResult] = useState<DesignResult>(
    mine?.result ?? decision.says?.result ?? "send-back",
  );
  const [note, setNote] = useState(mine?.note ?? "");
  const [open, setOpen] = useState(!mine);
  const change = useChange();
  if (!open) {
    return (
      <div className="decision-do">
        <LinkButton
          onClick={() => {
            setOpen(true);
          }}
        >
          Change your recommendation
        </LinkButton>
      </div>
    );
  }
  return (
    <form
      className="recommend"
      aria-label="Your recommendation"
      onSubmit={(event) => {
        event.preventDefault();
        void change.run(async () => {
          const { id, revision } = decision;
          await api.recommend(id, { result, note: note.trim(), revision });
          setOpen(false);
          await onDone("Sent to the approver");
        });
      }}
    >
      <fieldset className="choices">
        <legend>What do you recommend?</legend>
        {(["approve", "approve-with-conditions", "send-back", "reject"] as const).map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="recommend"
              checked={result === each}
              onChange={() => {
                setResult(each);
              }}
            />
            {RESULT[each]}
          </label>
        ))}
      </fieldset>
      <Field label="Why" hint="The approver sees this. The project team doesn't.">
        <Textarea
          rows={3}
          required
          maxLength={2000}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Button type="submit" wide disabled={change.busy || !note.trim()}>
        Send to the approver
      </Button>
    </form>
  );
}
