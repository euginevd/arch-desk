import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { SectionChange } from "../api";
import { Markdown } from "../pages/design/Markdown";
import "./Differences.css";

const kind = ({ before, after }: SectionChange) =>
  before === null ? "New" : after === null ? "Taken out" : "Changed";

/** What's different between two versions, a section at a time, with both sides to read. */
export function Differences<T extends SectionChange>({
  changes,
  labels: [left, right],
  open,
  children,
}: {
  changes: readonly T[];
  /** What each side is, such as "Version 2" and "Your copy". */
  labels: readonly [string, string];
  /** The ones that start open. */
  open: (change: T) => boolean;
  /** What to do about one, under its two sides. */
  children?: (change: T) => ReactNode;
}) {
  return (
    <ul className="differences">
      {changes.map((each) => (
        <li key={each.heading}>
          <details open={open(each)}>
            <summary>
              <ChevronRight size={15} strokeWidth={2} aria-hidden="true" />
              <b>{each.heading}</b>
              <small>{kind(each)}</small>
            </summary>
            <div className="differences-both">
              <Side label={left} text={each.before} none="It wasn't there." />
              <Side label={right} text={each.after} none="It's been taken out." />
            </div>
            {children?.(each)}
          </details>
        </li>
      ))}
    </ul>
  );
}

const Side = ({ label, text, none }: { label: string; text: string | null; none: string }) => (
  <section aria-label={label}>
    <h3>{label}</h3>
    {text === null ? <p className="differences-none">{none}</p> : <Markdown text={text} drawn />}
  </section>
);
