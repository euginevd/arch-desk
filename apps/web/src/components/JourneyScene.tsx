import {
  DesignSheet,
  type Point,
  REVIEWERS,
  SceneAgent,
  SceneFrame,
  SceneGroup,
  ScenePerson,
  VIEW,
} from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Requester portal's sign-in picture. A design leaves Sam and each AI reviewer lights up as it
// gets there. Security asks a question, Sam answers, the Chief brings the findings together, and
// Alex makes the decision. With reduced motion it stays on the signed moment.

const SAM: Point = [84, 372];
const ALEX: Point = [676, 372];
const BENDS: readonly [Point, Point] = [
  [190, 156],
  [570, 156],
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

const STEPS_ALONG = 200;
const POINTS = Array.from({ length: STEPS_ALONG + 1 }, (_, index) => pointAt(index / STEPS_ALONG));

/** The AI reviewers sit in a row over the curve. The design reaches each one straight below it. */
const STOPS_AT = REVIEWERS.map(([agent], index) => {
  const x = 164 + index * 108;
  return { agent, x, at: POINTS.findIndex((point) => point[0] >= x) / STEPS_ALONG };
});
// It starts and ends beside a person, not on top of them.
const FROM = 0.1;
const TO = 0.89;
const ASKS = STOPS_AT[3]?.at ?? 0.6;
const CHIEF = STOPS_AT[4]?.at ?? 0.8;

// When each part starts, in milliseconds.
const LEAVES = 1500;
const STOPS = 5200;
const ANSWERS = 7400;
const ANSWERED = 9000;
const GOES_ON = 10_600;
const CHIEF_HAS = 11_600;
const CHIEF_DONE = 13_600;
const ARRIVES = 14_600;
const SIGNS = 16_800;
const SIGNED = 17_900;
const LOOP = 21_000;

const STEPS = [
  { until: LEAVES, says: "Sam submits a solution design" },
  { until: STOPS, says: "AI reviewers check it against the standards" },
  { until: ANSWERS, says: "Security reviewer requests clarification" },
  { until: ANSWERED, says: "Sam explains how payment references are protected" },
  { until: CHIEF_HAS, says: "Security reviewer accepts the answer" },
  { until: CHIEF_DONE, says: "Chief reviewer brings the findings together" },
  { until: SIGNS, says: "Review complete. Alex has a decision to make." },
  { until: SIGNED, says: "Alex signs the decision" },
  { until: LOOP, says: "Decision signed. Sam can go ahead." },
];

export function JourneyScene() {
  const now = useSceneClock(LOOP);
  const along =
    FROM +
    (ASKS - FROM) * between(now, LEAVES, STOPS) +
    (CHIEF - ASKS) * between(now, GOES_ON, CHIEF_HAS) +
    (TO - CHIEF) * between(now, CHIEF_DONE, ARRIVES);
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
          <path className="journey-answer" d={`M${SAM.join(" ")} L${String(atX)} ${String(atY)}`} />
        )}
      </svg>
      <SceneGroup at={[380, 20]}>AI architecture reviewers</SceneGroup>
      {STOPS_AT.map((each) => (
        <SceneAgent
          key={each.agent}
          agent={each.agent}
          at={[each.x, 78]}
          lit={now >= LEAVES && along >= each.at - 0.005}
          asks={asking && each.at === ASKS}
        />
      ))}
      <ScenePerson name="Sam" does="Solution architect" at={SAM} />
      <ScenePerson name="Alex" does="Human reviewer" at={ALEX} signs />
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
