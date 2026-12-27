import { Check } from "lucide-react";
import { type StagePageId, stagePageUrl, type WorkRequest } from "../../api";
import { day } from "../../when";
import { lower, nextOf, picksUp, RECORDS, stepNow, whoAnswers } from "./words";

/** Where it is, who has it and what comes after, the same for everyone who can open it. */
export function Trail({ request }: { request: WorkRequest }) {
  const { id, trail, casePage, requirements, caseSignedAt } = request;
  const now = stepNow(request);
  const next = now?.state === "now" ? trail[trail.indexOf(now) + 1] : undefined;
  const { build = null } = request.delivery ?? {};
  const last = trail.at(-1);
  const pages: (readonly [StagePageId, string])[] = [
    ["request", "Request"],
    ...(casePage ? [["case", "Business case"] as const] : []),
    ...(requirements && caseSignedAt ? [["requirements", "Requirements"] as const] : []),
    ...(trail.some(({ phase, state }) => phase === 2 && state !== "next") && casePage
      ? [["starter", "Starter pack"] as const]
      : []),
    ...(build ? [["build", "Build pack"] as const] : []),
  ];
  return (
    <section className="request-trail" aria-label="Where it's up to">
      <p>
        {!now ? (
          <b>
            {last?.state === "next" && last.at
              ? `It's live. ${last.who} is asked on ${day(last.at)} whether it delivered.`
              : "Every step here is done."}
          </b>
        ) : now.state === "stopped" ? (
          <>
            <b>It stopped at: {lower(now.name)}.</b> {now.who} said no
            {now.at && ` on ${day(now.at)}`}.
          </>
        ) : request.asks === "you" ? (
          // The step is still someone else's, and it can't go on without this answer.
          <>
            <b>Now with you: {lower(nextOf(request))}.</b> Then {now.you ? "you" : lower(now.who)}:{" "}
            {lower(now.name)}.
          </>
        ) : request.asks === "them" ? (
          <>
            <b>Waiting on {whoAnswers(request)} to answer.</b>{" "}
            {request.status === "sent" && request.backs
              ? "You can decide without it."
              : `Then ${now.you ? "you" : lower(now.who)}: ${lower(now.name)}.`}
          </>
        ) : picksUp(request) ? (
          <>
            <b>Ready for you: {lower(now.name)}</b>
            {now.at && `, since ${day(now.at)}`}. Nobody has picked it up yet.
          </>
        ) : (
          <>
            <b>
              Now with{" "}
              {now.you || (request.waits && !RECORDS.has(now.name)) ? "you" : lower(now.who)}:{" "}
              {lower(now.name)}
            </b>
            {now.at && `, since ${day(now.at)}`}.
            {request.waits && !now.you && RECORDS.has(now.name)
              ? " You write down the answer."
              : next && ` Then ${next.you ? "you" : lower(next.who)}: ${lower(next.name)}.`}
          </>
        )}
      </p>
      <p className="request-pages">
        <span>Download</span>
        {pages.map(([page, says]) => (
          <a key={page} href={stagePageUrl(id, page)} download>
            {says}
          </a>
        ))}
      </p>
      <details>
        <summary>See every step</summary>
        <ol>
          {trail.map(({ name, who, state, at, you }) => (
            <li key={name} className={`is-${state}`}>
              <i aria-hidden="true">{state === "done" && <Check size={11} strokeWidth={3.5} />}</i>
              <b>{name}</b>
              <span>
                {you ? "You" : who}
                {state === "done" && at && `, ${day(at)}`}
                {state === "now" && (you ? " have it now" : " has it now")}
                {state === "stopped" && " said no"}
                {state === "next" && at && `, from ${day(at)}`}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
