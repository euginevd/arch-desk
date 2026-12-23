import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

interface FoldedProps {
  title: string;
  /** What's inside, in a few words. */
  says: string;
  /** Starts open, when nothing else on the page needs the person. */
  open: boolean;
  children: ReactNode;
}

/** A list that can wait. It starts folded, so Home leads with what needs the person. */
export function Folded({ title, says, open, children }: FoldedProps) {
  return (
    <details className="folded" open={open}>
      <summary>
        <h2>{title}</h2>
        <span className="muted small">{says}</span>
        <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}
