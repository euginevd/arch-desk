import {
  Badge,
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Select,
  Textarea,
} from "@arch-desk/ui";
import { useState } from "react";
import type { Checkup, SystemsApi } from "../../api";
import { href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";

/** Shown when none is due yet, so the date is no surprise. */
const NEXT = 3;

/** A year from today, as a date box wants it. */
const inAYear = () => {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 1);
  return date.toISOString().slice(0, 10);
};

interface CheckupsProps {
  api: SystemsApi;
  list: readonly Checkup[];
  onDone: (says: string) => void;
}

/** Signed decisions to look at again: does each one still hold? The nearest date is first. */
export function Checkups({ api, list, onDone }: CheckupsProps) {
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<Checkup | null>(null);
  if (!list.length) return null;
  const now = list.filter((each) => each.state !== "later");
  const shown = all ? list : now.length ? now : list.slice(0, NEXT);
  return (
    <section className="dec-open" aria-labelledby="checkups">
      <div className="dec-head">
        <h2 id="checkups">Decisions to check again</h2>
        {now.length > 0 && <span className="list-count">{now.length}</span>}
        {(all || list.length > shown.length) && (
          <LinkButton
            className="small"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? "Show fewer" : `Show all ${String(list.length)}`}
          </LinkButton>
        )}
      </div>
      <div className="table-card">
        <table className="rows-table exceptions" aria-labelledby="checkups">
          <thead>
            <tr>
              <th scope="col">Decision</th>
              <th scope="col">Last checked</th>
              <th scope="col">Check on</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((each) => (
              <tr key={each.decisionId}>
                <th scope="row">
                  <a className="row-link" href={href("decisions", each.decisionId)}>
                    {each.design.name}
                  </a>
                  <small>
                    {each.decisionId} · {each.team} · signed by {each.signedBy},{" "}
                    {day(each.signedAt)}
                  </small>
                </th>
                <td data-label="Last checked">
                  {each.last ? (
                    <>
                      {each.last.holds ? "Still holds" : "Needs changing"}
                      <small>
                        {each.last.by}, {day(each.last.at)}: {each.last.note}
                      </small>
                    </>
                  ) : (
                    <span className="muted">Not yet</span>
                  )}
                </td>
                <td data-label="Check on">{day(each.dueOn)}</td>
                <td>
                  <span className="condition-end">
                    {each.state !== "later" && (
                      <Badge tone={each.state === "due" ? "warn" : "info"}>
                        {each.state === "due" ? "Due now" : "Within a month"}
                      </Badge>
                    )}
                    <Button
                      variant="secondary"
                      small
                      aria-label={`Check ${each.design.name} again`}
                      onClick={() => {
                        setOpened(each);
                      }}
                    >
                      Check it
                    </Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {opened && (
        <Again
          key={opened.decisionId}
          {...{ api, onDone }}
          checkup={opened}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </section>
  );
}

function Again({
  api,
  checkup: { decisionId, design },
  onClose,
  onDone,
}: Omit<CheckupsProps, "list"> & { checkup: Checkup; onClose: () => void }) {
  const [holds, setHolds] = useState(true);
  const [note, setNote] = useState("");
  const [nextOn, setNextOn] = useState(inAYear);
  const { busy, error, run } = useChange();
  return (
    <Dialog title={`Does ${decisionId} still hold?`} onClose={onClose}>
      <form
        className="miss-form"
        aria-label="Checking a decision again"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api.checkAgain(decisionId, { holds, note: note.trim(), nextOn });
            onClose();
            onDone(holds ? `${decisionId} still holds` : `${decisionId} needs changing`);
          });
        }}
      >
        <p>
          The signed record of <a href={href("designs", design.id)}>{design.name}</a> stays as it
          is. If it needs changing, ask its team for a new version of the design.
        </p>
        <Field label="Your answer">
          <Select
            value={holds ? "yes" : "no"}
            onChange={(event) => {
              setHolds(event.target.value === "yes");
            }}
          >
            <option value="yes">It still holds</option>
            <option value="no">It needs changing</option>
          </Select>
        </Field>
        <Field label={holds ? "Why does it still hold?" : "What has to change?"}>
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
        <Field label="Check it again on">
          <Input
            type="date"
            required
            value={nextOn}
            onChange={(event) => {
              setNextOn(event.target.value);
            }}
          />
        </Field>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <div className="actions">
          <Button type="submit" disabled={busy}>
            Save
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
