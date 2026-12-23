import type { ReactNode } from "react";
import { classes } from "./classes";

interface TableProps {
  /** What the table lists. Screen readers hear it, and it names the scrolling region. */
  label: string;
  className?: string;
  /** On a phone each row is a small block. Give each cell a data-label, its column's heading. */
  stacks?: boolean;
  children: ReactNode;
}

/** A table that scrolls sideways inside its card, never the page. */
export function Table({ label, className, stacks, children }: TableProps) {
  return (
    // A scrollable region takes focus, so a keyboard can scroll it (WCAG 2.1.1).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table className={classes("table", stacks && "stacks", className)} aria-label={label}>
        {children}
      </table>
    </div>
  );
}
