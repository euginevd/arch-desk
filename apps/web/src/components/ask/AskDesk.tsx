import {
  AssistantMark,
  Button,
  Drawer,
  ErrorNotice,
  IconButton,
  LinkButton,
  Loading,
  Notice,
  Textarea,
} from "@arch-desk/ui";
import { CheckCircle2, CircleAlert, CircleSlash, Plus, Search, Send, Square } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { DeskAction, DeskAnswer, DeskTurn } from "../../api";
import type { DeskState } from "./use-desk";
import "./ask-desk.css";

const LIMIT = 2000;
/** Below this the panel covers the page, so following a source has to close it. */
const NARROW = 700;

/** Opens and closes the panel, from the top bar of every page. */
export function AskDeskButton({ desk }: { desk: DeskState }) {
  return (
    <button
      type="button"
      className="ask-pill"
      // A phone hides the words, so the name can't come from them.
      aria-label="Ask the desk AI"
      aria-expanded={desk.open}
      onClick={desk.open ? desk.close : desk.show}
    >
      <AssistantMark size={22} />
      <span className="ask-pill-label">Ask the desk</span>
      <span className="ask-tag">AI</span>
    </button>
  );
}

interface AskDeskProps {
  desk: DeskState;
  /** The signed-in person's name, for the button that signs. */
  name: string;
  /** Questions worth asking on this page. */
  starters: readonly string[];
}

/**
 * Ask the desk (docs/experience.md 2.6): a panel beside the page that answers as the signed-in
 * person. Each thing it looks up shows as a card, and anything that signs or sends waits on a card
 * until they confirm it.
 */
export function AskDesk({ desk, name, starters }: AskDeskProps) {
  const { turns, sending, working, waiting, card, busy, start } = desk;
  const composer = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const id = useId();
  const fresh = !turns.length && sending === null;
  const shut = start !== null && !start.asking.open;
  const locked = working || busy || card !== null;

  // Keeps the newest line in view as steps, answers and cards arrive.
  const seen = `${String(turns.length)} ${sending ?? ""} ${String(turns.at(-1)?.steps.length)} ${String(turns.at(-1)?.status)} ${String(turns.at(-1)?.action)} ${desk.error ?? ""}`;
  useEffect(() => {
    if (!fresh && typeof end.current?.scrollIntoView === "function") {
      end.current.scrollIntoView({ block: "end" });
    }
  }, [seen, fresh]);

  // A pressed chip or card goes away and takes the focus with it, so it comes back to the box.
  const refocus = () => {
    setTimeout(() => composer.current?.focus(), 0);
  };
  const ask = (question: string) => {
    if (locked || shut) return;
    desk.ask(question);
    refocus();
  };
  const followed = () => {
    if (window.innerWidth < NARROW) desk.close();
  };

  return (
    <Drawer
      modal={false}
      title="Ask the desk"
      mark={<AssistantMark size={22} />}
      onClose={desk.close}
      actions={
        <IconButton
          label="New conversation"
          onClick={() => {
            desk.startOver();
            refocus();
          }}
        >
          <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      }
      footer={
        <>
          <form
            className="ask-form"
            onSubmit={(event) => {
              event.preventDefault();
              ask(desk.text);
            }}
          >
            <label htmlFor={id} className="visually-hidden">
              Your question
            </label>
            {/* Read-only while it works, not disabled: a disabled box would drop the focus. */}
            <textarea
              ref={composer}
              id={id}
              rows={2}
              data-autofocus
              maxLength={LIMIT}
              value={desk.text}
              readOnly={locked || shut}
              placeholder={card ? "Confirm or cancel the card first" : "Ask anything…"}
              onChange={(event) => {
                desk.setText(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
                  return;
                }
                event.preventDefault();
                ask(desk.text);
              }}
            />
            {waiting ? (
              <button
                type="button"
                className="ask-send"
                aria-label="Stop"
                title="Stop"
                disabled={busy}
                onClick={() => {
                  desk.stop();
                  refocus();
                }}
              >
                <Square size={14} strokeWidth={2} fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                className="ask-send"
                aria-label="Ask"
                disabled={locked || shut || !desk.text.trim()}
              >
                <Send size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </form>
          <p className="ask-foot">
            <AssistantMark size={14} /> AI powered · shows its sources · a named architect signs
          </p>
        </>
      }
    >
      <div className="ask-body" aria-live="polite">
        {shut && <Notice tone="warn">{start.asking.says}</Notice>}
        {fresh && (
          <div className="ask-hero">
            <AssistantMark size={64} />
            <h3>Ask the desk anything</h3>
            <p>
              Ask about a design, a finding, a rule or a decision. It works with your access, and
              nothing is signed or sent until you confirm.
            </p>
            <ul className="ask-chips">
              {starters.map((each) => (
                <li key={each}>
                  <button
                    type="button"
                    disabled={locked || shut}
                    onClick={() => {
                      ask(each);
                    }}
                  >
                    {each}
                  </button>
                </li>
              ))}
            </ul>
            {!start && !desk.startError && <Loading>Getting your earlier questions…</Loading>}
            {desk.startError && <ErrorNotice>{desk.startError}</ErrorNotice>}
            {start && start.past.length > 0 && (
              <>
                <h3>Earlier</h3>
                <ul className="ask-past">
                  {start.past.map((each) => (
                    <li key={each.id}>
                      <LinkButton
                        disabled={busy}
                        onClick={() => {
                          desk.reopen(each.id);
                          refocus();
                        }}
                      >
                        {each.title}
                      </LinkButton>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {turns.map((turn, i) => (
          <Turn
            key={turn.id}
            turn={turn}
            onFollow={followed}
            onNext={i === turns.length - 1 && !locked && !shut ? ask : undefined}
          />
        ))}
        {card?.answer?.action && (
          <ConfirmCard
            key={card.id}
            action={card.answer.action}
            name={name}
            busy={busy}
            onConfirm={(words) => {
              if (card.answer?.action) {
                void desk.confirm(card, card.answer.action, words).then(refocus);
              }
            }}
            onCancel={() => {
              desk.cancel(card);
              refocus();
            }}
          />
        )}
        {sending !== null && <p className="ask-bubble mine">{sending}</p>}
        {working && (
          <p className="ask-working" role="status">
            <AssistantMark size={16} working /> Working on it…
          </p>
        )}
        {desk.error && <ErrorNotice>{desk.error}</ErrorNotice>}
        {!working && !card && turns.length > 0 && <TurnLine turn={turns.at(-1)} />}
        <div ref={end} />
      </div>
    </Drawer>
  );
}

/** Answers mark what matters with **asterisks**. Those words show in bold, and everything else
    stays plain text, so nothing in an answer is ever read as markup. */
export function emphasised(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*\n]+\*\*)/)
    .map((part, i) =>
      part.length > 4 && part.startsWith("**") && part.endsWith("**") ? (
        <strong key={String(i)}>{part.slice(2, -2)}</strong>
      ) : (
        part
      ),
    );
}

/** What the last answer took: "3 steps · 4.2 s". */
export function turnLine({ steps, seconds }: Pick<DeskTurn, "steps" | "seconds">): string {
  const n = steps.length;
  const took = seconds === null ? "" : ` · ${seconds.toFixed(1)} s`;
  return `${String(n)} ${n === 1 ? "step" : "steps"}${took}`;
}

function TurnLine({ turn }: { turn: DeskTurn | undefined }) {
  return turn?.status === "answered" ? <p className="ask-took">{turnLine(turn)}</p> : null;
}

function Step({
  icon: Icon = Search,
  tone,
  title,
  detail,
}: {
  icon?: typeof Search;
  tone?: "done" | "bad";
  title: string;
  detail?: string;
}) {
  return (
    <div className={tone ? `ask-step ${tone}` : "ask-step"}>
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>
        <strong>{title}</strong>
        {detail && <span className="muted"> · {detail}</span>}
      </span>
    </div>
  );
}

function Turn({
  turn,
  onNext,
  onFollow,
}: {
  turn: DeskTurn;
  onNext?: ((question: string) => void) | undefined;
  onFollow: () => void;
}) {
  const { answer } = turn;
  return (
    <>
      <p className="ask-bubble mine">{turn.question}</p>
      {turn.steps.map((step, i) => (
        <Step key={String(i)} {...step} />
      ))}
      {answer && <Answer answer={answer} onNext={onNext} onFollow={onFollow} />}
      {turn.status === "failed" && (
        <Step icon={CircleAlert} tone="bad" title={turn.problem ?? "No answer this time"} />
      )}
      {turn.status === "stopped" && (
        <Step icon={CircleSlash} title="Stopped" detail="ask again when you're ready" />
      )}
      {answer?.action && turn.action === "done" && (
        <Step icon={CheckCircle2} tone="done" {...doneWords(answer.action)} />
      )}
      {answer?.action && turn.action === "cancelled" && (
        <Step icon={CircleSlash} title="Cancelled" detail="nothing was changed" />
      )}
    </>
  );
}

function Answer({
  answer: { headline, points, sources, next },
  onNext,
  onFollow,
}: {
  answer: DeskAnswer;
  onNext: ((question: string) => void) | undefined;
  onFollow: () => void;
}) {
  return (
    <div className="ask-bubble">
      <p className="ask-headline">{emphasised(headline)}</p>
      {points.length > 0 && (
        <ul className="ask-points">
          {points.map((point, i) => {
            const source = sources[point.source - 1];
            return (
              <li key={String(i)}>
                {emphasised(point.text)}
                {source && (
                  <a
                    className="ask-cite"
                    href={source.href}
                    title={source.label}
                    onClick={onFollow}
                    aria-label={`Source ${String(point.source)}: ${source.label}`}
                  >
                    {point.source}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {sources.length > 0 && (
        <ol className="ask-sources" aria-label="Sources">
          {sources.map((source, i) => (
            <li key={String(i)}>
              {String(i + 1)} ·{" "}
              <a href={source.href} onClick={onFollow}>
                {source.label}
              </a>
            </li>
          ))}
        </ol>
      )}
      {next && onNext && (
        <p className="ask-next">
          <span>Next</span>
          <button
            type="button"
            onClick={() => {
              onNext(next);
            }}
          >
            {next}
          </button>
        </p>
      )}
    </div>
  );
}

const RESULT = { approve: "Approve", "approve-with-conditions": "Approve with conditions" };

/** What a card asks, what going ahead does, and who reads the words. */
function cardWords(action: DeskAction, name: string) {
  const system = action.design.name;
  switch (action.kind) {
    case "sign":
      return {
        title: `Sign ${system}?`,
        body: (
          <>
            This records <strong>{RESULT[action.result]}</strong> in your name and locks it.
          </>
        ),
        label: "Your reasons, kept in the signed record",
        button: `Sign as ${name}`,
      };
    case "send-back":
      return {
        title: `Send ${system} back?`,
        body: (
          <>
            This records <strong>Send back</strong> in your name. The project team changes the
            design and submits it again.
          </>
        ),
        label: "What the team will read",
        button: "Send it back",
      };
    case "ask-fix":
      return {
        title: `Ask ${action.team} for the fix?`,
        body: (
          <>
            This asks <strong>{action.team}</strong> to fix “{action.finding}” on {system} before
            its exception ends.
          </>
        ),
        label: "What the team will read",
        button: "Ask for the fix",
      };
  }
}

function doneWords(action: DeskAction): { title: string; detail: string } {
  switch (action.kind) {
    case "sign":
      return { title: "Signed", detail: `${action.design.name}, ${RESULT[action.result]}` };
    case "send-back":
      return { title: "Sent back", detail: action.design.name };
    case "ask-fix":
      return { title: "Asked for the fix", detail: `${action.team}, on ${action.design.name}` };
  }
}

function ConfirmCard({
  action,
  name,
  busy,
  onConfirm,
  onCancel,
}: {
  action: DeskAction;
  name: string;
  busy: boolean;
  onConfirm: (words: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [words, setWords] = useState(action.words);
  const text = cardWords(action, name);
  return (
    <section className="ask-confirm" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{text.title}</h3>
      <p>{text.body}</p>
      {action.kind === "sign" && action.conditions.length > 0 && (
        <ul aria-label="Conditions">
          {action.conditions.map((each, i) => (
            <li key={String(i)}>
              {each.text} <span className="muted">{`${each.owner}, by ${day(each.dueOn)}`}</span>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={`${id}-words`}>{text.label}</label>
      <Textarea
        id={`${id}-words`}
        rows={3}
        maxLength={1000}
        value={words}
        readOnly={busy}
        onChange={(event) => {
          setWords(event.target.value);
        }}
      />
      <div className="actions">
        <Button
          disabled={busy || !words.trim()}
          onClick={() => {
            onConfirm(words.trim());
          }}
        >
          {text.button}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

/** A date with no time, so no time zone can move it. */
const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
