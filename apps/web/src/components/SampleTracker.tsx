import { AssistantMark, Badge, type Tone } from "@arch-desk/ui";
import { Check, FileText } from "lucide-react";
import { useEffect, useState } from "react";

// The requester's sign-in picture: a sample design goes from submitted to signed, then starts again.
// It's only a picture, so screen readers skip it. With reduced motion it stays on the last step.

export const STEPS: readonly { name: string; tone: Tone; badge: string; says: string }[] = [
  { name: "Submitted", tone: "neutral", badge: "Received", says: "Your design is in" },
  {
    name: "In review",
    tone: "info",
    badge: "Checking",
    says: "Five AI architects are checking it",
  },
  { name: "Answers", tone: "warn", badge: "Over to you", says: "One question for you" },
  { name: "Decision", tone: "info", badge: "Drafted", says: "The lead architect is deciding" },
  { name: "Signed", tone: "good", badge: "Approved", says: "Signed. The record is yours to keep" },
];
const LAST = STEPS.length - 1;
const STEP_MS = 2200;

/** No moving pictures, please. A browser that can't say counts as one that said so. */
const prefersStill = () =>
  typeof window.matchMedia !== "function" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SampleTracker() {
  const [at, setAt] = useState(() => (prefersStill() ? LAST : 0));
  useEffect(() => {
    if (prefersStill()) return;
    const timer = window.setInterval(() => {
      // The end stays a little longer: one extra beat before it starts again.
      setAt((now) => (now > LAST ? 0 : now + 1));
    }, STEP_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const step = STEPS[Math.min(at, LAST)];
  if (!step) return null;
  return (
    <div className="tracker-scene" aria-hidden="true">
      <div className="tracker-card">
        <div className="tracker-head">
          <span className="tracker-file">
            <FileText size={22} strokeWidth={1.75} />
          </span>
          <span>
            <b>Claim photo reader</b>
            <small>A sample design</small>
          </span>
          <Badge tone={step.tone}>{step.badge}</Badge>
        </div>
        <ol className="tracker-steps">
          {STEPS.map(({ name }, index) => (
            <li
              key={name}
              className={index < at || at >= LAST ? "done" : index === at ? "now" : undefined}
            >
              <i>{(index < at || at >= LAST) && <Check size={15} strokeWidth={2.5} />}</i>
              {name}
            </li>
          ))}
        </ol>
      </div>
      <p className="tracker-says">
        <AssistantMark size={24} />
        <span key={step.says}>{step.says}</span>
      </p>
    </div>
  );
}
