import { IconButton } from "@arch-desk/ui";
import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import "./Ideas.css";

const SHOWN = 3;
/** Long enough to read all three. */
const EVERY_MS = 7000;

const still = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Three questions worth asking, out of a few. They change by themselves, one at a time, until the
 * person pauses them. They wait while someone is pointing at one or has the keyboard on it, and
 * never move for a person who asked for less motion.
 */
export function Ideas({
  ideas,
  onAsk,
}: {
  ideas: readonly string[];
  onAsk: (question: string) => void;
}) {
  const [turn, setTurn] = useState(0);
  const [paused, setPaused] = useState(still);
  const [held, setHeld] = useState(false);
  const moves = ideas.length > SHOWN;
  useEffect(() => {
    if (!moves || paused || held) return;
    const timer = setInterval(() => {
      if (!document.hidden) setTurn((now) => now + 1);
    }, EVERY_MS);
    return () => {
      clearInterval(timer);
    };
  }, [moves, paused, held]);
  // Each place takes its turn to change, so two of the three stay put.
  const shown = Array.from({ length: Math.min(SHOWN, ideas.length) }, (_, place) => {
    const last = turn - 1 - ((((turn - 1 - place) % SHOWN) + SHOWN) % SHOWN);
    return last < 0 ? place : (SHOWN + last) % ideas.length;
  });
  return (
    // They only hold the questions still while someone is over them. The questions are buttons.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="ideas"
      onMouseEnter={() => {
        setHeld(true);
      }}
      onMouseLeave={() => {
        setHeld(false);
      }}
      onFocus={() => {
        setHeld(true);
      }}
      onBlur={() => {
        setHeld(false);
      }}
    >
      <ul aria-label="Questions to ask">
        {shown.map((at) => (
          <li key={ideas[at]}>
            <button
              type="button"
              onClick={() => {
                onAsk(ideas[at] ?? "");
              }}
            >
              {ideas[at]}
            </button>
          </li>
        ))}
      </ul>
      {moves && (
        <IconButton
          label={paused ? "Keep changing the questions" : "Stop the questions changing"}
          onClick={() => {
            setPaused(!paused);
          }}
        >
          {paused ? (
            <Play size={14} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Pause size={14} strokeWidth={2} aria-hidden="true" />
          )}
        </IconButton>
      )}
    </div>
  );
}
