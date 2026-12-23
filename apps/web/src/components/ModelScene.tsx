import { classes } from "@arch-desk/ui";
import {
  type Point,
  SceneAgent,
  SceneFrame,
  SceneLabel,
  SceneMark,
  ScenePerson,
  VIEW,
} from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Admin portal's sign-in picture. Jordan tests a model on the five architects and one misses its
// pass mark, so Jordan tests another. All five pass, and only then can Jordan switch to it. That's
// how Settings works: a model that missed a pass mark has no way to be switched on.

const JORDAN: Point = [66, 410];
const FIRST = 190;
const GAP = 125;
const BASE = 340;
/** How high the pass mark is, and how high each architect's score goes with each model. */
const PASS = 78;
const FULL = 142;
const ARCHITECTS = [
  { agent: "chief-architect", a: 102, b: 112 },
  { agent: "enterprise-architect", a: 116, b: 106 },
  { agent: "domain-architect", a: 94, b: 118 },
  { agent: "solution-architect", a: 48, b: 104 },
  { agent: "security-architect", a: 108, b: 122 },
].map((each, index) => ({ ...each, x: FIRST + index * GAP }));
const LAST = FIRST + GAP * 4;

// When each part starts, in milliseconds.
const A_GOES = 900;
const A_ENDS = 4600;
const B_COMES = 7000;
const B_GOES = 8000;
const B_ENDS = 11_700;
const SWITCHED = 13_200;
const LOOP = 16_000;

const STEPS = [
  { until: A_GOES, says: "Jordan checks model A" },
  { until: A_ENDS, says: "Each architect gets a score" },
  { until: B_COMES, says: "One misses its pass mark" },
  { until: B_ENDS, says: "So Jordan checks model B" },
  { until: SWITCHED - 200, says: "All five pass" },
  { until: LOOP, says: "Jordan switches to model B" },
];

/** Where a model is on its way past the architects. */
const xAt = (now: number, from: number, until: number) =>
  JORDAN[0] + 74 + (LAST - JORDAN[0] - 74) * between(now, from, until);

export function ModelScene() {
  const now = useSceneClock(LOOP, LOOP - 1);
  const second = now >= B_COMES;
  const x = second ? xAt(now, B_GOES, B_ENDS) : xAt(now, A_GOES, A_ENDS);
  const missed = now >= A_ENDS && !second;
  // The first model's scores go down before the second's come up.
  const clearing = 1 - between(now, B_COMES, B_GOES - 200);
  return (
    <SceneFrame now={now} steps={STEPS}>
      <svg viewBox={VIEW}>
        <path className="journey-path" d={`M${JORDAN.join(" ")}H${String(LAST)}`} />
        <path className="journey-trail" d={`M${JORDAN.join(" ")}H${x.toFixed(1)}`} />
        {ARCHITECTS.map(({ agent, a, b, x: at }) => {
          const reached = between(x, at - 62, at);
          const height =
            second && now >= B_GOES - 200 ? b * reached : a * (second ? clearing : reached);
          const low = height > 0 && (second ? clearing > 0 : missed) && a < PASS;
          return (
            <g key={agent} className={classes("scene-score", low && "low")}>
              <rect x={at - 17} y={BASE - FULL} width="34" height={FULL} rx="10" />
              {height > 2 && (
                <rect
                  className="scene-score-got"
                  x={at - 17}
                  y={BASE - height}
                  width="34"
                  height={height}
                  rx={Math.min(10, height / 2)}
                />
              )}
            </g>
          );
        })}
        <path
          className="scene-pass"
          d={`M${String(FIRST - 44)} ${String(BASE - PASS)}H${String(LAST + 44)}`}
        />
      </svg>
      {ARCHITECTS.map(({ agent, a, x: at }) => (
        <SceneAgent
          key={agent}
          agent={agent}
          at={[at, 84]}
          lit={x >= at - 24}
          asks={missed && a < PASS}
        />
      ))}
      <SceneLabel at={[80, BASE - PASS]}>Pass mark</SceneLabel>
      <ScenePerson name="Jordan" at={JORDAN} />
      <svg className="journey-front" viewBox={VIEW}>
        <g
          className={classes("scene-model", second && "second")}
          transform={`translate(${x.toFixed(1)} ${String(JORDAN[1])})`}
        >
          <path d="M-12 -34v68M0 -34v68M12 -34v68M-34 -12h68M-34 0h68M-34 12h68" />
          <rect x="-27" y="-27" width="54" height="54" rx="13" />
          <text textAnchor="middle" y="9">
            {second ? "B" : "A"}
          </text>
          {missed && <SceneMark at={[27, -27]} kind="asks" says="!" />}
          {now >= SWITCHED && <SceneMark at={[27, -27]} kind="signed" />}
        </g>
      </svg>
    </SceneFrame>
  );
}
