import { classes, LinkButton } from "@arch-desk/ui";
import { Server } from "lucide-react";
import { useEffect, useState } from "react";
import { type ReviewEvent, stepIn } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { PersonIcon } from "../../components/PersonIcon";

// The review as a picture: who has it, what they're doing, and how each test went. It plays the
// saved steps through once, then rests on the last. While the analysts work, it follows them.

const PLACES = [
  ["lead-analyst", "Drafter"],
  ["test-analyst", "Tester"],
  ["system", "The system"],
  ["remediation-analyst", "Remediation analyst"],
  ["compliance-analyst", "Compliance analyst"],
  ["risk-analyst", "Risk analyst"],
  ["architect", "Reviewer"],
] as const;
type Place = (typeof PLACES)[number][0];
/** Retired: only a review they worked on still shows them. */
const RETIRED: readonly Place[] = ["remediation-analyst", "compliance-analyst", "risk-analyst"];

/** The whole review plays in about this long, however many steps it has. */
const PLAY_MS = 14_000;
const pace = (n: number) => Math.min(1200, Math.max(250, PLAY_MS / n));

/** Someone who asked for no movement sees where it ended. A browser that can't say counts as one. */
const prefersStill = () =>
  typeof window.matchMedia !== "function" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Scene {
  at: Place;
  says: string;
  /** How a test on the system went. */
  outcome: string | null;
}

/** One scene for each thing that happened. Null when an agent has no place in the picture. */
function scenesOf(events: readonly ReviewEvent[]): Scene[] | null {
  const scenes: Scene[] = [];
  for (const event of events) {
    const at = event.agent?.id ?? "architect";
    if (!PLACES.some(([id]) => id === at)) return null;
    const step = stepIn(event);
    const note = event.kind === "note" && (event.data as { text?: unknown } | null)?.text;
    const says = step?.title ?? (typeof note === "string" ? note : null);
    if (!says) continue;
    const outcome = step?.outcome && step.outcome !== "info" ? step.outcome : null;
    scenes.push({ at: at as Place, says, outcome });
  }
  return scenes;
}

export function Walk({ events, live }: { events: readonly ReviewEvent[]; live: boolean }) {
  const scenes = scenesOf(events) ?? [];
  const end = scenes.length - 1;
  const [frame, setFrame] = useState(() => (live || prefersStill() ? Infinity : 0));
  const playing = !live && frame < end;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setFrame(frame + 1);
    }, pace(end));
    return () => {
      clearTimeout(timer);
    };
  }, [playing, frame, end]);
  const now = scenes[Math.min(frame, end)];
  if (!now) return null;
  const places = PLACES.filter(
    ([id]) => !RETIRED.includes(id) || scenes.some((scene) => scene.at === id),
  );
  const testing = now.at === "test-analyst" && now.outcome !== null;
  return (
    <div className={classes("gl-walk", (live || playing) && "moving")}>
      {/* Only a picture: the words are in the list under it, for a screen reader too. */}
      <ol aria-hidden="true">
        {places.map(([id, name]) => (
          <li
            key={id}
            className={classes(
              id === now.at && "on",
              id === "system" && testing && `on gl-${now.outcome ?? ""}`,
              id === "test-analyst" && testing && "sends",
            )}
          >
            {id === "system" ? (
              <span className="gl-server">
                <Server strokeWidth={1.7} />
              </span>
            ) : id === "architect" ? (
              <PersonIcon signs />
            ) : (
              <AgentIcon agent={id} />
            )}
            {name}
          </li>
        ))}
      </ol>
      <p aria-hidden="true">
        <span key={Math.min(frame, end)}>{now.says}</span>
        {!live && !playing && !prefersStill() && end > 0 && (
          <LinkButton
            className="small"
            tabIndex={-1}
            onClick={() => {
              setFrame(0);
            }}
          >
            Play it again
          </LinkButton>
        )}
      </p>
    </div>
  );
}
