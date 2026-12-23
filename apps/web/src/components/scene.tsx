import { AssistantMark, classes } from "@arch-desk/ui";
import type { ReactNode } from "react";
import { TEAMS } from "../teams";
import { AgentIcon } from "./AgentIcon";
import { PersonIcon } from "./PersonIcon";

// What the sign-in pictures are made of. They're only pictures, so screen readers skip them.

/** A place in a picture, across and down. */
export type Point = readonly [number, number];
const WIDTH = 760;
const HEIGHT = 500;
export const VIEW = `0 0 ${String(WIDTH)} ${String(HEIGHT)}`;

const place = ([x, y]: Point) => ({
  left: `${String((x / WIDTH) * 100)}%`,
  top: `${String((y / HEIGHT) * 100)}%`,
});

interface SceneFrameProps {
  now: number;
  /** What's happening, and until when, in order. */
  steps: readonly { until: number; says: string }[];
  children: ReactNode;
}

/** The picture, with a line under it that says what's happening. */
export function SceneFrame({ now, steps, children }: SceneFrameProps) {
  const says = steps.find((step) => now < step.until)?.says ?? "";
  return (
    <div className="journey" aria-hidden="true">
      <div className="journey-map">{children}</div>
      <p className="scene-says">
        <AssistantMark size={24} />
        <span key={says}>{says}</span>
      </p>
    </div>
  );
}

const NAMES = new Map<string, string>(
  Object.values(TEAMS).flatMap((team): (readonly [string, string])[] => [...team.agents]),
);

interface SceneAgentProps {
  agent: string;
  at: Point;
  lit?: boolean;
  /** It needs something from a person. */
  asks?: boolean;
}

export function SceneAgent({ agent, at, lit, asks }: SceneAgentProps) {
  return (
    <span className={classes("journey-agent", lit && "lit", asks && "asks")} style={place(at)}>
      <AgentIcon agent={agent} />
      {NAMES.get(agent)}
    </span>
  );
}

export function ScenePerson({ name, at, signs }: { name: string; at: Point; signs?: boolean }) {
  return (
    <span className="journey-person" style={place(at)}>
      <PersonIcon signs={signs} />
      {name}
    </span>
  );
}

/** The design itself: a line turns amber while there's a question on it, and green once answered. */
export function DesignSheet({
  asking,
  answered,
  signing,
}: {
  asking: boolean;
  answered: boolean;
  signing: number;
}) {
  return (
    <g className="journey-page">
      <rect x="-34" y="-43" width="68" height="86" rx="9" />
      <path className="journey-lines" d="M-22 -28h28M-22 -16h44M-22 8h34" />
      <path
        className={classes("journey-line", asking && "asked", answered && "answered")}
        d="M-22 -4h40"
      />
      {signing > 0 && (
        <path
          className="journey-signature"
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - signing}
          d="M-22 30c5 -16 10 -14 8 -4s6 4 9 -3 5 9 9 2 6 4 16 -1"
        />
      )}
      {asking && (
        <g className="journey-mark" transform="translate(34 -43)">
          <circle r="14" />
          <text textAnchor="middle" y="6">
            ?
          </text>
        </g>
      )}
      {signing === 1 && (
        <g className="journey-mark signed" transform="translate(34 -43)">
          <circle r="14" />
          <path d="M-6 0l4 4 8 -8" />
        </g>
      )}
    </g>
  );
}
