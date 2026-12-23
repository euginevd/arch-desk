import {
  Badge,
  Button,
  Drawer,
  ErrorNotice,
  Field,
  Input,
  LevelBadge,
  LinkButton,
  Textarea,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type {
  FindingTriage,
  GoLiveFinding,
  GoLivePageBody,
  Proposal,
  ReviewBody,
  TestingApi,
} from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { useChange } from "../../use-loaded";
import { at, dateBox } from "../design/words";
import { Proof } from "./FindingCards";
import { levelOf, type May, proposalsFor, standingOf } from "./words";

interface FindingDrawerProps {
  api: TestingApi;
  page: GoLivePageBody;
  body: ReviewBody;
  finding: GoLiveFinding;
  may: May;
  onClose: () => void;
  onDone: (words: string) => Promise<void>;
}

/** One finding: the proof, the fix, and what this person does about it. */
export function FindingDrawer({
  api,
  page,
  body,
  finding,
  may,
  onClose,
  onDone,
}: FindingDrawerProps) {
  const { tone, says } = standingOf(finding, body);
  const { id, evidence, impact, retest } = finding;
  const review = body.review.id;
  const waits = body.review.status === "waiting_for_sign_off";
  const proposals = proposalsFor(id, body.proposals);
  const made = body.made.filter((each) => each.finding === id);
  const controls = body.working?.controls.filter((each) => each.findings.includes(id)) ?? [];
  const threat = body.working?.threats.find((each) => finding.threats.includes(each.id));
  return (
    <Drawer title="Test analyst" mark={<AgentIcon agent="test-analyst" />} onClose={onClose}>
      <div className="finding">
        <div className="chips">
          <LevelBadge level={levelOf(finding)} />
          <Badge tone={tone}>{says}</Badge>
          <span className="mono small muted">{id}</span>
        </div>
        <h2>{finding.title}</h2>
        {impact && <p>{impact}</p>}
        <dl className="kv">
          {evidence?.sent && (
            <>
              <dt>We asked</dt>
              <dd>{evidence.sent}</dd>
            </>
          )}
          <dt>Proof</dt>
          <dd className="evidence">
            <Proof finding={finding} />
            {evidence?.reply && <small>{finding.why}</small>}
          </dd>
          {threat?.from && (
            <>
              <dt>Design</dt>
              <dd>
                {threat.title} <span className="mono muted small">{threat.from}</span>
              </dd>
            </>
          )}
          {controls.length > 0 && (
            <>
              <dt>Controls</dt>
              <dd>
                {controls.map((each) => (
                  <small key={each.id}>
                    <a href={each.source} target="_blank" rel="noreferrer">
                      <span className="mono">{each.id}</span> {each.title}
                    </a>
                  </small>
                ))}
              </dd>
            </>
          )}
          {finding.reason && (
            <>
              <dt>Why</dt>
              <dd>
                {finding.reason}
                {finding.decidedBy && <small className="muted">{finding.decidedBy.name}</small>}
              </dd>
            </>
          )}
          {retest && (
            <>
              <dt>Test again</dt>
              <dd>
                {retest.why} <small className="muted">{at(retest.at)}</small>
              </dd>
            </>
          )}
        </dl>
        {may.run && waits && finding.status === "open" ? (
          <Triage
            finding={finding}
            owner={page.design.team.name}
            onDecide={async (triage) => {
              await api.triage(review, id, triage);
              await onDone(triage.status === "confirmed" ? "Confirmed" : "Saved");
            }}
          />
        ) : (
          proposals.length === 0 && (
            <p>
              <b>What to do</b> {finding.fix}
            </p>
          )
        )}
        {proposals.map((each) => (
          <Change
            key={each.id}
            proposal={each}
            onReject={
              may.run && waits && each.status === "proposed"
                ? async (reason) => {
                    await api.rejectFix(review, each.id, reason);
                    await onDone("Rejected. Ask for another");
                  }
                : undefined
            }
          />
        ))}
        {made.map((each) => (
          <div key={each.at} className="claim">
            <p>
              <b>{each.by.name} made the fix</b>, {at(each.at)}
            </p>
            <p>{each.note}</p>
          </div>
        ))}
        {may.fix && body.todo.make.includes(id) && (
          <Made
            onMade={async (note) => {
              await api.fixMade(review, id, note);
              await onDone("Thanks. The same test runs again next");
            }}
          />
        )}
      </div>
    </Drawer>
  );
}

const read = (form: HTMLFormElement, name: string) => {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value.trim() : "";
};

const CHOICES = [
  ["confirmed", "It's real. Have it fixed"],
  ["accepted_risk", "Accept the risk until a date"],
  ["false_positive", "It isn't a problem"],
] as const;

/** The architect's call on a new finding. */
function Triage({
  finding,
  owner,
  onDecide,
}: {
  finding: GoLiveFinding;
  owner: string;
  onDecide: (triage: FindingTriage) => Promise<void>;
}) {
  const [status, setStatus] = useState<(typeof CHOICES)[number][0]>("confirmed");
  const change = useChange();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = read(form, "reason");
    const who = read(form, "owner");
    void change.run(() =>
      onDecide(
        status === "confirmed"
          ? { status, fix: read(form, "fix"), owner: who }
          : status === "accepted_risk"
            ? { status, owner: who, expiresOn: read(form, "until"), reason }
            : { status, reason },
      ),
    );
  };
  return (
    <form className="finding-form" aria-label="Your call" onSubmit={submit}>
      <fieldset className="choices">
        <legend className="visually-hidden">Your call</legend>
        {CHOICES.map(([id, words]) => (
          <label key={id}>
            <input
              type="radio"
              name="status"
              checked={status === id}
              onChange={() => {
                setStatus(id);
              }}
            />
            {words}
          </label>
        ))}
      </fieldset>
      {status === "confirmed" && (
        <Field label="What to do">
          <Textarea name="fix" rows={3} required maxLength={1000} defaultValue={finding.fix} />
        </Field>
      )}
      {status !== "false_positive" && (
        <Field label="Who owns it">
          <Input name="owner" required maxLength={120} defaultValue={owner} />
        </Field>
      )}
      {status === "accepted_risk" && (
        <Field label="Until">
          <Input name="until" type="date" required min={dateBox(1)} defaultValue={dateBox(30)} />
        </Field>
      )}
      {status !== "confirmed" && (
        <Field label="Why">
          <Textarea name="reason" rows={2} required maxLength={500} />
        </Field>
      )}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Button type="submit" disabled={change.busy}>
        Save
      </Button>
    </form>
  );
}

/** A fix or a guardrail: what changes, and the change itself. */
function Change({
  proposal,
  onReject,
}: {
  proposal: Proposal;
  onReject?: ((reason: string) => Promise<void>) | undefined;
}) {
  const [rejecting, setRejecting] = useState(false);
  const change = useChange();
  const { kind, target, explanation, status } = proposal;
  return (
    <section className="gl-change" aria-label={kind === "fix" ? "The fix" : "The guardrail"}>
      <p className="gl-by">
        <AgentIcon agent="remediation-analyst" />
        {kind === "fix" ? "The fix" : "And a guardrail"}
        {status === "approved" && <Badge tone="good">Approved</Badge>}
      </p>
      <p>{explanation}</p>
      <details>
        <summary>
          See the change{kind === "fix" ? " to " : ""}
          {kind === "fix" && <span className="mono">{target}</span>}
        </summary>
        <pre className="gl-diff">
          {proposal.change.split("\n").map((line, i) => (
            <span
              key={i}
              className={line.startsWith("+") ? "add" : line.startsWith("-") ? "cut" : ""}
            >
              {line}
              {"\n"}
            </span>
          ))}
        </pre>
      </details>
      {onReject &&
        (rejecting ? (
          <form
            className="finding-form"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = read(event.currentTarget, "reason");
              void change.run(() => onReject(reason));
            }}
          >
            <Field label="Why not">
              <Textarea name="reason" rows={2} required maxLength={500} />
            </Field>
            {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
            <Button type="submit" variant="secondary" disabled={change.busy}>
              Reject it
            </Button>
          </form>
        ) : (
          <LinkButton
            className="small"
            onClick={() => {
              setRejecting(true);
            }}
          >
            Reject {kind === "fix" ? "this fix" : "this guardrail"}
          </LinkButton>
        ))}
    </section>
  );
}

/** The project team says it's done, and what it changed. */
function Made({ onMade }: { onMade: (note: string) => Promise<void> }) {
  const change = useChange();
  return (
    <form
      className="finding-form"
      aria-label="You made the fix"
      onSubmit={(event) => {
        event.preventDefault();
        const note = read(event.currentTarget, "note");
        void change.run(() => onMade(note));
      }}
    >
      <Field label="What you changed">
        <Textarea name="note" rows={3} required maxLength={1000} />
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Button type="submit" disabled={change.busy}>
        We made this fix
      </Button>
    </form>
  );
}
