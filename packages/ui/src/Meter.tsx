import type { Tone } from "./Badge";
import { classes } from "./classes";

interface MeterProps {
  /** What it measures. */
  label: string;
  value: number;
  max?: number;
  tone?: Extract<Tone, "accent" | "good" | "warn" | "bad">;
}

/** How much of the whole. The fill is drawn in SVG, because the CSP refuses inline styles. */
export function Meter({ label, value, max = 100, tone = "accent" }: MeterProps) {
  const now = Math.min(Math.max(value, 0), max);
  return (
    <div
      className={classes("meter", tone !== "accent" && `meter-${tone}`)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now}
    >
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
        <rect width={max > 0 ? (now / max) * 100 : 0} height="6" />
      </svg>
    </div>
  );
}
