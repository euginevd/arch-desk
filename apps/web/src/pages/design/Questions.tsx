import { Button, ErrorNotice, Field, Loading, Select, Textarea } from "@arch-desk/ui";
import { useCallback, useEffect, useState } from "react";
import type { DesignFinding, FindingQuestion, NewQuestion, ReviewApi } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";
import { Markdown } from "./Markdown";
import { agentLabel, at, plural } from "./words";

const LOOK_MS = 2_500;
export const ASKED = { why: "Why did you raise this?", fix: "What would fix it?" };

function Asked({ asked }: { asked: FindingQuestion }) {
  const who = agentLabel(asked.agent);
  return (
    <li>
      <p className="asked">
        {asked.question ?? ASKED[asked.about]}
        <small>
          {asked.askedBy}, {at(asked.askedAt)}
        </small>
      </p>
      <div className="answer">
        <b>{who}</b>
        {asked.status === "waiting" ? (
          <Loading>Reading the design again…</Loading>
        ) : asked.answer ? (
          <Markdown text={asked.answer} />
        ) : (
          <p>{asked.problem ?? "It couldn't answer."}</p>
        )}
      </div>
    </li>
  );
}

interface QuestionsProps {
  api: ReviewApi;
  reviewId: string;
  finding: DesignFinding;
  /** False on an older version: what was asked still shows. */
  canAsk: boolean;
}

/** Asks an agent about its finding. Nothing said here changes the finding. */
export function Questions({ api, reviewId, finding, canAsk }: QuestionsProps) {
  const load = useCallback(() => api.questions(reviewId, finding.id), [api, reviewId, finding.id]);
  const { data, error, reload } = useLoaded(load);
  const change = useChange();
  const [words, setWords] = useState("");
  const [agent, setAgent] = useState(finding.raisedBy[0]?.split("@")[0] ?? "");
  const waiting = data?.questions.some((each) => each.status === "waiting") ?? false;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      // A missed look isn't worth a word: the next one comes in a moment.
      if (!document.hidden) reload().catch(() => undefined);
    }, LOOK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [waiting, reload]);

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the questions…</Loading>;

  const ask = async (question: NewQuestion) => {
    const several = finding.raisedBy.length > 1;
    const worked = await change.run(async () => {
      await api.ask(reviewId, finding.id, { ...question, ...(several ? { agent } : {}) });
      await reload();
    });
    if (worked) setWords("");
  };
  const { questions, left, asking } = data;
  const off = change.busy || waiting || left === 0 || !asking.open;
  return (
    <section className="questions" aria-label="Questions to the agents">
      <p className="muted small">
        An answer doesn&apos;t change the finding. Only the next version&apos;s review or a named
        architect can.
      </p>
      {questions.length > 0 && (
        <ol aria-label="What's been asked" aria-live="polite">
          {questions.map((each) => (
            <Asked key={each.id} asked={each} />
          ))}
        </ol>
      )}
      {canAsk && (
        <>
          {finding.raisedBy.length > 1 && (
            <Field label="Who to ask">
              <Select
                value={agent}
                onChange={(event) => {
                  setAgent(event.target.value);
                }}
              >
                {finding.raisedBy.map((ref) => (
                  <option key={ref} value={ref.split("@")[0]}>
                    {agentLabel(ref)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="actions">
            {(["why", "fix"] as const).map((about) => (
              <Button
                key={about}
                variant="secondary"
                small
                disabled={off}
                onClick={() => void ask({ about })}
              >
                {ASKED[about]}
              </Button>
            ))}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void ask({ about: "why", question: words.trim() });
            }}
          >
            <Field
              label="Or ask in your own words"
              hint={`${plural(left, "question")} left on this finding.`}
            >
              <Textarea
                rows={2}
                required
                maxLength={500}
                value={words}
                onChange={(event) => {
                  setWords(event.target.value);
                }}
              />
            </Field>
            <Button type="submit" variant="secondary" disabled={off || !words.trim()}>
              Ask
            </Button>
          </form>
          {!asking.open && asking.says && <p className="muted small">{asking.says}</p>}
          {left === 0 && (
            <p className="muted small">
              This finding has had all its questions. Talk to the named architect about it.
            </p>
          )}
        </>
      )}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
    </section>
  );
}
