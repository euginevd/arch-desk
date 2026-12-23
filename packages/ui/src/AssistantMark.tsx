import { useId } from "react";
import { classes } from "./classes";

interface AssistantMarkProps {
  size?: number;
  /** The assistant is thinking: the steps light up one by one. */
  working?: boolean;
  /** Something is on its way: the whole stair breathes. */
  loading?: boolean;
}

const CENTRE = 24;
const STEPS = 5;
/** Degrees each step takes up, and where the first one starts. The last sixth is the way in. */
const SWEEP = 60;
const START = -161;
/** How far each step leans round by its outer edge, as the steps of a winding stair do. */
const LEAN = 22;

interface Shape {
  /** Where every step's tip and outer edge are. They're one size: growing steps look like a snail. */
  inner: number;
  outer: number;
  gap: number;
  /** How far the tip and the corners are rounded. */
  corner: number;
  /** The white dot. */
  dot: number;
}

const LARGE: Shape = { inner: 6, outer: 15.2, gap: 1.8, corner: 1.5, dot: 2.7 };
/** For a button or a line of text: longer steps and wider gaps, so five still read as five. */
const SMALL: Shape = { inner: 6.8, outer: 19.4, gap: 2.6, corner: 1.5, dot: 3.8 };
const SMALL_UP_TO = 28;

type Point = readonly [x: number, y: number];

function point(radius: number, degrees: number): Point {
  const angle = (degrees * Math.PI) / 180;
  return [CENTRE + radius * Math.sin(angle), CENTRE - radius * Math.cos(angle)];
}

const at = ([x, y]: Point) => `${x.toFixed(2)} ${y.toFixed(2)}`;

/** The control point of the curve from one point to another through a third, halfway along. */
const bend = (from: Point, through: Point, to: Point): Point => [
  2 * through[0] - (from[0] + to[0]) / 2,
  2 * through[1] - (from[1] + to[1]) / 2,
];

/**
 * One step seen from above: a rounded tip by the dot, widening to a rounded outer edge. It's drawn
 * smaller by the corner, and its outline, twice that wide, brings it back to size and rounds it.
 */
function step(shape: Shape, index: number): string {
  const inner = shape.inner + shape.corner;
  const outer = shape.outer - shape.corner;
  const middle = (inner + outer) / 2;
  const centre = START + (index + 0.5) * SWEEP;
  const wide = SWEEP / 2 - (((shape.gap / 2 + shape.corner) / outer) * 180) / Math.PI;
  /** A step's sides are nearly straight, so halfway out it's half as wide. */
  const half = (wide * outer) / (2 * middle);

  const tip = point(inner, centre);
  const from = point(outer, centre + LEAN - wide);
  const to = point(outer, centre + LEAN + wide);
  const out = bend(tip, point(middle, centre + LEAN / 2 - half), from);
  const back = bend(to, point(middle, centre + LEAN / 2 + half), tip);
  return [
    `M${at(tip)}`,
    `Q${at(out)} ${at(from)}`,
    `A${outer} ${outer} 0 0 1 ${at(to)}`,
    `Q${at(back)} ${at(tip)}Z`,
  ].join("");
}

const steps = (shape: Shape) => Array.from({ length: STEPS }, (_, index) => step(shape, index));
const LARGE_STEPS = steps(LARGE);
const SMALL_STEPS = steps(SMALL);

/**
 * The assistant's own mark: a spiral stair from above, five steps for the AI architects round a
 * white dot for the person. It's never the logo. The steps light up once when it appears and when
 * its button is pointed at, then it stays still. Nothing in it spins.
 */
export function AssistantMark({ size = 22, working = false, loading = false }: AssistantMarkProps) {
  const id = useId();
  const disc = `${id}-disc`;
  const teal = `${id}-teal`;
  const small = size <= SMALL_UP_TO;
  const shape = small ? SMALL : LARGE;
  return (
    <svg
      className={classes("assistant-mark", working && "working", loading && "loading-mark")}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={disc} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3a39" />
          <stop offset="1" stopColor="#101716" />
        </linearGradient>
        <linearGradient id={teal} gradientUnits="userSpaceOnUse" x1="12" y1="34" x2="36" y2="16">
          <stop offset="0" stopColor="#38a8ac" />
          <stop offset="1" stopColor="#86dfdb" />
        </linearGradient>
      </defs>
      <circle cx={CENTRE} cy={CENTRE} r="24" fill={`url(#${disc})`} />
      <g
        className="stair"
        fill={`url(#${teal})`}
        stroke={`url(#${teal})`}
        strokeWidth={shape.corner * 2}
        strokeLinejoin="round"
      >
        {(small ? SMALL_STEPS : LARGE_STEPS).map((d, index) => (
          <path key={d} className={`step step-${index + 1}`} d={d} />
        ))}
      </g>
      <circle cx={CENTRE} cy={CENTRE} r={shape.dot} fill="#fff" />
    </svg>
  );
}
