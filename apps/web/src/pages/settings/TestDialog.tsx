import { Button, Dialog, ErrorNotice, Notice } from "@arch-desk/ui";
import type { Model } from "../../api";
import { useChange } from "../../use-loaded";
import { usd } from "./money";

interface TestDialogProps {
  model: Model;
  /** It runs on the owner's Claude subscription, so it costs no money here. */
  onPlan: boolean;
  onStart: () => Promise<void>;
  onClose: () => void;
}

/** Says what a test costs before it starts. Nothing is spent until the person presses the button. */
export function TestDialog({ model, onPlan, onStart, onClose }: TestDialogProps) {
  const { busy, error, run } = useChange();
  const { estimate, lastTest } = model;
  const cost = estimate.usd === null ? null : usd(estimate.usd);
  const carriesOn = lastTest?.status === "stopped" || lastTest?.status === "failed";
  return (
    <Dialog
      title={`Check ${model.name}?`}
      onClose={onClose}
      actions={
        <>
          <Button disabled={busy} onClick={() => void run(onStart)}>
            {busy
              ? "Starting…"
              : onPlan
                ? "Run the evaluation"
                : cost
                  ? `Spend about ${cost}`
                  : "Spend the money and evaluate"}
          </Button>
          <Button variant="secondary" data-autofocus onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      {onPlan ? (
        <p>
          This runs on your Claude subscription. It uses no API credit, and counts towards your
          plan&apos;s limits.
        </p>
      ) : (
        <p>
          This spends real money.{" "}
          {cost
            ? `It should cost about ${cost}. That's an estimate, so the real cost can be more or less.`
            : "There's no price here for this model, so we can't say how much."}
        </p>
      )}
      <p>
        All five AI reviewers review designs with known problems, {estimate.reviews} reviews in all.
        You can stop it at any time{onPlan ? "." : ", and you pay for what has run."}
      </p>
      {carriesOn && (
        <p>It carries on from the last evaluation, so what&apos;s done isn&apos;t run twice.</p>
      )}
      {!onPlan && estimate.overBudget && (
        <Notice tone="warn">This would take you past this month&apos;s budget.</Notice>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}
