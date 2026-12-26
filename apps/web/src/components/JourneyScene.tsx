import { Clock, Copy, Recycle, Route, ScrollText } from "lucide-react";
import {
  DesignSheet,
  type Point,
  SceneCheck,
  SceneFrame,
  SceneGroup,
  ScenePerson,
  VIEW,
} from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Requester portal's sign-in picture. A request leaves Maeve and each check lights up as it gets
// there. The desk asks what it takes today, Maeve answers, the path comes together, and Ruth decides.
// With reduced motion it stays on the moment it's backed.

const MAEVE: Point = [84, 372];
const RUTH: Point = [676, 372];
const BENDS: readonly [Point, Point] = [
  [190, 156],
  [570, 156],
];
const PATH = `M${MAEVE.join(" ")} C${BENDS.map((each) => each.join(" ")).join(" ")} ${RUTH.join(" ")}`;

/** A point on the path, from 0 at Maeve to 1 at Ruth. */
function pointAt(t: number): Point {
  const u = 1 - t;
  const on = (axis: 0 | 1) =>
    u ** 3 * MAEVE[axis] +
    3 * u * u * t * BENDS[0][axis] +
    3 * u * t * t * BENDS[1][axis] +
    t ** 3 * RUTH[axis];
  return [on(0), on(1)];
}

const STEPS_ALONG = 200;
const POINTS = Array.from({ length: STEPS_ALONG + 1 }, (_, index) => pointAt(index / STEPS_ALONG));

/** What's looked at, in a row over the curve. The request reaches each one straight below it. */
const CHECKS = [
  ["Duplicates", Copy],
  ["Reuse", Recycle],
  ["Rules", ScrollText],
  ["Cost today", Clock],
  ["Path", Route],
] as const;
const STOPS_AT = CHECKS.map(([name, Icon], index) => {
  const x = 164 + index * 108;
  return { name, Icon, x, at: POINTS.findIndex((point) => point[0] >= x) / STEPS_ALONG };
});
// It starts and ends beside a person, not on top of them.
const FROM = 0.1;
const TO = 0.89;
const ASKS = STOPS_AT[3]?.at ?? 0.6;
const PATH_AT = STOPS_AT[4]?.at ?? 0.8;

// When each part starts, in milliseconds.
const LEAVES = 1500;
const STOPS = 5200;
const ANSWERS = 7400;
const ANSWERED = 9000;
const GOES_ON = 10_600;
const PATH_READ = 11_600;
const PATH_DONE = 13_600;
const ARRIVES = 14_600;
const SIGNS = 16_800;
const SIGNED = 17_900;
const LOOP = 21_000;

const STEPS = [
  { until: LEAVES, says: "Maeve says what she'd like to change" },
  { until: STOPS, says: "The desk looks at past requests, what we have and the rules" },
  { until: ANSWERS, says: "The desk asks how long it takes today" },
  { until: ANSWERED, says: "Maeve says how often it comes up" },
  { until: PATH_READ, says: "The desk works out the hours a year" },
  { until: PATH_DONE, says: "The page shows who has to agree next" },
  { until: SIGNS, says: "It's with Ruth. She has a decision to make." },
  { until: SIGNED, says: "Ruth backs it" },
  { until: LOOP, says: "Backed, and ready for a business case" },
];

export function JourneyScene() {
  const now = useSceneClock(LOOP);
  const along =
    FROM +
    (ASKS - FROM) * between(now, LEAVES, STOPS) +
    (PATH_AT - ASKS) * between(now, GOES_ON, PATH_READ) +
    (TO - PATH_AT) * between(now, PATH_DONE, ARRIVES);
  const [x, y] = pointAt(along);
  const [atX, atY] = pointAt(ASKS);
  const asking = now >= STOPS && now < ANSWERED;
  const answer = between(now, ANSWERS, ANSWERED);
  return (
    <SceneFrame now={now} loop={LOOP} steps={STEPS}>
      <svg viewBox={VIEW}>
        <path className="journey-path" d={PATH} />
        <path
          className="journey-trail"
          d={PATH}
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - trailAt(along)}
        />
        {asking && now >= ANSWERS && (
          <path
            className="journey-answer"
            d={`M${MAEVE.join(" ")} L${String(atX)} ${String(atY)}`}
          />
        )}
      </svg>
      <SceneGroup at={[380, 20]}>Checked before anyone is asked</SceneGroup>
      {STOPS_AT.map((each) => (
        <SceneCheck
          key={each.name}
          icon={<each.Icon strokeWidth={1.7} />}
          at={[each.x, 78]}
          lit={now >= LEAVES && along >= each.at - 0.005}
          asks={asking && each.at === ASKS}
        >
          {each.name}
        </SceneCheck>
      ))}
      <ScenePerson name="Maeve" does="Asks" at={MAEVE} />
      <ScenePerson name="Ruth" does="Executive sponsor" at={RUTH} signs />
      <svg className="journey-front" viewBox={VIEW}>
        <g transform={`translate(${x.toFixed(1)} ${(y - 4).toFixed(1)})`}>
          <DesignSheet
            asking={asking}
            answered={now >= ANSWERED}
            signing={between(now, SIGNS, SIGNED)}
          />
        </g>
        {asking && now >= ANSWERS && (
          <g
            transform={`translate(${(MAEVE[0] + (atX - MAEVE[0]) * answer).toFixed(1)} ${(MAEVE[1] + (atY - MAEVE[1]) * answer).toFixed(1)})`}
          >
            <path
              className="journey-reply"
              d="M-17 -15h34a7 7 0 0 1 7 7v13a7 7 0 0 1 -7 7h-22l-9 8v-8h-3a7 7 0 0 1 -7 -7v-13a7 7 0 0 1 7 -7z"
            />
            <path className="journey-reply-words" d="M-13 -5h26M-13 3h16" />
          </g>
        )}
      </svg>
    </SceneFrame>
  );
}

/** How much of the path's length is behind a point on it. The curve isn't walked at an even speed. */
function trailAt(t: number): number {
  const index = t * STEPS_ALONG;
  const low = LENGTHS[Math.floor(index)] ?? 0;
  const high = LENGTHS[Math.ceil(index)] ?? low;
  return (low + (high - low) * (index % 1)) / (LENGTHS.at(-1) ?? 1);
}
const LENGTHS = POINTS.reduce<number[]>((all, [x, y], index) => {
  const [lastX, lastY] = POINTS[Math.max(0, index - 1)] ?? [x, y];
  return [...all, (all.at(-1) ?? 0) + Math.hypot(x - lastX, y - lastY)];
}, []);
