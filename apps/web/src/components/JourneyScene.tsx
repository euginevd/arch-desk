import { DesignSheet, type Point, SceneAgent, SceneFrame, ScenePerson, VIEW } from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Requester portal's sign-in picture. A design leaves Sam, each AI architect lights up as it
// goes past, one stops it with a question, Sam answers, and Alex signs it. It's only a picture, so
// screen readers skip it. With reduced motion it stays on the signed moment.

const SAM: Point = [84, 408];
const ALEX: Point = [676, 408];
const BENDS: readonly [Point, Point] = [
  [180, 158],
  [580, 158],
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
  const away = 128;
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
  return (
    <SceneFrame now={now} steps={STEPS}>
      <svg viewBox={VIEW}>
        <path className="journey-path" d={PATH} />
        <path
          className="journey-trail"
          d={PATH}
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - trailAt(along)}
        />
        {now >= ANSWERS && now < GOES_ON && (
          <path className="journey-answer" d={`M${SAM.join(" ")} L${String(atX)} ${String(atY)}`} />
        )}
      </svg>
      {ARCHITECTS.map((each) => (
        <SceneAgent
          key={each.agent}
          agent={each.agent}
          at={[each.x, each.y]}
          lit={along >= each.at - 0.02}
          asks={asking && each.at === ASKS}
        />
      ))}
      <ScenePerson name="Sam" at={SAM} />
      <ScenePerson name="Alex" at={ALEX} signs />
      <svg className="journey-front" viewBox={VIEW}>
        <g transform={`translate(${x.toFixed(1)} ${(y - 6).toFixed(1)})`}>
          <DesignSheet asking={asking} answered={now >= ANSWERED} signing={signing} />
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
