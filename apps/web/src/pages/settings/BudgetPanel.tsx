import {
  Button,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Loading,
  Meter,
  Notice,
  Panel,
} from "@arch-desk/ui";
import { useState } from "react";
import type { Budget } from "../../api";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { usd } from "./money";

/** Each kind of work, in words. One that's new here shows by its own name. */
const WORK: Record<string, string> = {
  "design-review": "Design reviews",
  "threat-model": "Threat models",
  "go-live-review": "Go-live testing",
  "model-test": "Model tests",
  "finding-question": "Questions about findings",
  "desk-question": "Ask the desk",
};
const TONE = { none: "accent", ok: "accent", near: "warn", reached: "bad" } as const;

type Save = (monthlyUsd: number | null) => Promise<void>;

function BudgetForm({ budget, onSave }: { budget: Budget; onSave: Save }) {
  const { busy, error, run } = useChange();
  const [amount, setAmount] = useState(budget.monthlyUsd?.toString() ?? "");
  const [done, setDone] = useState("");
  const save = async (monthlyUsd: number | null, words: string) => {
    setDone("");
    if (await run(() => onSave(monthlyUsd))) setDone(words);
  };
  return (
    <form
      className="budget-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save(Number(amount), "Budget saved.");
      }}
    >
      <Field
        label="Most to spend a month, in US dollars"
        hint="Once it's gone, new reviews wait. One that has started carries on to its end."
      >
        <Input
          type="number"
          inputMode="decimal"
          required
          min={1}
          max={1_000_000}
          step={0.01}
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            setDone("");
          }}
        />
      </Field>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" variant="secondary" disabled={busy || !amount}>
          Save
        </Button>
        {budget.monthlyUsd !== null && (
          <LinkButton
            disabled={busy}
            onClick={() => {
              setAmount("");
              void save(null, "There's no limit now.");
            }}
          >
            Take the limit away
          </LinkButton>
        )}
        <span className="muted small" role="status">
          {done}
        </span>
      </div>
    </form>
  );
}

interface BudgetPanelProps {
  budget: Budget | null;
  error: string | null;
  /** Null for someone who can't change it. */
  onSave: Save | null;
}

/** What the agents have spent this month, and the most they may. */
export function BudgetPanel({ budget, error, onSave }: BudgetPanelProps) {
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!budget) return <Loading>Loading the budget…</Loading>;
  const { monthlyUsd, spentUsd, spentOn, unpricedTokens, state } = budget;
  const kinds = Object.entries(spentOn);
  return (
    <Panel title="Monthly budget">
      <p className="budget-spent">
        <b>{usd(spentUsd)}</b> spent this month
        {monthlyUsd === null ? ". There's no limit." : `, of ${usd(monthlyUsd)}.`}
      </p>
      {monthlyUsd !== null && (
        <Meter label="Budget used" value={spentUsd} max={monthlyUsd} tone={TONE[state]} />
      )}
      <p className="muted small budget-kinds">
        {kinds.map(([kind, spent]) => `${WORK[kind] ?? kind} ${usd(spent)}. `)}
        It starts again on {day(budget.until.slice(0, 10))}.
        {unpricedTokens > 0 &&
          ` Another ${unpricedTokens.toLocaleString("en-AU")} tokens ran on a model with no price here, so they aren't counted.`}
      </p>
      {budget.message && (
        <Notice tone={state === "reached" ? "bad" : "warn"}>
          {budget.message}
          {budget.waiting > 0 && ` Waiting now: ${String(budget.waiting)}.`}
        </Notice>
      )}
      {onSave && <BudgetForm budget={budget} onSave={onSave} />}
    </Panel>
  );
}
