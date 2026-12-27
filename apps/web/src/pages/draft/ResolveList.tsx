import { AssistantMark, Button, LevelBadge, LinkButton, Select, Textarea } from "@arch-desk/ui";
import { ArrowDown, Check, ChevronDown, Clock3, UserRound } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Draft, DraftsApi, Settle, ToResolve } from "../../api";
import { href } from "../../route";
import "./resolve.css";

interface ResolveListProps {
  draft: Draft;
  drafts: DraftsApi;
  busy: boolean;
  run: (work: () => Promise<Draft>) => Promise<boolean>;
  onAsk: ((question: string) => void) | undefined;
}

const says = (item: ToResolve): ReactNode => {
  switch (item.is) {
    case "done":
      return (
        <span className="resolve-is good">
          <Check size={14} strokeWidth={2.5} aria-hidden="true" /> In your design
        </span>
      );
    case "todo":
      return (
        <span className="resolve-is">
          <Clock3 size={14} strokeWidth={2} aria-hidden="true" /> To do
        </span>
      );
    case "unknown":
      return <span className="resolve-is">Not known yet</span>;
    case "passed":
      return (
        <span className={item.passed?.answer ? "resolve-is good" : "resolve-is"}>
          <UserRound size={14} strokeWidth={2} aria-hidden="true" />{" "}
          {item.passed?.answer
            ? `${item.passed.to} answered`
            : `With ${item.passed?.to ?? "someone"}`}
        </span>
      );
    default:
      return null;
  }
};

/** The findings to answer, most serious first. One is open at a time. */
export function ResolveList(props: ResolveListProps) {
  const { resolve } = props.draft;
  const first = resolve.find((each) => ["open", "suggested", "asked"].includes(each.is));
  const [picked, setPicked] = useState<string | null>(first?.id ?? null);
  const done = resolve.filter((each) => each.is === "done").length;
  return (
    <section className="resolve" aria-labelledby="resolve">
      <header>
        <h2 id="resolve">To resolve</h2>
        <small>
          {done} of {resolve.length} done
        </small>
      </header>
      <ol>
        {resolve.map((item) => {
          const open = picked === item.id;
          return (
            <li key={item.id} className={open ? "open" : undefined}>
              <button
                type="button"
                className="resolve-row"
                aria-expanded={open}
                onClick={() => {
                  setPicked(open ? null : item.id);
                }}
              >
                <LevelBadge level={item.level} />
                <b>{item.title}</b>
                {says(item)}
                <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
              {open && (
                <Item
                  key={`${item.is} ${item.change?.after ?? ""} ${item.passed?.answer ?? ""}`}
                  item={item}
                  {...props}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Way = "none" | "write" | "pass" | "unknown";

function Item({ item, draft, drafts, busy, run, onAsk }: ResolveListProps & { item: ToResolve }) {
  const { rule, change, passed, example } = item;
  const [way, setWay] = useState<Way>("none");
  const [words, setWords] = useState(change?.after ?? "");
  const [details, setDetails] = useState(passed?.answer ?? "");
  const [to, setTo] = useState(draft.people[0]?.id ?? "");
  const settle = (how: Settle) => void run(() => drafts.settleFinding(draft.id, item.id, how));
  const ask = (said: string | null) => void run(() => drafts.fix(draft.id, item.id, said));
  const last = draft.turns.filter((turn) => turn.finding === item.id).at(-1);
  const writing = last?.status === "waiting";

  /** The other ways out of it. */
  const others = (
    <>
      <LinkButton
        onClick={() => {
          setWay("write");
        }}
      >
        Write it myself
      </LinkButton>
      {draft.people.length > 0 && (
        <LinkButton
          onClick={() => {
            setWay("pass");
          }}
        >
          Ask someone
        </LinkButton>
      )}
      <LinkButton
        onClick={() => {
          setWay("unknown");
        }}
      >
        Not known yet
      </LinkButton>
      {onAsk && (
        <LinkButton
          onClick={() => {
            onAsk(
              `Explain finding ${item.id} on ${draft.name} (${draft.design?.id ?? ""}) in plain words, and what I'd need to find out.`,
            );
          }}
        >
          Explain it
        </LinkButton>
      )}
      {item.is !== "todo" && (
        <LinkButton
          disabled={busy}
          onClick={() => {
            settle({ todo: true });
          }}
        >
          Do it later
        </LinkButton>
      )}
    </>
  );
  const cancel = () => {
    setWay("none");
  };

  return (
    <div className="resolve-item">
      <p>{item.why}</p>
      {item.quote && !change && <blockquote>{item.quote}</blockquote>}
      <dl>
        {rule && (
          <div>
            <dt>The standard</dt>
            <dd>
              <a href={href("standards", rule.id)}>{rule.name}</a>. {rule.text}
            </dd>
          </div>
        )}
        {rule && (
          <div>
            <dt>What good looks like</dt>
            <dd>
              {rule.good.charAt(0).toUpperCase() + rule.good.slice(1)}
              {example && (
                <>
                  {" "}
                  <a href={href("requests", example.id)}>{example.name}</a> fixed the same thing and
                  was signed.
                </>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>Suggested fix</dt>
          <dd>{item.fix}</dd>
        </div>
        {rule && (
          <div>
            <dt>Check with</dt>
            <dd>{rule.owner}, who owns this standard</dd>
          </div>
        )}
      </dl>
      {passed && (
        <div className="resolve-note">
          <UserRound size={16} strokeWidth={1.75} aria-hidden="true" />
          <p>
            {passed.answer ? (
              <>
                <b>{passed.to}:</b> {passed.answer}
              </>
            ) : (
              <>
                Waiting on <b>{passed.to}</b>. You asked: {passed.question}
              </>
            )}
          </p>
        </div>
      )}
      {item.is === "unknown" && item.note && <p className="resolve-quiet">{item.note}</p>}
      {last?.status === "failed" && <p className="resolve-bad">{last.problem}</p>}

      {writing ? (
        <p className="draft-working" role="status">
          <AssistantMark size={18} working /> Writing the change…
        </p>
      ) : item.is === "done" ? (
        <>
          <Before change={change} />
          <p className="resolve-after">{readable(change?.after ?? "")}</p>
          <Also change={change} />
          <div className="draft-choices">
            <LinkButton
              disabled={busy}
              onClick={() => {
                settle({ undo: true });
              }}
            >
              Take it back out
            </LinkButton>
          </div>
        </>
      ) : change && way === "none" ? (
        <>
          <Before change={change} />
          <Textarea
            aria-label="What your design will say"
            className="resolve-after"
            rows={3}
            maxLength={4000}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
            }}
          />
          <Also change={change} />
          <div className="draft-choices">
            <Button
              small
              disabled={busy || !words.trim()}
              onClick={() => {
                settle({ accept: words.trim() });
              }}
            >
              Put it in my design
            </Button>
            {others}
          </div>
        </>
      ) : (
        <>
          {item.ask && way === "none" && (
            <div className="resolve-note">
              <AssistantMark size={20} />
              <p>{item.ask}</p>
            </div>
          )}
          {way === "none" && (
            <>
              <Textarea
                aria-label={item.ask ? "Your answer" : "Anything the desk should know"}
                rows={2}
                maxLength={4000}
                placeholder={
                  item.ask
                    ? "Type your answer"
                    : "Add the details, or leave it empty and the desk will try"
                }
                value={details}
                onChange={(event) => {
                  setDetails(event.target.value);
                }}
              />
              <div className="draft-choices">
                <Button
                  small
                  disabled={busy || !draft.asking.open || (!!item.ask && !details.trim())}
                  onClick={() => {
                    ask(details.trim() || null);
                  }}
                >
                  Resolve it
                </Button>
                {others}
              </div>
              {!draft.asking.open && <p className="resolve-quiet">{draft.asking.says}</p>}
            </>
          )}
        </>
      )}
      {way === "write" && <Also change={change} />}
      {way === "write" && (
        <Own
          busy={busy}
          onCancel={cancel}
          label="What your design should say"
          button="Put it in my design"
          onSave={(text) => {
            settle({ accept: text });
          }}
        />
      )}
      {way === "unknown" && (
        <Own
          busy={busy}
          onCancel={cancel}
          label="Why, or who will know (optional)"
          button="Mark it not known yet"
          optional
          onSave={(text) => {
            settle({ notKnown: text || null });
          }}
        />
      )}
      {way === "pass" && (
        <Own
          busy={busy}
          onCancel={cancel}
          label="What you need to know"
          button="Pass it on"
          start={item.ask ?? ""}
          before={
            <Select
              aria-label="Who to ask"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
              }}
            >
              {draft.people.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </Select>
          }
          onSave={(question) => void run(() => drafts.pass(draft.id, item.id, to, question))}
        />
      )}
    </div>
  );
}

/** A table row without its bars, for reading. What goes in the design keeps them. */
const readable = (text: string) =>
  text.replace(/^\s*\|(.*)\|\s*$/gm, (_, row: string) =>
    row
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean)
      .join(", "),
  );

function Before({ change }: { change: ToResolve["change"] }) {
  return change?.before ? (
    <>
      <p className="resolve-before">
        <span className="visually-hidden">Now: </span>
        {readable(change.before)}
      </p>
      <ArrowDown className="resolve-arrow" size={15} strokeWidth={2} aria-hidden="true" />
    </>
  ) : (
    <p className="resolve-quiet">
      {change?.under ? `Added under ${change.under}` : "Added to your design"}
    </p>
  );
}

/** The other places that say the same thing. They go in, and come back out, with it. */
function Also({ change }: { change: ToResolve["change"] }) {
  if (!change?.also.length) return null;
  return (
    <div className="resolve-also">
      <p>
        {change.also.length === 1
          ? "This place says the same thing, so it changes too:"
          : `These ${String(change.also.length)} places say the same thing, so they change too:`}
      </p>
      <ul>
        {change.also.map((each) => (
          <li key={each.before}>
            <del>{readable(each.before)}</del>
            <ins>{readable(each.after)}</ins>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Own({
  label,
  button,
  start = "",
  optional = false,
  before,
  busy,
  onSave,
  onCancel,
}: {
  label: string;
  button: string;
  start?: string;
  optional?: boolean;
  before?: ReactNode;
  busy: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(start);
  return (
    <div className="resolve-form">
      {before}
      <Textarea
        aria-label={label}
        placeholder={label}
        rows={3}
        maxLength={1000}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <div className="draft-choices">
        <Button
          small
          disabled={busy || (!optional && !text.trim())}
          onClick={() => {
            onSave(text.trim());
          }}
        >
          {button}
        </Button>
        <LinkButton onClick={onCancel}>Cancel</LinkButton>
      </div>
    </div>
  );
}
