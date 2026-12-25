import { Badge, Button, Dialog, ErrorNotice, Field, LinkButton, Textarea } from "@arch-desk/ui";
import { useState } from "react";
import type { ConditionRow, DecisionsApi } from "../../api";
import { href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { dueIn, EvidenceList, proofOf, toReview } from "./Evidence";
import { OwnerPicker } from "./OwnerPicker";

/** What the button beside one does next. */
const ask = (condition: ConditionRow) =>
  toReview(condition) ? "Review evidence" : condition.accountable ? "View" : "Assign owner";

function Proof({ condition }: { condition: ConditionRow }) {
  const proof = proofOf(condition);
  return proof && <Badge tone={proof.tone}>{proof.says}</Badge>;
}

interface ConditionsProps {
  api: DecisionsApi;
  list: readonly ConditionRow[];
  /** Whether this person can name an owner, and confirm one was met. */
  closes: boolean;
  onDone: (says: string) => void;
}

const keyOf = ({ decisionId, n }: ConditionRow) => `${decisionId} ${String(n)}`;

/** What designs were signed on the promise of. The nearest date is first. */
export function Conditions({ api, list, closes, onDone }: ConditionsProps) {
  const [met, setMet] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const reviewing = list.find((each) => keyOf(each) === opened && !each.done);
  const open = list.filter((each) => !each.done);
  const done = list.filter((each) => each.done);
  const shown = met ? [...open, ...done] : open;
  if (!list.length) return null;
  return (
    <section className="dec-open" aria-labelledby="conditions">
      <div className="dec-head">
        <h2 id="conditions">Outstanding approval conditions</h2>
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
        <small className="not-connected" title="Conditions are tracked here, not in Jira">
          <i aria-hidden="true" />
          Jira not connected
        </small>
      </div>
      {shown.length ? (
        <div className="table-card">
          <table className="rows-table conditions-table" aria-labelledby="conditions">
            <thead>
              <tr>
                <th scope="col">Condition</th>
                <th scope="col">Accountable owner</th>
                <th scope="col">Due</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((each) => (
                <tr key={keyOf(each)}>
                  <th scope="row">
                    <a className="row-link" href={href("decisions", each.decisionId)}>
                      {each.text}
                    </a>
                    <small>
                      {each.decisionId} · {each.design.name} · {each.team}
                    </small>
                    {each.done && (
                      <small>
                        Met {day(each.done.at)}, confirmed by {each.done.by}: {each.done.proof}
                      </small>
                    )}
                  </th>
                  <td>
                    {each.accountable?.name ?? <span className="muted">Not assigned</span>}
                    {each.accountable?.name !== each.owner && <small>{each.owner}</small>}
                  </td>
                  <td data-label="Due">{day(each.dueOn)}</td>
                  <td>
                    <span className="condition-end">
                      <span className="dec-badges">
                        <Badge tone={dueIn(each).tone}>{dueIn(each).says}</Badge>
                        <Proof condition={each} />
                      </span>
                      {!each.done && closes && (
                        <Button
                          variant="secondary"
                          small
                          aria-label={`${ask(each)}: ${each.text}`}
                          onClick={() => {
                            setOpened(keyOf(each));
                          }}
                        >
                          {ask(each)}
                        </Button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small">Every condition has been met.</p>
      )}
      {reviewing && (
        <Review
          api={api}
          condition={reviewing}
          onClose={() => {
            setOpened(null);
          }}
          onChanged={(says, stay = false) => {
            if (!stay) setOpened(null);
            onDone(says);
          }}
        />
      )}
    </section>
  );
}

interface ReviewProps {
  api: DecisionsApi;
  condition: ConditionRow;
  onClose: () => void;
  /** Something was saved, in words. `stay` keeps this open. */
  onChanged: (says: string, stay?: boolean) => void;
}

/**
 * Who answers for it, the evidence, and a reviewer's answer to that. It closes only with a named
 * owner and evidence someone else gave. The signed record stays as it was.
 */
function Review({ api, condition, onClose, onChanged }: ReviewProps) {
  const { decisionId, n, text, owner, accountable, evidence, design, team, dueOn } = condition;
  const [note, setNote] = useState("");
  const { busy, error, run } = useChange();
  const ready = toReview(condition);
  const answer = async (work: Promise<unknown>, says: string) => {
    if (await run(() => work)) onChanged(says);
  };
  return (
    <Dialog
      title={ready ? "Review evidence" : "Approval condition"}
      onClose={onClose}
      actions={
        <>
          {ready && (
            <>
              <Button
                disabled={busy || !note.trim() || !accountable}
                onClick={() =>
                  void answer(
                    api.conditionDone(decisionId, n, note.trim()),
                    `Condition met for ${design.name}, confirmed in your name.`,
                  )
                }
              >
                Confirm it&apos;s met
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !note.trim()}
                onClick={() =>
                  void answer(
                    api.askForMore(decisionId, n, note.trim()),
                    `${team} has been asked for more evidence.`,
                  )
                }
              >
                Ask for more
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={onClose}>
            {ready ? "Cancel" : "Close"}
          </Button>
        </>
      }
    >
      <p>{text}</p>
      <p className="muted small">
        {decisionId} · {design.name} · Due {day(dueOn)}
      </p>
      <OwnerPicker
        key={accountable?.id}
        api={api}
        label="Accountable owner"
        hint={`The person who answers for it. The signed record says ${owner}.`}
        owner={accountable}
        onPick={async (person) => {
          await api.ownCondition(decisionId, n, person);
          onChanged("Owner assigned.", true);
        }}
      />
      {evidence.length > 0 ? (
        <EvidenceList said={evidence} />
      ) : (
        <p className="muted">No evidence yet. {team} adds it on the design&apos;s page.</p>
      )}
      {ready && (
        <Field
          label="What you checked, or what's missing"
          hint={
            accountable
              ? "It's kept beside the signed record, in your name. It can't be changed later."
              : "Assign an owner before you confirm it."
          }
        >
          <Textarea
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </Field>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}
