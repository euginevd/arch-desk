import { Check } from "lucide-react";
import type { ReactNode } from "react";
import "./Steps.css";

interface StepProps {
  /** Its number, which turns into a tick. */
  n: number;
  is: "done" | "now" | "later";
  title: string;
  says: ReactNode;
  children?: ReactNode;
}

/** One thing to do, in a numbered list of them. */
export const Step = ({ n, is, title, says, children }: StepProps) => (
  <li className={is} aria-current={is === "now" ? "step" : undefined}>
    <span className="step-mark" aria-hidden="true">
      {is === "done" ? <Check size={15} strokeWidth={2.5} /> : n}
    </span>
    <div>
      <h2>
        {title}
        {is === "done" && <span className="visually-hidden">, done</span>}
      </h2>
      <p>{says}</p>
      {children && <div className="step-do">{children}</div>}
    </div>
  </li>
);

export const Steps = ({ label, children }: { label: string; children: ReactNode }) => (
  <ol className="to-do" aria-label={label}>
    {children}
  </ol>
);
