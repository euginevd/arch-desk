import { Button, ErrorNotice, Field, Input, Textarea } from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type { DesignFinding, ReviewApi } from "../../api";
import { useChange } from "../../use-loaded";
import { dateBox } from "./words";

// What a person can say or do about one finding. Each form does one thing, then hands back.

interface FormProps {
  api: ReviewApi;
  finding: DesignFinding;
  /** Says what happened, and reads the design again. */
  onDone: (says: string) => Promise<void>;
}

export function FixedForm({ api, finding, reviewId, onDone }: FormProps & { reviewId: string }) {
  const [note, setNote] = useState(finding.claim?.note ?? "");
  const change = useChange();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void change.run(async () => {
      await api.claimFixed(reviewId, finding.id, note.trim());
      await onDone(`Marked ${finding.id} as fixed`);
    });
  };
  return (
    <form className="finding-form" aria-label="Mark as fixed" onSubmit={submit}>
      <Field
        label="What did you change?"
        hint="It stays open until the next version's review has checked it."
      >
        <Textarea
          data-autofocus
          rows={3}
          required
          maxLength={1000}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Button type="submit" disabled={change.busy || !note.trim()}>
        Mark as fixed
      </Button>
    </form>
  );
}

export function AcceptForm({
  api,
  finding,
  decisionId,
  onDone,
}: FormProps & { decisionId: string }) {
  const [reason, setReason] = useState("");
  const [endsOn, setEndsOn] = useState(dateBox(90));
  const change = useChange();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void change.run(async () => {
      await api.accept(decisionId, finding.id, { reason: reason.trim(), endsOn });
      await onDone(`Accepted ${finding.id} until its end date`);
    });
  };
  return (
    <form className="finding-form" aria-label="Accept until a date" onSubmit={submit}>
      <p className="muted small">
        Accepting it records an exception in your name, with an end date.
      </p>
      <Field label="Accept it until">
        <Input
          type="date"
          required
          min={dateBox(1)}
          value={endsOn}
          onChange={(event) => {
            setEndsOn(event.target.value);
          }}
        />
      </Field>
      <Field label="Why it's acceptable until then">
        <Textarea
          rows={3}
          required
          maxLength={4000}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Button type="submit" disabled={change.busy || !reason.trim() || !endsOn}>
        Accept in your name
      </Button>
    </form>
  );
}

export function MarkForm({ api, finding, reviewId, onDone }: FormProps & { reviewId: string }) {
  const [right, setRight] = useState(finding.mark?.right ?? true);
  const [note, setNote] = useState(finding.mark?.note ?? "");
  const change = useChange();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void change.run(async () => {
      const words = note.trim();
      await api.mark(reviewId, finding.id, { right, ...(words ? { note: words } : {}) });
      await onDone(`Marked ${finding.id} as ${right ? "right" : "wrong"}`);
    });
  };
  return (
    <form className="finding-form" aria-label="Mark right or wrong" onSubmit={submit}>
      <p className="muted small">
        This tells us how well the agents did. It changes neither the finding nor the decision.
      </p>
      <fieldset className="choices">
        <legend>Was the agent right to raise it?</legend>
        {[true, false].map((each) => (
          <label key={String(each)}>
            <input
              type="radio"
              name="right"
              checked={right === each}
              onChange={() => {
                setRight(each);
              }}
            />
            {each ? "Right" : "Wrong"}
          </label>
        ))}
      </fieldset>
      <Field label={right ? "Note (optional)" : "What's wrong with it?"}>
        <Textarea
          rows={3}
          required={!right}
          maxLength={1000}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Button type="submit" disabled={change.busy || (!right && !note.trim())}>
        Save
      </Button>
    </form>
  );
}
