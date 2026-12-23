import { type LucideIcon, Replace, Trash2, Wrench } from "lucide-react";
import type { CSSProperties } from "react";
import type { PlanStep } from "../../api";
import { day } from "../../when";
import { list } from "../design/words";
import { isPast, placed, type Placed, RESULT, stepNumber, waveName } from "./words";

export const CHANGE_ICON: Record<PlanStep["change"], LucideIcon> = {
  improve: Wrench,
  replace: Replace,
  retire: Trash2,
};

/** One card's height and the space under it, as portfolio.css has them. */
const CARD = 136;
const PITCH = CARD + 14;
/** The space between two columns, as a share of the whole width. */
const GAP = 5;

/** What kind of change it is, with its icon. */
export function Change({ change }: { change: PlanStep["change"] }) {
  const Icon = CHANGE_ICON[change];
  return (
    <span className={`plan-change plan-${change}`}>
      <Icon size={13} strokeWidth={2} aria-hidden="true" />
      {RESULT[change]}
    </span>
  );
}

/** A line from each step to the ones that wait for it, drawn in the order things happen. */
function Lines({ all, columns, rows }: { all: Placed[]; columns: number; rows: number }) {
  const width = (100 - GAP * (columns - 1)) / columns;
  const middle = (row: number) => row * PITCH + CARD / 2;
  const height = rows * PITCH - (PITCH - CARD);
  return (
    <svg
      className="roadmap-lines"
      viewBox={`0 0 100 ${String(height)}`}
      preserveAspectRatio="none"
      style={{ height }}
      aria-hidden="true"
    >
      {all.flatMap(({ step, column, row }) =>
        step.waitsFor.map((id) => {
          const from = all.find((each) => each.step.id === id);
          if (!from) return null;
          const [x1, x2] = [from.column * (width + GAP) + width, column * (width + GAP)];
          const [y1, y2] = [middle(from.row), middle(row)];
          const bend = x2 - GAP / 2;
          return (
            <path
              key={`${id} ${step.id}`}
              style={{ "--wave": column } as CSSProperties}
              d={`M${String(x1)} ${String(y1)} C${String(bend)} ${String(y1)} ${String(bend)} ${String(y2)} ${String(x2)} ${String(y2)}`}
            />
          );
        }),
      )}
    </svg>
  );
}

/** The changes in order, left to right. What's in one column can happen at the same time. */
export function Roadmap({
  steps,
  onOpen,
}: {
  steps: readonly PlanStep[];
  onOpen: (step: PlanStep) => void;
}) {
  const all = placed(steps);
  const waves = Math.max(...all.map((each) => each.column)) + 1;
  // When nothing waits, they sit side by side.
  const flat = waves === 1;
  const columns = flat ? 3 : waves;
  const rows = Math.max(...all.map((each) => each.row)) + 1;
  return (
    // It scrolls sideways inside itself when there are many columns, so it takes focus.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="roadmap" role="region" aria-label="The roadmap" tabIndex={0}>
      <div className="roadmap-inside" style={{ "--columns": columns } as CSSProperties}>
        <div className="roadmap-waves" aria-hidden="true">
          {Array.from({ length: waves }, (_, column) => (
            <span key={column}>{waveName(column)}</span>
          ))}
        </div>
        <div className="roadmap-map">
          {!flat && <Lines all={all} columns={columns} rows={rows} />}
          <ol aria-label="The changes, in order">
            {all.map(({ step, column, row }) => {
              const after = step.waitsFor.map(stepNumber);
              return (
                <li
                  key={step.id}
                  className={after.length ? "waits" : undefined}
                  style={
                    {
                      ...(flat ? {} : { gridColumn: column + 1, gridRow: row + 1 }),
                      "--wave": column,
                    } as CSSProperties
                  }
                >
                  <button
                    type="button"
                    className="roadmap-step"
                    onClick={() => {
                      onOpen(step);
                    }}
                  >
                    <span className="roadmap-top">
                      <b aria-hidden="true">{stepNumber(step.id)}</b>
                      <Change change={step.change} />
                      {after.length > 0 && <small>After {list(after.map(String))}</small>}
                    </span>
                    <span className="roadmap-title">{step.title}</span>
                    <span className="roadmap-foot">
                      <span className={step.owners.length ? undefined : "missing"}>
                        {step.owners.length ? list(step.owners) : "No owner"}
                      </span>
                      {step.by && (
                        <span className={isPast(step.by) ? "late" : undefined}>
                          {isPast(step.by) ? "Overdue since" : "By"} {day(step.by)}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
