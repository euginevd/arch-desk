import { AssistantMark, LinkButton, Notice } from "@arch-desk/ui";
import type { Draft } from "../../api";
import { count } from "../../design-words";
import "./PrivateCheck.css";

/** What the reviewers are likely to raise, before anyone else reads the design. */
export function PrivateCheck({
  check: { status, points, problem, stale },
  busy,
  onAgain,
}: {
  check: NonNullable<Draft["check"]>;
  busy: boolean;
  onAgain: () => void;
}) {
  return (
    <section className="check" aria-labelledby="check">
      <header>
        <h2 id="check">Private check</h2>
        <small>Only you see this</small>
      </header>
      <div role="status">
        {status === "waiting" && (
          <p className="check-says">
            <AssistantMark size={18} working /> Reading it against your standards…
          </p>
        )}
        {status === "failed" && <Notice tone="warn">{problem}</Notice>}
        {status === "done" && (
          <p className="check-says">
            {points.length
              ? `${count(points.length, "thing")} the AI reviewers are likely to raise. You can still submit it.`
              : "Nothing stood out. The AI reviewers still read all of it."}
          </p>
        )}
      </div>
      {points.length > 0 && (
        <ol>
          {points.map((each) => (
            <li key={`${each.rule} ${each.title}`}>
              <h3>{each.title}</h3>
              {each.quote && <blockquote>{each.quote}</blockquote>}
              <p>{each.why}</p>
              <p>
                <b>What to do</b> {each.fix}
              </p>
              <small>
                {each.rule} {each.ruleName}
              </small>
            </li>
          ))}
        </ol>
      )}
      {(stale || status === "failed") && (
        <p className="check-again">
          {stale && "You've changed the design since."}{" "}
          <LinkButton disabled={busy} onClick={onAgain}>
            Check it again
          </LinkButton>
        </p>
      )}
    </section>
  );
}
