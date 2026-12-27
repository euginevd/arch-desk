import { Check } from "lucide-react";
import { type Stage } from "../design-words";
import "./Stages.css";

const SAYS = { done: "done", now: "now", stopped: "held up here", next: "not started" };

/** Every stage by name: what's done, where it is now, and what's still to come. */
export function Stages({ stages }: { stages: readonly Stage[] }) {
  return (
    <ol className="stages" aria-label="Where it's up to">
      {stages.map(({ name, state }) => (
        <li
          key={name}
          className={`is-${state}`}
          aria-current={state === "now" || state === "stopped" ? "step" : undefined}
        >
          <i aria-hidden="true">{state === "done" && <Check size={11} strokeWidth={3.5} />}</i>
          {name}
          <span className="visually-hidden">, {SAYS[state]}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The same on one short line, for a row: "Step 3 of 5: Your response". Between two of them, it says
 * which is next.
 */
export function StageLine({
  stages,
  done = "All steps done",
}: {
  stages: readonly Stage[];
  /** What it says once none are left. */
  done?: string;
}) {
  const at = stages.findIndex(({ state }) => state === "now" || state === "stopped");
  const now = stages[at];
  const next = stages.find(({ state }) => state === "next");
  return (
    <span className="stage-line">
      <span aria-hidden="true">
        {stages.map(({ name, state }) => (
          <i key={name} className={`is-${state}`} />
        ))}
      </span>
      <small>
        {now
          ? `Step ${String(at + 1)} of ${String(stages.length)}: ${now.name}`
          : next
            ? `Next: ${next.name}`
            : done}
      </small>
    </span>
  );
}
