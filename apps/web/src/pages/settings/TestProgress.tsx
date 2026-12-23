import { Button, ErrorNotice, Meter, Panel } from "@arch-desk/ui";
import type { ModelTest } from "../../api";
import { when } from "../../when";
import { usd } from "./money";

interface TestProgressProps {
  test: ModelTest;
  name: string;
  busy: boolean;
  /** Null for someone who can't stop it. */
  onStop: (() => void) | null;
}

/** A test under way: how far it's got, what it has cost, and a way to stop it. */
export function TestProgress({ test, name, busy, onStop }: TestProgressProps) {
  const { done, total, costUsd, problem } = test;
  return (
    <Panel
      title={`Checking ${name}`}
      actions={
        onStop && (
          <Button variant="secondary" small disabled={busy} onClick={onStop}>
            Stop the evaluation
          </Button>
        )
      }
    >
      {total > 0 && <Meter label="Reviews finished" value={done} max={total} />}
      <p className="model-progress" role="status">
        {total > 0
          ? `${String(done)} of ${String(total)} reviews finished`
          : "Waiting for the engine to start it"}
      </p>
      <p className="muted small">
        {costUsd === null ? "Its cost isn't known" : `${usd(costUsd)} so far`}. Started by{" "}
        {test.askedBy}, {when(test.askedAt)}. You can leave this page, and it keeps going.
      </p>
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
    </Panel>
  );
}
