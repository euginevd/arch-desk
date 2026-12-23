import { Badge, Button, Drawer, ErrorNotice, Field, LevelBadge, Textarea } from "@arch-desk/ui";
import { useState } from "react";
import type { DecisionsApi, Exception } from "../../api";
import { href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { DaysLeft } from "./words";

interface ExceptionDrawerProps {
  api: DecisionsApi;
  exception: Exception;
  /** What this person can do here. Risk and audit only reads. */
  can: { ask: boolean; extend: boolean };
  onClose: () => void;
  /** It worked, in words. The list is out of date now. */
  onChanged: (says: string) => void;
}

/** One exception: what was accepted and why, then ask for the fix or extend it. */
export function ExceptionDrawer({ api, exception, can, onClose, onChanged }: ExceptionDrawerProps) {
  const [doing, setDoing] = useState<"ask" | "extend" | null>(null);
  const [words, setWords] = useState("");
  const { busy, error, run, setError } = useChange();
  const { id, title, rule, designName, team, reason, acceptedBy, endsOn, fixAsked } = exception;
  const live = exception.state !== "closed";
  const ask = can.ask && live && !fixAsked;
  const extend = can.extend && live;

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
      } else {
        const next = await api.extend(id, words.trim());
        onChanged(`Extended to ${day(next.endsOn)}, as ${next.id}.`);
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
            <code>{rule}</code>, finding {exception.findingId}
          </dd>
          <dt>Why</dt>
          <dd>{reason}</dd>
          <dt>Approved by</dt>
          <dd>
            {acceptedBy.name}, {day(exception.acceptedAt)}
          </dd>
          <dt>{exception.daysLeft < 0 ? "Expired" : "Expires"}</dt>
          <dd>{day(endsOn)}</dd>
          <dt>Record</dt>
          <dd>
            {id}
            {exception.extends && `, which extended ${exception.extends}`}, on{" "}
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
        </dl>
        {(ask || extend) && !doing && (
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
                  onClick={() => {
                    start("extend");
                  }}
                >
                  Extend by 30 days
                </Button>
              )}
            </div>
            {extend && (
              <p className="muted small dec-note">Extending it makes a new record in your name.</p>
            )}
          </>
        )}
        {doing && (
          <form
            className="dec-form"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <Field
              key={doing}
              label={doing === "ask" ? "A note for the project team" : "Why it needs longer"}
              hint={
                doing === "ask"
                  ? "You can leave this empty. They see the request on their Home."
                  : "This goes on the new record."
              }
            >
              <Textarea
                rows={4}
                maxLength={doing === "ask" ? 1000 : 4000}
                required={doing === "extend"}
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
              <Button type="submit" disabled={busy || (doing === "extend" && !words.trim())}>
                {busy ? "Saving…" : doing === "ask" ? "Ask for the fix" : "Extend by 30 days"}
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
