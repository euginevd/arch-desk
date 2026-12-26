import { AssistantMark, classes } from "@arch-desk/ui";
import type { CSSProperties, ReactNode } from "react";
import { TEAMS } from "../teams";
import { AgentIcon } from "./AgentIcon";
import { PersonIcon } from "./PersonIcon";
import { fade } from "./scene-clock";

// What the sign-in pictures are made of. They're only pictures, so screen readers skip them.
// Nothing in one shows as done before it is: each part is worked out from where the story is up to.

/** The AI reviewers, in the order every picture has them. A person is always shown as a light circle with their role. */
export const REVIEWERS = TEAMS.architecture.agents;
export type Reviewer = (typeof REVIEWERS)[number][0];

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
  /** How long the story is. */
  loop: number;
  /** What's happening, and until when, in order. */
  steps: readonly { until: number; says: string }[];
  children: ReactNode;
}

/** The picture, with a line under it that says what's happening. */
export function SceneFrame({ now, loop, steps, children }: SceneFrameProps) {
  const says = steps.find((step) => now < step.until)?.says ?? "";
  return (
    <div className="journey" aria-hidden="true">
      <div
        className="journey-map"
        style={{ "--shown": fade(now, loop).toFixed(3) } as CSSProperties}
      >
        {children}
      </div>
      <p className="scene-says">
        <AssistantMark size={24} />
        <span key={says}>{says}</span>
      </p>
    </div>
  );
}

const NAMES: ReadonlyMap<Reviewer, string> = new Map(REVIEWERS);

interface SceneAgentProps {
  agent: Reviewer;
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

/** Something that's looked at along the way, drawn like a reviewer. */
export function SceneCheck({
  icon,
  at,
  lit,
  asks,
  children,
}: Omit<SceneAgentProps, "agent"> & { icon: ReactNode; children: ReactNode }) {
  return (
    <span className={classes("journey-agent", lit && "lit", asks && "asks")} style={place(at)}>
      <span className="agent-icon">{icon}</span>
      {children}
    </span>
  );
}

interface ScenePersonProps {
  name: string;
  /** What they do here. */
  does: string;
  at: Point;
  signs?: boolean;
}

export function ScenePerson({ name, does, at, signs }: ScenePersonProps) {
  return (
    <span className="journey-person" style={place(at)}>
      <PersonIcon signs={signs} />
      <b>{name}</b>
      <small>{does}</small>
    </span>
  );
}

/** What a group in the picture is. */
export function SceneGroup({ at, children }: { at: Point; children: ReactNode }) {
  return (
    <span className="scene-group" style={place(at)}>
      {children}
    </span>
  );
}

export type StepState = "waiting" | "now" | "done";

/** Something a person does or picks. It's plain until its turn. */
export function SceneStep({
  at,
  state,
  children,
}: {
  at: Point;
  state: StepState;
  children: ReactNode;
}) {
  return (
    <span className={classes("scene-step", state)} style={place(at)}>
      {children}
    </span>
  );
}

/** What something in the picture is, where it isn't an agent or a person. */
export function SceneLabel({
  at,
  shown = true,
  children,
}: {
  at: Point;
  shown?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={classes("scene-label", !shown && "hidden")} style={place(at)}>
      {children}
    </span>
  );
}

/** A curve between two rows of a picture, and where something is along it, from 0 to 1. */
export function swing([fromX, fromY]: Point, [toX, toY]: Point) {
  const bend = (fromY + toY) / 2;
  return {
    d: `M${String(fromX)} ${String(fromY)}C${String(fromX)} ${String(bend)} ${String(toX)} ${String(bend)} ${String(toX)} ${String(toY)}`,
    at: (t: number): Point => {
      const u = 1 - t;
      const on = (from: number, near: number, far: number, to: number) =>
        u ** 3 * from + 3 * u * u * t * near + 3 * u * t * t * far + t ** 3 * to;
      return [on(fromX, fromX, toX, toX), on(fromY, bend, bend, toY)];
    },
  };
}

/** A name being signed. */
export function SceneSignature({ drawn }: { drawn: number }) {
  if (drawn === 0) return null;
  return (
    <path
      className="journey-signature"
      pathLength={1}
      strokeDasharray="1"
      strokeDashoffset={1 - drawn}
      d="M-22 30c5 -16 10 -14 8 -4s6 4 9 -3 5 9 9 2 6 4 16 -1"
    />
  );
}

/** On a corner: an amber question, or a green tick. */
export function SceneMark({
  at,
  kind,
  says = "?",
}: {
  at: Point;
  kind: "asks" | "signed";
  says?: string;
}) {
  return (
    <g
      className={classes("journey-mark", kind === "signed" && "signed")}
      transform={`translate(${at.join(" ")})`}
    >
      <circle r="14" />
      {kind === "signed" ? (
        <path d="M-6 0l4 4 8 -8" />
      ) : (
        <text textAnchor="middle" y="6">
          {says}
        </text>
      )}
    </g>
  );
}

/** The design itself: a line turns amber while there's a question on it, and green once answered. */
export function DesignSheet({
  asking,
  answered,
  signing = 0,
}: {
  asking?: boolean;
  answered?: boolean;
  signing?: number;
}) {
  return (
    <g className="journey-page">
      <rect x="-34" y="-43" width="68" height="86" rx="9" />
      <path className="journey-lines" d="M-22 -28h28M-22 -16h44M-22 8h34" />
      <path
        className={classes("journey-line", asking && "asked", answered && "answered")}
        d="M-22 -4h40"
      />
      <SceneSignature drawn={signing} />
      {asking && <SceneMark at={[34, -43]} kind="asks" />}
      {signing === 1 && <SceneMark at={[34, -43]} kind="signed" />}
    </g>
  );
}
