import { classes } from "@arch-desk/ui";
import {
  type Point,
  REVIEWERS,
  SceneAgent,
  SceneFrame,
  SceneGroup,
  SceneLabel,
  SceneMark,
  ScenePerson,
  SceneStep,
  type StepState,
  VIEW,
} from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Admin portal's sign-in picture. The reviewers are evaluated on one AI model and the Solution
// reviewer falls below the quality threshold. Jordan looks into it, evaluates them all on another
// model, and switches once every one of them meets the threshold. That's how Settings works: a model
// that missed the threshold has no way to be switched on.

const JORDAN: Point = [78, 404];
const FIRST = 196;
const GAP = 122;
const BASE = 334;
const FULL = 130;
const THRESHOLD = 80;
/** How high a score out of 100 stands. */
const high = (score: number) => (score / 100) * FULL;

/** Each one's score on the first model, and on the second. */
const SCORES = [
  [88, 91],
  [90, 89],
  [67, 88],
  [86, 90],
  [92, 93],
] as const;
const BARS = REVIEWERS.map(([agent], index) => {
  const [a, b] = SCORES[index] ?? [0, 0];
  return { agent, a, b, x: FIRST + index * GAP };
});
const LAST = FIRST + GAP * 4;

// When each part starts, in milliseconds. The reviewers are scored one after another.
const A_GOES = 1500;
const EACH = 720;
const A_ENDS = A_GOES + EACH * 5;
const LOOKS = 7600;
const B_COMES = 10_200;
const B_GOES = 11_000;
const B_ENDS = B_GOES + EACH * 5;
const SWITCHES = 16_400;
const SWITCHED = 17_800;
const LOOP = 21_000;

const STEPS = [
  { until: A_GOES, says: "Jordan opens the evaluation scores" },
  { until: A_ENDS, says: "Each AI reviewer is evaluated" },
  { until: LOOKS, says: "Solution reviewer is below the quality threshold" },
  { until: B_COMES, says: "Jordan looks into what the Solution reviewer missed" },
  { until: B_ENDS, says: "Jordan evaluates them all on AI model B" },
  { until: SWITCHES, says: "Every reviewer meets the threshold on AI model B" },
  { until: SWITCHED, says: "Jordan switches the reviewers to AI model B" },
  { until: LOOP, says: "AI model B is in use" },
];

/** What Jordan does about it, and when each one starts and ends. */
const ACTIONS = [
  { says: "Review scores", x: 236, from: LOOKS, until: B_COMES },
  { says: "Check another model", x: 414, from: B_COMES, until: B_ENDS },
  { says: "Switch model", x: 590, from: SWITCHES, until: SWITCHED },
] as const;
const END = 690;

export function ModelScene() {
  const now = useSceneClock(LOOP);
  const second = now >= B_COMES;
  // The first model's scores go down before the second's come up.
  const clearing = 1 - between(now, B_COMES, B_GOES - 200);
  const bars = BARS.map(({ agent, a, b, x }, index) => {
    const from = (second ? B_GOES : A_GOES) + index * EACH;
    const got = between(now, from, from + EACH);
    const score = now >= B_GOES - 200 ? b : a;
    const scored = second && now < B_GOES ? clearing === 1 : got === 1;
    return {
      agent,
      x,
      score,
      scored,
      height: high(score) * (second && now < B_GOES ? clearing : got),
      low: score < THRESHOLD && (second || got === 1),
      lit: now >= A_GOES + index * EACH,
    };
  });
  return (
    <SceneFrame now={now} loop={LOOP} steps={STEPS}>
      <svg viewBox={VIEW}>
        {bars.map(({ agent, x, low, height }) => (
          <g key={agent} className={classes("scene-score", low && "low")}>
            {low && (
              <rect className="scene-low" x={x - 48} y="168" width="96" height="178" rx="12" />
            )}
            <rect x={x - 16} y={BASE - FULL} width="32" height={FULL} rx="9" />
            {height > 2 && (
              <rect
                className="scene-score-got"
                x={x - 16}
                y={BASE - height}
                width="32"
                height={height}
                rx={Math.min(9, height / 2)}
              />
            )}
          </g>
        ))}
        <path
          className="scene-pass"
          d={`M${String(FIRST - 46)} ${String(BASE - high(THRESHOLD))}H${String(LAST + 46)}`}
        />
        <path className="journey-path" d={`M${JORDAN.join(" ")}H${String(END)}`} />
        {ACTIONS.map(({ says, x, from }, index) => {
          const start = ACTIONS[index - 1]?.x ?? JORDAN[0];
          const drawn = between(now, from, from + 500);
          if (drawn === 0) return null;
          return (
            <path
              key={says}
              className="journey-trail"
              d={`M${String(start)} ${String(JORDAN[1])}h${((x - start) * drawn).toFixed(1)}`}
            />
          );
        })}
        {now >= SWITCHED && (
          <path
            className="journey-trail"
            d={`M${String(ACTIONS[2].x)} ${String(JORDAN[1])}H${String(END)}`}
          />
        )}
      </svg>
      <SceneGroup at={[FIRST + GAP * 2, 20]}>
        Evaluation scores <span>AI model {now >= B_GOES - 200 ? "B" : "A"}</span>
      </SceneGroup>
      {bars.map(({ agent, x, lit, low }) => (
        <SceneAgent key={agent} agent={agent} at={[x, 78]} lit={lit} asks={low} />
      ))}
      {bars.map(({ agent, x, score, scored, low }) => (
        <SceneLabel key={agent} at={[x, 188]} shown={scored}>
          <b className={low ? "low" : undefined}>{score}</b>
        </SceneLabel>
      ))}
      <SceneLabel at={[76, BASE - high(THRESHOLD)]}>
        Quality
        <br />
        threshold ({THRESHOLD})
      </SceneLabel>
      <ScenePerson name="Jordan" does="Platform administrator" at={JORDAN} />
      {ACTIONS.map(({ says, x, from, until }) => (
        <SceneStep key={says} at={[x, JORDAN[1]]} state={stateAt(now, from, until)}>
          {says}
        </SceneStep>
      ))}
      <svg className="journey-front" viewBox={VIEW}>
        {now >= SWITCHED && <SceneMark at={[END, JORDAN[1]]} kind="signed" />}
      </svg>
    </SceneFrame>
  );
}

const stateAt = (now: number, from: number, until: number): StepState =>
  now < from ? "waiting" : now < until ? "now" : "done";
