import { Badge, Button } from "@arch-desk/ui";
import type { Model, ModelTest } from "../../api";
import { whenSaid } from "../../when";
import { usd } from "./money";

const STATE = {
  tested: { tone: "good", label: "Evaluated" },
  missed: { tone: "bad", label: "Below the quality threshold" },
  "not-tested": { tone: "warn", label: "Not evaluated" },
} as const;

function priceOf({ price }: Model): string {
  if (!price) return "No price here, so its cost isn't counted";
  const { input, output, long } = price;
  const more = long
    ? `. ${usd(long.input)} and ${usd(long.output)} once a prompt is over ${long.over.toLocaleString("en-AU")} tokens`
    : "";
  return `${usd(input)} in, ${usd(output)} out${more}`;
}

/** How the last test ended, when it didn't finish. */
function unfinished({ status, done, total, costUsd, askedAt, problem }: ModelTest): string | null {
  if (status !== "stopped" && status !== "failed") return null;
  return [
    `The last evaluation ${status === "failed" ? "failed" : "was stopped"}`,
    total > 0 && `after ${String(done)} of ${String(total)} reviews`,
    costUsd !== null && `and cost ${usd(costUsd)}`,
    `(${whenSaid(askedAt)}).`,
    problem,
  ]
    .filter(Boolean)
    .join(" ");
}

interface ModelRowProps {
  model: Model;
  /** Whether a model answers at all. Without one, this is only the one that's picked. */
  connected: boolean;
  busy: boolean;
  onSwitch?: (() => void) | undefined;
  onTest?: (() => void) | undefined;
}

/** One model. Only a tested one has a way to switch to it, and the server checks that too. */
export function ModelRow({ model, connected, busy, onSwitch, onTest }: ModelRowProps) {
  const { tone, label } = STATE[model.state];
  const last = model.lastTest && unfinished(model.lastTest);
  return (
    <li>
      <div className="model-row">
        <span>
          <b>{model.name}</b>
          <small>{priceOf(model)}</small>
          {model.keeps && <small>{model.keeps}</small>}
          {last && <small>{last}</small>}
        </span>
        <span className="row-end">
          <Badge tone={tone}>{label}</Badge>
          {model.inUse && <b className="small">{connected ? "In use" : "Configured"}</b>}
          {model.tested && !model.inUse && onSwitch && (
            <Button
              variant="secondary"
              small
              disabled={busy}
              aria-label={`Switch to ${model.name}`}
              onClick={onSwitch}
            >
              Switch to this
            </Button>
          )}
          {!model.tested && onTest && (
            <Button
              variant="secondary"
              small
              disabled={busy}
              aria-label={`Run the evaluation on ${model.name}`}
              onClick={onTest}
            >
              Run the evaluation
            </Button>
          )}
        </span>
      </div>
      <details className="model-scores">
        <summary>Each AI reviewer&apos;s result</summary>
        <ul>
          {model.agents.map(({ name, title, version, score }) => (
            <li key={name}>
              <span>
                {title} <span className="mono">{version}</span>
              </span>
              <span className="muted">
                {score ? (score.passes ? "Passed" : score.misses.join(" ")) : "Not evaluated"}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
