import { Button, ErrorNotice, Panel } from "@arch-desk/ui";
import { type ReactNode, useRef } from "react";
import type { RequestResult, WorkRequest } from "../../api";
import { day } from "../../when";
import { Decide } from "./Decide";
import { Notes } from "./Notes";
import { Also, Decided, Part, PastRow, Path, ReuseRow, RuleRow } from "./parts";
import { answered, costWords, OUTCOMES, RESULTS } from "./words";

/** How many of each the first screen shows. The rest is under the whole check. */
const FIRST = { reuse: 2, stops: 3 };

/**
 * A request as its sponsor reads it, in the order they'd ask: what's wanted, what the problem costs, what
 * we already have, what could stop it and what backing it means. Their answer is beside it.
 */
export function SponsorPage({
  request,
  name,
  busy,
  error,
  onDecide,
  onNote,
}: {
  request: WorkRequest;
  name: string;
  busy: boolean;
  error: string | null;
  onDecide: (result: RequestResult, reasons: string) => void;
  onNote: (words: string) => Promise<boolean>;
}) {
  const { page, costs, advice, decided } = request;
  const problem = costs && costWords(costs);
  const answers = answered(request);
  const price = answers.find(({ key }) => key === "cost")?.says ?? "Nobody has said";
  const side = useRef<HTMLDivElement>(null);
  const stops = page.rules.filter(({ blocks }) => blocks);
  return (
    <div className="request-both is-sponsor">
      {!decided && (
        <Button
          variant="secondary"
          className="request-jump"
          onClick={() => {
            side.current?.scrollIntoView({ block: "start" });
          }}
        >
          Go to your answer
        </Button>
      )}
      <Panel title="What you need to know" as="article">
        <Step title="The ask">
          <p className="request-words">{request.words}</p>
          <p className="muted small">
            {request.by} asked on {day(request.at)}.
            {request.joined.length > 0 && ` ${request.joined.join(" and ")} needs it too.`}{" "}
            {factsOf(request).join(" ")}
          </p>
        </Step>
        <Step title="What it costs">
          <div className="request-costs">
            <div>
              <small>Today</small>
              <b>{problem ? problem.says : "Not worked out"}</b>
              <small>
                {problem
                  ? `${request.by} said ${problem.sum}`
                  : `${request.by} didn't say how often it comes up and how long each one takes. You can ask.`}
              </small>
            </div>
            <div>
              <small>The change, roughly</small>
              <b>{price}</b>
              <small>{request.by}&apos;s guess. The business case works it out.</small>
            </div>
          </div>
        </Step>
        <Step title="What we already have">
          <ul>
            {page.duplicates.map((each) => (
              <li key={each.id}>
                <b>{each.by} asked for something like this</b> on {day(each.at)}:{" "}
                {OUTCOMES[each.outcome].says.toLowerCase()}.
              </li>
            ))}
            {page.reuse.slice(0, FIRST.reuse).map(({ id, name: called, owner, why, about }) => (
              <li key={id}>
                <b>{called}.</b> {why ?? about}
                {owner && <small> Owner: {owner}</small>}
              </li>
            ))}
            {!page.duplicates.length && !page.reuse.length && (
              <li>Nothing we have looks like this, and nobody has asked before.</li>
            )}
          </ul>
        </Step>
        <Step title="What could stop it">
          <ul>
            {stops.slice(0, FIRST.stops).map(({ id, name: called, owner, why, blocks }) => (
              <li key={id}>
                <b>{called}.</b> {why ?? blocks}
                <small> Owner: {owner}</small>
              </li>
            ))}
            {!stops.length && <li>No rule stands out.</li>}
          </ul>
        </Step>
        <Step title="What backing it means for you">
          <p>
            You&apos;d answer for the result, and ask for the money. Nothing is spent now. It goes
            on to a business case, and the architecture review board and whoever approves the money
            still have to agree.
          </p>
        </Step>
        <details className="request-whole">
          <summary>See the whole early architecture check</summary>
          <Part title="Duplicates" line="Past requests like this one, and how they went.">
            {page.duplicates.map((each) => (
              <PastRow key={each.id} past={each} />
            ))}
            {!page.duplicates.length && (
              <li className="muted">Nobody has asked for anything like this.</li>
            )}
          </Part>
          <Part title="Reuse" line="What we already have that might do the job.">
            {page.reuse.map((each) => (
              <ReuseRow key={each.id} item={each} reads={false} />
            ))}
          </Part>
          <Part title="Rules" line="The ones likely to apply. Open one to see what could block it.">
            {page.rules.map((each) => (
              <RuleRow key={each.id} rule={each} reads={false} />
            ))}
          </Part>
          <Also page={page} />
          <Path path={page.path} />
        </details>
      </Panel>
      <div className="request-side" ref={side}>
        {decided ? (
          <Panel title="Your answer">
            {request.result && (
              <Decided
                result={request.result}
                reasons={decided.reasons}
                by={`${name}, ${day(decided.at)}. ${request.by} can see it.`}
                next={
                  request.result === "go-ahead"
                    ? "Next is the business case, which is yours."
                    : undefined
                }
              />
            )}
          </Panel>
        ) : (
          <Panel title="Your answer">
            {request.advising ? (
              <p className="request-advice is-waiting" role="status">
                The desk is reading it, to suggest an answer. You don&apos;t have to wait.
              </p>
            ) : (
              advice && (
                <div className="request-advice">
                  <p>
                    <b>The desk suggests: {RESULTS[advice.suggests].says.toLowerCase()}.</b>{" "}
                    {advice.why}
                  </p>
                  {advice.ask && !request.notes.length && (
                    <p>
                      <b>Worth asking first:</b> {advice.ask}
                    </p>
                  )}
                  <small>It&apos;s AI, so check it against the page. The answer is yours.</small>
                </div>
              )
            )}
            <Decide name={name} busy={busy} onDecide={onDecide} />
            {error && <ErrorNotice>{error}</ErrorNotice>}
          </Panel>
        )}
        {(request.notes.length > 0 || !decided) && (
          <Panel
            title={
              request.notes.length ? `Messages with ${request.by}` : `Ask ${request.by} something`
            }
          >
            <Notes
              notes={request.notes}
              to={decided ? null : request.by}
              busy={busy}
              onSend={onNote}
              starter={request.notes.length ? null : (advice?.ask ?? null)}
            />
          </Panel>
        )}
      </div>
    </div>
  );
}

/** What they answered, in the words of someone reading about it. */
const FACTS: Record<string, Record<string, string>> = {
  data: {
    none: "It touches nothing private.",
    internal: "It touches internal documents.",
    personal: "It touches people's details.",
    sensitive: "It touches health or money details.",
    unknown: "Nobody knows yet what information it touches.",
  },
  reliedOnBy: {
    team: "One team would rely on it.",
    organisation: "Staff in many teams would rely on it.",
    customers: "Customers would rely on it.",
    unknown: "Nobody knows yet who would rely on it.",
  },
  change: {
    version: "It's a newer version of the same thing.",
    features: "It would do something new.",
    data: "It would hold or share more information.",
    place: "It would run somewhere else.",
    unknown: "Nobody knows yet what's changing.",
  },
  vendor: {
    known: "We already buy from the vendor.",
    new: "The vendor is new to us.",
    unknown: "Nobody has picked a vendor.",
  },
};
/** About something that's there now. */
const NOW: typeof FACTS = {
  data: {
    none: "It holds nothing private.",
    internal: "It holds internal documents.",
    personal: "It holds people's details.",
    sensitive: "It holds health or money details.",
    unknown: "Nobody knows yet what information it holds.",
  },
  reliedOnBy: {
    team: "One team relies on it.",
    organisation: "Staff in many teams rely on it.",
    customers: "Customers rely on it.",
    unknown: "Nobody knows yet who relies on it.",
  },
};
const factsOf = ({ kind, answers }: WorkRequest) =>
  Object.entries(answers).flatMap(
    ([key, value]) => (kind === "retire" && NOW[key]?.[value]) || (FACTS[key]?.[value] ?? []),
  );

const Step = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="request-step">
    <h3>{title}</h3>
    {children}
  </section>
);
