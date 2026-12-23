import {
  Badge,
  Button,
  Dialog,
  ErrorNotice,
  Field,
  LinkButton,
  Textarea,
  type Tone,
} from "@arch-desk/ui";
import { useState } from "react";
import { type ConditionRow, type DecisionsApi, problem } from "../../api";
import { DateTile } from "../../components/DateTile";
import { count } from "../../design-words";
import { href } from "../../route";
import { day } from "../../when";

/** How long is left to meet it. */
function left({ state, daysLeft }: ConditionRow): { tone: Tone; says: string } {
  if (state === "late") return { tone: "bad", says: `${count(-daysLeft, "day")} late` };
  if (!daysLeft) return { tone: "warn", says: "Due today" };
  return { tone: state === "soon" ? "warn" : "neutral", says: `${count(daysLeft, "day")} left` };
}

interface ConditionsProps {
  api: DecisionsApi;
  list: readonly ConditionRow[];
  /** Whether this person can say one was met. */
  closes: boolean;
  onDone: (says: string) => void;
}

/** What designs were signed on the promise of. The nearest date is first. */
export function Conditions({ api, list, closes, onDone }: ConditionsProps) {
  const [met, setMet] = useState(false);
  const [closing, setClosing] = useState<ConditionRow | null>(null);
  const open = list.filter((each) => !each.done);
  const done = list.filter((each) => each.done);
  const shown = met ? [...open, ...done] : open;
  if (!list.length) return null;
  return (
    <section className="conditions" aria-labelledby="conditions">
      <div className="dec-head">
        <h2 id="conditions">Conditions to follow up</h2>
        {open.length > 0 && <span className="list-count">{open.length}</span>}
        {done.length > 0 && (
          <LinkButton
            className="small"
            aria-expanded={met}
            onClick={() => {
              setMet(!met);
            }}
          >
            {met ? "Hide the ones that were met" : `Show ${String(done.length)} met`}
          </LinkButton>
        )}
        <small className="not-connected">
          <i aria-hidden="true" />
          Jira not connected
        </small>
      </div>
      {shown.length ? (
        <ul className="condition-rows" aria-label="Conditions">
          {shown.map((each) => (
            <li key={`${each.decisionId} ${String(each.n)}`}>
              <DateTile on={each.dueOn} late={each.state === "late"} done={each.done !== null} />
              <span className="desk-what">
                <b>{each.text}</b>
                <small>
                  <a href={href("decisions", each.decisionId)}>{each.design.name}</a>, {each.team}.{" "}
                  {each.owner} has it.
                </small>
                {each.done && (
                  <small>
                    Met {day(each.done.at)}, said {each.done.by}: {each.done.proof}
                  </small>
                )}
              </span>
              {!each.done && (
                <>
                  <Badge tone={left(each).tone}>{left(each).says}</Badge>
                  {closes && (
                    <Button
                      variant="secondary"
                      small
                      aria-label={`Mark as met: ${each.text}`}
                      onClick={() => {
                        setClosing(each);
                      }}
                    >
                      Mark as met
                    </Button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Every condition has been met.</p>
      )}
      {closing && (
        <Met
          api={api}
          condition={closing}
          onClose={() => {
            setClosing(null);
          }}
          onDone={() => {
            setClosing(null);
            onDone(`Marked as met for ${closing.design.name}.`);
          }}
        />
      )}
    </section>
  );
}

/** Asks what showed it was met. The signed record stays as it was. */
function Met({
  api,
  condition: { decisionId, n, text },
  onClose,
  onDone,
}: {
  api: DecisionsApi;
  condition: ConditionRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const [proof, setProof] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.conditionDone(decisionId, n, proof.trim());
      onDone();
    } catch (caught) {
      setError(problem(caught));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Mark as met"
      onClose={onClose}
      actions={
        <>
          <Button disabled={busy || !proof.trim()} onClick={() => void send()}>
            Mark as met
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p>{text}</p>
      <Field
        label="What showed it was done"
        hint="It's kept beside the signed record, in your name. It can't be changed later."
      >
        <Textarea
          rows={3}
          maxLength={2000}
          data-autofocus
          value={proof}
          onChange={(event) => {
            setProof(event.target.value);
          }}
        />
      </Field>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}
