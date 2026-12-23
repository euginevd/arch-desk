import { AssistantMark, Avatar, classes } from "@arch-desk/ui";
import { AgentIcon } from "./AgentIcon";
import { between, useSceneClock } from "./scene-clock";

// The Requester portal's sign-in picture. A design leaves Sam, each AI architect lights up as it
// goes past, one stops it with a question, Sam answers, and Alex signs it. It's only a picture, so
// screen readers skip it. With reduced motion it stays on the signed moment.

type Point = readonly [number, number];
const WIDTH = 760;
const HEIGHT = 440;
const SAM: Point = [84, 352];
const ALEX: Point = [676, 352];
const BENDS: readonly [Point, Point] = [
  [180, 92],
  [580, 92],
];
const PATH = `M${SAM.join(" ")} C${BENDS.map((each) => each.join(" ")).join(" ")} ${ALEX.join(" ")}`;

/** A point on the path, from 0 at Sam to 1 at Alex. */
function pointAt(t: number): Point {
  const u = 1 - t;
  const on = (axis: 0 | 1) =>
    u ** 3 * SAM[axis] +
    3 * u * u * t * BENDS[0][axis] +
    3 * u * t * t * BENDS[1][axis] +
    t ** 3 * ALEX[axis];
  return [on(0), on(1)];
}

/** The architects sit outside the curve, each beside the point where the design reaches it. */
const ARCHITECTS = (
  [
    ["enterprise-architect", 0.24],
    ["domain-architect", 0.37],
    ["solution-architect", 0.5],
    ["security-architect", 0.63],
    ["chief-architect", 0.76],
  ] as const
).map(([agent, at]) => {
  const [x, y] = pointAt(at);
  const [nextX, nextY] = pointAt(at + 0.01);
  const length = Math.hypot(nextX - x, nextY - y);
  const away = 92;
  return {
    agent,
    at,
    x: x + ((nextY - y) / length) * away,
    y: y - ((nextX - x) / length) * away,
  };
});
// It starts and ends beside a person, not on top of them.
const FROM = 0.1;
const TO = 0.9;
const ASKS = ARCHITECTS[3]?.at ?? 0.63;

// When each part starts, in milliseconds.
const LEAVES = 1000;
const STOPS = 5000;
const ANSWERS = 6900;
const ANSWERED = 8100;
const GOES_ON = 8900;
const ARRIVES = 11_000;
const SIGNED = 12_000;
const LOOP = 15_500;

const STEPS = [
  { until: LEAVES, says: "Sam sends in a design" },
  { until: STOPS, says: "Five AI architects check it" },
  { until: ANSWERS, says: "One has a question" },
  { until: GOES_ON, says: "Sam answers" },
  { until: ARRIVES, says: "The answer checks out" },
  { until: LOOP, says: "Alex signs it off" },
];

const place = ([x, y]: Point) => ({
  left: `${String((x / WIDTH) * 100)}%`,
  top: `${String((y / HEIGHT) * 100)}%`,
});

export function JourneyScene() {
  const now = useSceneClock(LOOP, LOOP - 1);
  const along =
    FROM +
    (ASKS - FROM) * between(now, LEAVES, STOPS) +
    (TO - ASKS) * between(now, GOES_ON, ARRIVES);
  const [x, y] = pointAt(along);
  const [atX, atY] = pointAt(ASKS);
  const asking = now >= STOPS && now < ANSWERED;
  const answer = between(now, ANSWERS, ANSWERED);
  const signing = between(now, ARRIVES, SIGNED);
  const says = STEPS.find((step) => now < step.until)?.says ?? "";
  return (
    <div className="journey" aria-hidden="true">
      <div className="journey-map">
        <svg viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
          <path className="journey-path" d={PATH} />
          <path
            className="journey-trail"
            d={PATH}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - trailAt(along)}
          />
          {now >= ANSWERS && now < GOES_ON && (
            <path
              className="journey-answer"
              d={`M${SAM.join(" ")} L${String(atX)} ${String(atY)}`}
            />
          )}
        </svg>
        {ARCHITECTS.map((each) => (
          <span
            key={each.agent}
            className={classes(
              "journey-agent",
              along >= each.at - 0.02 && "lit",
              asking && each.at === ASKS && "asks",
            )}
            style={place([each.x, each.y])}
          >
            <AgentIcon agent={each.agent} />
          </span>
        ))}
        <span className="journey-person" style={place(SAM)}>
          <Avatar name="Sam Rivera" />
          Sam
        </span>
        <span className="journey-person" style={place(ALEX)}>
          <Avatar name="Alex Reid" />
          Alex
        </span>
        <svg className="journey-front" viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
          <g transform={`translate(${x.toFixed(1)} ${(y - 6).toFixed(1)})`}>
            <Page asking={asking} answered={now >= ANSWERED} signing={signing} />
          </g>
          {asking && now >= ANSWERS && (
            <g
              transform={`translate(${(SAM[0] + (atX - SAM[0]) * answer).toFixed(1)} ${(SAM[1] + (atY - SAM[1]) * answer).toFixed(1)})`}
            >
              <path
                className="journey-reply"
                d="M-17 -15h34a7 7 0 0 1 7 7v13a7 7 0 0 1 -7 7h-22l-9 8v-8h-3a7 7 0 0 1 -7 -7v-13a7 7 0 0 1 7 -7z"
              />
              <path className="journey-reply-words" d="M-13 -5h26M-13 3h16" />
            </g>
          )}
        </svg>
      </div>
      <p className="scene-says">
        <AssistantMark size={24} />
        <span key={says}>{says}</span>
      </p>
    </div>
  );
}

/** How much of the path's length is behind a point on it. The curve isn't walked at an even speed. */
function trailAt(t: number): number {
  const index = t * (LENGTHS.length - 1);
  const low = LENGTHS[Math.floor(index)] ?? 0;
  const high = LENGTHS[Math.ceil(index)] ?? low;
  return (low + (high - low) * (index % 1)) / (LENGTHS.at(-1) ?? 1);
}
const LENGTHS = Array.from({ length: 101 }).reduce<number[]>((all, _, index) => {
  const [x, y] = pointAt(index / 100);
  const [lastX, lastY] = pointAt(Math.max(0, index - 1) / 100);
  return [...all, (all.at(-1) ?? 0) + Math.hypot(x - lastX, y - lastY)];
}, []);

/** The design itself: a line turns amber while there's a question on it, and green once answered. */
function Page({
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
      <path
        className="journey-signature"
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - signing}
        d="M-22 30c5 -16 10 -14 8 -4s6 4 9 -3 5 9 9 2 6 4 16 -1"
      />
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
