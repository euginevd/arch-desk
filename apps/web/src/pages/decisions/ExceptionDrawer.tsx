import { Badge, Button, Drawer, ErrorNotice, Field, LevelBadge, Textarea } from "@arch-desk/ui";
import { useState } from "react";
import type { DecisionsApi, Exception } from "../../api";
import { href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { OwnerPicker } from "./OwnerPicker";
import { RuleLink } from "./RuleLink";
import { DaysLeft } from "./words";

interface ExceptionDrawerProps {
  api: DecisionsApi;
  exception: Exception;
  /** What this person can do here. Risk and audit only reads. */
  can: { ask: boolean; extend: boolean; close: boolean; readRules: boolean };
  onClose: () => void;
  /** It worked, in words. The list is out of date now. `stay` keeps this open. */
  onChanged: (says: string, stay?: boolean) => void;
}

const DOING = {
  ask: {
    label: "A note for the solution architect",
    hint: "You can leave this empty. They see the request on their Home.",
    button: "Ask for the fix",
    most: 1000,
  },
  extend: {
    label: "Why it needs longer",
    hint: "This goes on the new record.",
    button: "Renew by 30 days",
    most: 4000,
  },
  close: {
    label: "What shows the gap is gone",
    hint: "It's kept beside the signed record, in your name. A closed exception can't be reopened.",
    button: "Close the exception",
    most: 2000,
  },
} as const;

/**
 * One exception: what was accepted and why, and who answers for the risk. Then it's fixed, renewed
 * or closed.
 */
export function ExceptionDrawer({ api, exception, can, onClose, onChanged }: ExceptionDrawerProps) {
  const [doing, setDoing] = useState<keyof typeof DOING | null>(null);
  const [words, setWords] = useState("");
  const { busy, error, run, setError } = useChange();
  const {
    id,
    title,
    rule,
    designName,
    team,
    reason,
    acceptedBy,
    endsOn,
    fixAsked,
    riskOwner,
    closed,
  } = exception;
  const live = exception.state !== "closed";
  const ask = can.ask && live && !fixAsked;
  const extend = can.extend && live;
  const close = can.close && live;
  const form = doing && DOING[doing];

  const start = (next: typeof doing) => {
    setDoing(next);
    setWords("");
    setError(null);
  };
  const send = () =>
    run(async () => {
      if (doing === "ask") {
        await api.askForFix(id, words.trim());
        onChanged(`${team.name} has been asked for the fix.`);
      } else if (doing === "close") {
        await api.closeException(id, words.trim());
        onChanged(`${id} is closed.`);
      } else {
        const next = await api.extend(id, words.trim());
        onChanged(`Renewed to ${day(next.endsOn)}, as ${next.id}.`);
      }
    });

  return (
    <Drawer title="Exception" onClose={onClose}>
      <div className="dec-record">
        <div className="dec-badges">
          <DaysLeft exception={exception} />
          <LevelBadge level={exception.level} />
          {fixAsked && <Badge tone="info">Fix asked for</Badge>}
        </div>
        <h2>{title}</h2>
        <dl className="dec-facts">
          <dt>Design</dt>
          <dd>{designName}</dd>
          <dt>Project team</dt>
          <dd>{team.name}</dd>
          <dt>Standard</dt>
          <dd>
            <RuleLink rule={rule} opens={can.readRules} />, finding {exception.findingId}
          </dd>
          <dt>Why</dt>
          <dd>{reason}</dd>
          <dt>Approved by</dt>
          <dd>
            {acceptedBy.name}, {day(exception.acceptedAt)}
          </dd>
          <dt>Risk owner</dt>
          <dd>{riskOwner?.name ?? <span className="muted">Not assigned</span>}</dd>
          <dt>{exception.daysLeft < 0 ? "Expired" : "Expires"}</dt>
          <dd>{day(endsOn)}</dd>
          <dt>Record</dt>
          <dd>
            {id}
            {exception.extends && `, which renewed ${exception.extends}`}, on{" "}
            <a href={href("decisions", exception.decisionId)}>{exception.decisionId}</a>
          </dd>
          {fixAsked && (
            <>
              <dt>Fix asked for</dt>
              <dd>
                {fixAsked.by}, {day(fixAsked.at)}
                {fixAsked.note && <small>{fixAsked.note}</small>}
              </dd>
            </>
          )}
          {closed && (
            <>
              <dt>Closed by</dt>
              <dd>
                {closed.by}, {day(closed.at)}
                <small>{closed.reason}</small>
              </dd>
            </>
          )}
        </dl>
        {close && !doing && (
          <OwnerPicker
            key={riskOwner?.id}
            api={api}
            label="Accountable risk owner"
            hint={`Answers for the risk while it stands. ${acceptedBy.name} approved it, so it has to be someone else.`}
            owner={riskOwner}
            except={acceptedBy.id}
            onPick={async (person) => {
              await api.ownException(id, person);
              onChanged("Risk owner assigned.", true);
            }}
          />
        )}
        {(ask || extend || close) && !doing && (
          <>
            <div className="actions">
              {ask && (
                <Button
                  onClick={() => {
                    start("ask");
                  }}
                >
                  Ask for the fix
                </Button>
              )}
              {extend && (
                <Button
                  variant="secondary"
                  disabled={!riskOwner}
                  onClick={() => {
                    start("extend");
                  }}
                >
                  Renew by 30 days
                </Button>
              )}
              {close && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    start("close");
                  }}
                >
                  Close it
                </Button>
              )}
            </div>
            {extend && (
              <p className="muted small dec-note">
                {riskOwner
                  ? "Renewing it makes a new record in your name."
                  : "It can be renewed once someone owns the risk."}
              </p>
            )}
          </>
        )}
        {form && (
          <form
            className="dec-form"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <Field key={doing} label={form.label} hint={form.hint}>
              <Textarea
                rows={4}
                maxLength={form.most}
                required={doing !== "ask"}
                value={words}
                // They just asked for this box, so typing starts in it.
                ref={(box) => {
                  if (box && document.activeElement === document.body) box.focus();
                }}
                onChange={(event) => {
                  setWords(event.target.value);
                }}
              />
            </Field>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <div className="actions">
              <Button type="submit" disabled={busy || (doing !== "ask" && !words.trim())}>
                {busy ? "Saving…" : form.button}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  start(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </Drawer>
  );
}
