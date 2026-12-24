import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { classes } from "./classes";

interface StepsProps {
  /** Names the list for screen readers. */
  label: string;
  steps: readonly string[];
  /** The step happening now, counted from 0. Past the end means every step is done. */
  current: number;
}

const STATE = { done: "done", now: "in progress", next: "not started" };

/** The stages in a row, with how far it's got. */
export function Steps({ label, steps, current }: StepsProps) {
  return (
    <ol className="steps" aria-label={label}>
      {steps.map((step, at) => {
        const state = at < current ? "done" : at === current ? "now" : "next";
        return (
          <li
            key={step}
            className={classes("step", state)}
            aria-current={state === "now" ? "step" : undefined}
          >
            <span className="step-dot" aria-hidden="true">
              {state === "done" && <Check size={10} strokeWidth={3} />}
            </span>
            {step}
            <span className="visually-hidden">, {STATE[state]}</span>
          </li>
        );
      })}
    </ol>
  );
}

interface TimelineProps {
  label: string;
  /** Oldest first. `next` is one that hasn't happened yet. */
  items: readonly { title: ReactNode; detail?: ReactNode; next?: boolean }[];
}

/** What happened, in order. */
export function Timeline({ label, items }: TimelineProps) {
  return (
    <ol className="timeline" aria-label={label}>
      {items.map(({ title, detail, next }, at) => (
        <li key={at} className={next ? "next" : undefined}>
          {title}
          {detail && <small>{detail}</small>}
        </li>
      ))}
    </ol>
  );
}
