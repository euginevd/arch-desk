import { Badge, Button, ErrorNotice, Field, Loading, Skeleton, Textarea } from "@arch-desk/ui";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import type { Idea, IdeaPath, IdeaResult, IdeaReuse, IdeaRule } from "../../api";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { answered, asText, QUESTIONS, RESULTS, stateOf } from "./words";

/** One idea: the questions and what to do next on the left, and its page on the right. */
export function IdeaPage({ api, me, id }: PageProps & { id: string }) {
  const load = useCallback(() => api.ideas.open(id), [api, id]);
  const { data: idea, error, set } = useLoaded(load);
  const change = useChange();
  /** What the architect is taking out, by id. */
  const [out, setOut] = useState<readonly string[]>([]);
  const [review, setReview] = useState<IdeaPath["review"] | null>(null);
  if (!idea) {
    return error ? (
      <ErrorNotice>{error}</ErrorNotice>
    ) : (
      <>
        <Loading>Opening the idea…</Loading>
        <Skeleton rows={6} />
      </>
    );
  }
  const run = (work: () => Promise<Idea>) =>
    void change.run(async () => {
      set(await work());
    });
  const signs = idea.status === "sent" && !idea.own && me.can.includes("ideas.decide");
  const asking = idea.own && idea.status === "open";
  const next = asking ? QUESTIONS.find(({ key }) => !idea.answers[key]) : undefined;
  const { says, tone } = stateOf(idea);
  const pick = signs
    ? (each: string) => {
        setOut(out.includes(each) ? out.filter((one) => one !== each) : [...out, each]);
      }
    : undefined;
  return (
    <div className="idea">
      <a className="idea-back" href={href("ideas")}>
        <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
        All ideas
      </a>
      <div className="idea-both">
        <section className="idea-talk" aria-label="The idea">
          <small>
            {idea.id} · {idea.own ? "Your idea" : idea.by} · {day(idea.at)}
          </small>
          <h1>{idea.words}</h1>
          <dl className="idea-answers">
            {answered(idea).map((each) => (
              <div key={each.ask}>
                <dt>{each.ask}</dt>
                <dd>{each.says}</dd>
              </div>
            ))}
          </dl>
          {next && (
            <fieldset className="idea-ask" disabled={change.busy}>
              <legend>{next.ask}</legend>
              <small>
                Question {QUESTIONS.indexOf(next) + 1} of {QUESTIONS.length}
              </small>
              {next.choices.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    run(() => api.ideas.answer(id, { [next.key]: value }));
                  }}
                >
                  {label}
                </button>
              ))}
            </fieldset>
          )}
          {asking && !next && (
            <div className="idea-next">
              <h2>What would you like to do?</h2>
              <Button
                disabled={change.busy}
                onClick={() => {
                  run(() => api.ideas.finish(id, "sent"));
                }}
              >
                Send it to an architect
              </Button>
              {idea.page.reuse.length > 0 && (
                <>
                  <Button
                    variant="secondary"
                    disabled={change.busy}
                    onClick={() => {
                      run(() => api.ideas.finish(id, "reused"));
                    }}
                  >
                    Use what we have
                  </Button>
                  <small>
                    If something under Reuse already does the job, talk to its owner. This closes
                    the idea.
                  </small>
                </>
              )}
            </div>
          )}
          {signs && (
            <Sign
              name={me.name}
              busy={change.busy}
              review={review ?? idea.page.path?.review ?? "full"}
              onReview={setReview}
              onSign={(result, reasons) => {
                run(() =>
                  api.ideas.sign(id, {
                    ...{ result, reasons, takeOut: [...out] },
                    review: review ?? idea.page.path?.review ?? "full",
                  }),
                );
              }}
            />
          )}
          {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
          {!signs && <After idea={idea} api={api} me={me} />}
        </section>
        <article className="idea-page" aria-label="The page">
          <header>
            <h2>Early architecture check</h2>
            <Badge tone={tone}>{idea.status === "signed" ? says : "Draft"}</Badge>
          </header>
          {idea.decided ? (
            <p className="idea-signed">
              <b>{says}.</b> {idea.decided.reasons}
              <small>
                Signed by {idea.decided.by}, {day(idea.decided.at)}
              </small>
            </p>
          ) : (
            <p className="muted small">
              A match of your words with our own records, against version {idea.rulesVersion} of the
              rules. It counts once an architect signs it.
            </p>
          )}
          <Part title="Reuse" line="What we already have that might do the job.">
            {idea.page.reuse.map((each) => (
              <ReuseRow
                key={each.id}
                item={each}
                reads={me.can.includes("decisions.read")}
                out={out.includes(each.id)}
                onPick={pick}
              />
            ))}
            {!idea.page.reuse.length && <li className="muted">Nothing we have looks like this.</li>}
          </Part>
          <Part title="Rules" line="The ones likely to apply, and what could block it.">
            {idea.page.rules.map((each) => (
              <RuleRow
                key={each.id}
                rule={each}
                reads={me.can.includes("rules.read")}
                out={out.includes(each.id)}
                onPick={pick}
              />
            ))}
            {!idea.page.rules.length && <li className="muted">No rule stands out.</li>}
          </Part>
          <Path path={idea.page.path} review={review} />
        </article>
      </div>
    </div>
  );
}

/** What comes after: a page to send on, and the design once it has the go-ahead. */
function After({ idea, api, me }: { idea: Idea } & Pick<PageProps, "api" | "me">) {
  const [copied, setCopied] = useState(false);
  const start = useChange();
  if (idea.status === "open") return null;
  const ahead = idea.result === "go-ahead";
  const designs = me.can.includes("designs.submit") && me.teams.length > 0;
  return (
    <div className="idea-next">
      {idea.status === "sent" && idea.own && (
        <p>An architect has it. Their answer shows here once they sign.</p>
      )}
      {idea.status === "reused" && <p>Closed, to use what&apos;s already there.</p>}
      {ahead && designs && (
        <Button
          disabled={start.busy}
          onClick={() =>
            void start.run(async () => {
              const draft = await api.drafts.start({ said: asText(idea).slice(0, 4000) });
              window.location.assign(href("requester", "draft", draft.id));
            })
          }
        >
          Start the design from this
        </Button>
      )}
      <Button
        variant="secondary"
        onClick={() =>
          void navigator.clipboard.writeText(asText(idea)).then(() => {
            setCopied(true);
          })
        }
      >
        {copied ? (
          <Check size={15} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Copy size={15} strokeWidth={1.75} aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy the page to send on"}
      </Button>
      {ahead && !designs && idea.own && (
        <small>
          Send it to your sponsor. If they back it, anyone who submits designs can open {idea.id}{" "}
          here and start the design from it.
        </small>
      )}
      {start.error && <ErrorNotice>{start.error}</ErrorNotice>}
    </div>
  );
}

function Sign({
  name,
  busy,
  review,
  onReview,
  onSign,
}: {
  name: string;
  busy: boolean;
  review: IdeaPath["review"];
  onReview: (review: IdeaPath["review"]) => void;
  onSign: (result: IdeaResult, reasons: string) => void;
}) {
  const [result, setResult] = useState<IdeaResult>("go-ahead");
  const [reasons, setReasons] = useState("");
  return (
    <form
      className="idea-sign"
      aria-label="Your answer"
      onSubmit={(event) => {
        event.preventDefault();
        onSign(result, reasons.trim());
      }}
    >
      <p className="muted small">Untick anything on the page that doesn&apos;t belong.</p>
      <fieldset>
        <legend>How much review the design needs</legend>
        {(["light", "full"] as const).map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="review"
              checked={review === each}
              onChange={() => {
                onReview(each);
              }}
            />
            {each === "light" ? "Light" : "Full"}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Your answer</legend>
        {(Object.keys(RESULTS) as IdeaResult[]).map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="result"
              checked={result === each}
              onChange={() => {
                setResult(each);
              }}
            />
            {RESULTS[each].says}
          </label>
        ))}
      </fieldset>
      <Field label="Your reason" hint="It goes on the page, in your name.">
        <Textarea
          rows={3}
          maxLength={2000}
          value={reasons}
          onChange={(event) => {
            setReasons(event.target.value);
          }}
        />
      </Field>
      <Button type="submit" disabled={busy || !reasons.trim()}>
        Sign as {name}
      </Button>
      <small>Signing locks the page.</small>
    </form>
  );
}

function Part({ title, line, children }: { title: string; line: string; children: ReactNode }) {
  return (
    <section className="idea-part">
      <h3>{title}</h3>
      <p className="muted small">{line}</p>
      <ul>{children}</ul>
    </section>
  );
}

interface Picked {
  out: boolean;
  /** Takes it out or puts it back. Only for the architect who's signing. */
  onPick: ((id: string) => void) | undefined;
}
const Keep = ({ id, name, out, onPick }: Picked & { id: string; name: string }) =>
  onPick ? (
    <input
      type="checkbox"
      aria-label={`Keep ${name}`}
      checked={!out}
      onChange={() => {
        onPick(id);
      }}
    />
  ) : null;

const KIND = { system: "System", design: "Signed design", blueprint: "Blueprint" } as const;

function ReuseRow({ item, reads, out, onPick }: Picked & { item: IdeaReuse; reads: boolean }) {
  const { id, kind, name, about, owner, lifecycle, source, because } = item;
  return (
    <li className={out ? "out" : undefined}>
      <Keep id={id} name={name} out={out} onPick={onPick} />
      <div>
        <b>{reads && kind === "design" ? <a href={href("designs", source)}>{name}</a> : name}</b>
        <small>
          {[KIND[kind], lifecycle, owner ? `Owner: ${owner}` : null].filter(Boolean).join(" · ")}
        </small>
        {about && <p>{about}</p>}
        <Source source={source} because={because} />
      </div>
    </li>
  );
}

function RuleRow({ rule, reads, out, onPick }: Picked & { rule: IdeaRule; reads: boolean }) {
  const { id, name, owner, text, blocks, source, because } = rule;
  return (
    <li className={out ? "out" : undefined}>
      <Keep id={id} name={name} out={out} onPick={onPick} />
      <div>
        <b>{reads ? <a href={href("standards", id)}>{`${id} ${name}`}</a> : `${id} ${name}`}</b>
        <small>Owner: {owner}</small>
        <p>{text}</p>
        {blocks && (
          <p className="idea-block">
            <b>Could block it:</b> {blocks}
          </p>
        )}
        <Source source={source} because={because} />
      </div>
    </li>
  );
}

/** Where it came from, and why it's here. */
const Source = ({ source, because }: { source: string; because: readonly string[] }) => (
  <small className="idea-source">
    From {source}. Matched on: {because.join(", ")}.
  </small>
);

function Path({ path, review }: { path: IdeaPath | null; review: IdeaPath["review"] | null }) {
  return (
    <section className="idea-part">
      <h3>Path</h3>
      {path ? (
        <>
          <p>
            <b>A {review ?? path.review} design review.</b>{" "}
            {review && review !== path.review ? "You changed this." : path.why.join(" ")}
          </p>
          <ol>
            {path.steps.map(({ who, does }) => (
              <li key={`${who} ${does}`}>
                <b>{who}</b> {does}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="muted small">This fills in once the questions are answered.</p>
      )}
    </section>
  );
}
