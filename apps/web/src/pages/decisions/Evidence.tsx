import {
  Badge,
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  Textarea,
  type Tone,
} from "@arch-desk/ui";
import { useState } from "react";
import type { ConditionRow, ConditionSaid, DecisionsApi } from "../../api";
import { count } from "../../design-words";
import { useChange } from "../../use-loaded";
import { when } from "../../when";

/** How long is left to meet it. */
export function dueIn({ state, daysLeft }: ConditionRow): { tone: Tone; says: string } {
  if (state === "done") return { tone: "good", says: "Met" };
  if (state === "late") return { tone: "bad", says: `${count(-daysLeft, "day")} overdue` };
  if (!daysLeft) return { tone: "warn", says: "Due today" };
  return { tone: state === "soon" ? "warn" : "neutral", says: `${count(daysLeft, "day")} left` };
}

/** Whether the team has given evidence that nobody has answered yet. */
export const toReview = ({ done, evidence }: ConditionRow) =>
  !done && evidence.at(-1)?.kind === "evidence";

/** Where the proof has got to. */
export function proofOf(condition: ConditionRow): { tone: Tone; says: string } | null {
  if (condition.done) return null;
  if (toReview(condition)) return { tone: "info", says: "Evidence to review" };
  return condition.evidence.length
    ? { tone: "warn", says: "More evidence needed" }
    : { tone: "neutral", says: "No evidence yet" };
}

/** What's been said about a condition since it was signed, oldest first. */
export function EvidenceList({ said }: { said: readonly ConditionSaid[] }) {
  return (
    <ul className="evidence-list" aria-label="Evidence">
      {said.map((each) => (
        <li key={each.at}>
          <Badge tone={each.kind === "evidence" ? "info" : "warn"}>
            {each.kind === "evidence" ? "Evidence" : "More needed"}
          </Badge>
          <p>{each.note}</p>
          {each.reference && <p className="mono small">{each.reference}</p>}
          <small>
            {each.by}, {when(each.at)}
          </small>
        </li>
      ))}
    </ul>
  );
}

interface GiveEvidenceProps {
  api: Pick<DecisionsApi, "giveEvidence">;
  condition: ConditionRow;
  onClose: () => void;
  onDone: () => void;
}

/** The project team says what shows a condition is met. A named architect confirms it. */
export function GiveEvidence({ api, condition, onClose, onDone }: GiveEvidenceProps) {
  const { decisionId, n, text, signedBy, evidence } = condition;
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const { busy, error, run } = useChange();
  const send = async () => {
    const where = reference.trim();
    const sent = await run(() =>
      api.giveEvidence(decisionId, n, { note: note.trim(), ...(where && { reference: where }) }),
    );
    if (sent) onDone();
  };
  return (
    <Dialog
      title="Add evidence"
      onClose={onClose}
      actions={
        <>
          <Button disabled={busy || !note.trim()} onClick={() => void send()}>
            Submit evidence
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p>{text}</p>
      {evidence.length > 0 && <EvidenceList said={evidence} />}
      <div className="dec-form">
        <Field
          label="What was done, and what shows it"
          hint={`${signedBy} signed the design, and an architect reads this before the condition is closed.`}
        >
          <Textarea
            rows={3}
            maxLength={2000}
            data-autofocus
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </Field>
        <Field label="Where it's kept" hint="A change number, a document or a link. Optional.">
          <Input
            maxLength={500}
            value={reference}
            onChange={(event) => {
              setReference(event.target.value);
            }}
          />
        </Field>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </div>
    </Dialog>
  );
}
