import { Badge, Button, ErrorNotice, Field, Input, LinkButton, Panel, Select } from "@arch-desk/ui";
import { type SubmitEvent, type ReactNode, useState } from "react";
import type {
  BuildCondition,
  BuildMust,
  DeliveryChange,
  RequestsApi,
  WorkRequest,
} from "../../api";
import { useChange } from "../../use-loaded";
import { day } from "../../when";

interface Props {
  api: RequestsApi;
  request: WorkRequest;
  onChange: (request: WorkRequest) => void;
  /** This person is a reviewer, so they confirm what the delivery lead shows. */
  confirms: boolean;
}

/**
 * What a signed design turns into: its conditions, what it must do with the test for each, and
 * anything that changed on the way. Everyone sees the same page, and each fills in their own part.
 */
export function Build({ api, request, onChange, confirms }: Props) {
  const { busy, error, run } = useChange();
  const { id, delivery } = request;
  const build = delivery?.build;
  if (!delivery || !build) return null;
  const act = (work: () => Promise<WorkRequest>) =>
    run(async () => {
      onChange(await work());
    });
  const live = delivery.liveAt !== null;
  const leads = delivery.leads && !live;
  const retires = request.kind === "retire";
  return (
    <Panel
      title={retires ? "The switch-off" : "The build"}
      note={
        delivery.liveAt
          ? request.retiredOn
            ? `Live from ${day(delivery.liveAt)}, switched off on ${day(request.retiredOn)}`
            : `${retires ? "Switched off on" : "Live since"} ${day(delivery.liveAt)}`
          : undefined
      }
      as="article"
      className="build"
    >
      {!live && delivery.lead && delivery.left.length > 0 && (
        <div>
          <b>{retires ? "Before it can be switched off" : "Before it can go live"}</b>
          <ul className="case-needs">
            {delivery.left.map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        </div>
      )}
      <section className="request-part">
        <h3>Conditions</h3>
        {build.conditions.length ? (
          <ul>
            {build.conditions.map((each) => (
              <Condition
                key={each.n}
                condition={each}
                busy={busy}
                onShow={leads ? (note) => act(() => api.showMet(id, each, note)) : undefined}
                onConfirm={
                  confirms && !live
                    ? (proof) => act(() => api.confirmMet(id, each, proof))
                    : undefined
                }
              />
            ))}
          </ul>
        ) : (
          <p className="muted">It was approved without any.</p>
        )}
      </section>
      <section className="request-part">
        <h3>What it must do</h3>
        <ol>
          {build.musts.map((each) => (
            <Must
              key={each.n}
              must={each}
              busy={busy}
              sections={delivery.links ? (delivery.design?.sections ?? []) : []}
              onSection={(section) => {
                void act(() => api.linkMust(id, each.n, { section }));
              }}
              onTest={
                leads
                  ? (test, passed) => act(() => api.linkMust(id, each.n, { test, passed }))
                  : undefined
              }
            />
          ))}
        </ol>
      </section>
      <section className="request-part">
        <h3>What changed</h3>
        {build.changes.length > 0 && (
          <ul>
            {build.changes.map((each) => (
              <Change
                key={each.id}
                change={each}
                busy={busy}
                onAnswer={
                  delivery.answers && !live
                    ? (covered, answer) =>
                        act(() => api.answerChange(id, each.id, { covered, answer }))
                    : undefined
                }
              />
            ))}
          </ul>
        )}
        {leads && build.changes.every(({ answer }) => answer) ? (
          <Say
            label="Something isn't as it was signed?"
            hint={`${request.architect ?? "The architect"} and the security reviewer are told, and it can't go live until one of them answers.`}
            button="This changed"
            busy={busy}
            onSay={(words) => act(() => api.raiseChange(id, words))}
          />
        ) : (
          !build.changes.length && (
            <p className="muted">Nothing. It&apos;s built as it was signed.</p>
          )
        )}
      </section>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Panel>
  );
}

/** One line to type, and its button. */
function Say({
  label,
  hint,
  button,
  busy,
  onSay,
  more,
}: {
  label: string;
  hint?: string;
  button: string;
  busy: boolean;
  /** Whether it was saved. */
  onSay: (words: string) => Promise<boolean>;
  more?: (words: string) => ReactNode;
}) {
  const [words, setWords] = useState("");
  const say = (event: SubmitEvent) => {
    event.preventDefault();
    void onSay(words.trim()).then((saved) => {
      if (saved) setWords("");
    });
  };
  return (
    <form className="build-say" onSubmit={say}>
      <Field label={label} hint={hint}>
        <Input
          maxLength={1000}
          value={words}
          onChange={({ target }) => {
            setWords(target.value);
          }}
        />
      </Field>
      <div className="request-act">
        <Button type="submit" variant="secondary" disabled={busy || !words.trim()}>
          {button}
        </Button>
        {more?.(words.trim())}
      </div>
    </form>
  );
}

function Condition({
  condition,
  busy,
  onShow,
  onConfirm,
}: {
  condition: BuildCondition;
  busy: boolean;
  onShow?: (note: string) => Promise<boolean>;
  onConfirm?: (proof: string) => Promise<boolean>;
}) {
  const { text, dueOn, state, evidence, done } = condition;
  const last = evidence.at(-1);
  const shown = last?.kind === "evidence";
  return (
    <li>
      <b>{text}</b>{" "}
      <Badge
        tone={done ? "good" : shown ? "info" : state === "late" && onShow ? "warn" : "neutral"}
      >
        {done ? "Confirmed" : shown ? "Shown" : state === "late" ? "Late" : "To show"}
      </Badge>
      <small>
        {done ? `${done.by} confirmed it on ${day(done.at)}` : `Due ${day(dueOn)}`}
        {!done && condition.accountable && `, ${condition.accountable.name} answers for it`}
      </small>
      {last && (
        <p>
          {last.kind === "more" ? `${last.by} asked for more: ` : `${last.by}: `}
          {last.note}
        </p>
      )}
      {onShow && !done && !shown && (
        <Say label="What shows it's met?" button="Add it" busy={busy} onSay={onShow} />
      )}
      {onConfirm && shown && !done && (
        <Say label="What did you check?" button="Confirm it's met" busy={busy} onSay={onConfirm} />
      )}
    </li>
  );
}

/** One must-have: where the design meets it, and the test that shows it. */
function Must({
  must,
  sections,
  busy,
  onSection,
  onTest,
}: {
  must: BuildMust;
  /** The design's headings, for its architect to pick from. */
  sections: readonly string[];
  busy: boolean;
  onSection: (section: string) => void;
  onTest?: (test: string, passed: boolean) => Promise<boolean>;
}) {
  const { text, section, test, passed } = must;
  const [again, setAgain] = useState(false);
  return (
    <li>
      <b>{text}</b>{" "}
      {passed !== null && (
        <Badge tone={passed ? "good" : "neutral"}>{passed ? "Passed" : "Not passed yet"}</Badge>
      )}
      {sections.length > 0 ? (
        <Field label="Where the design does this">
          <Select
            value={section ?? ""}
            disabled={busy}
            onChange={({ target }) => {
              if (target.value) onSection(target.value);
            }}
          >
            <option value="">Pick a section</option>
            {[...new Set([...(section ? [section] : []), ...sections])].map((each) => (
              <option key={each} value={each}>
                {each}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        section && <small>In the design: {section}</small>
      )}
      {test && <p>Test: {test}</p>}
      {onTest &&
        (test && passed && !again ? (
          <LinkButton
            onClick={() => {
              setAgain(true);
            }}
          >
            Change the test
          </LinkButton>
        ) : (
          <Say
            label={
              test ? "What did the test show this time?" : "What test shows it, and where is it?"
            }
            button="It passed"
            busy={busy}
            onSay={async (words) => {
              const saved = await onTest(words, true);
              if (saved) setAgain(false);
              return saved;
            }}
            more={(words) => (
              <LinkButton
                disabled={busy || !words}
                onClick={() => {
                  void onTest(words, false);
                }}
              >
                It didn&apos;t
              </LinkButton>
            )}
          />
        ))}
    </li>
  );
}

function Change({
  change: { words, by, at, answer },
  busy,
  onAnswer,
}: {
  change: DeliveryChange;
  busy: boolean;
  onAnswer?: (covered: boolean, answer: string) => Promise<boolean>;
}) {
  return (
    <li>
      <b>{words}</b>{" "}
      <Badge tone={answer ? (answer.covered ? "good" : "neutral") : onAnswer ? "warn" : "info"}>
        {answer
          ? answer.covered
            ? "Still covered"
            : "Needs a new version"
          : "Waiting for an answer"}
      </Badge>
      <small>
        {by}, {day(at)}
      </small>
      {answer && (
        <p>
          {answer.by}: {answer.words}
        </p>
      )}
      {onAnswer && !answer && (
        <Say
          label="Does the signed design still cover it, and why?"
          button="Yes, it's covered"
          busy={busy}
          onSay={(said) => onAnswer(true, said)}
          more={(said) => (
            <LinkButton
              disabled={busy || !said}
              onClick={() => {
                void onAnswer(false, said);
              }}
            >
              No, it needs a new version
            </LinkButton>
          )}
        />
      )}
    </li>
  );
}
