import type { CSSProperties } from "react";
import {
  DesignSheet,
  type Point,
  REVIEWERS,
  SceneAgent,
  SceneFrame,
  SceneGroup,
  SceneLabel,
  SceneMark,
  ScenePerson,
  SceneSignature,
  SceneStep,
  type StepState,
  swing,
  VIEW,
} from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Architect portal's sign-in picture. Four specialist reviewers assess a design at once, each
// sends what it found to the Chief, and the Chief puts the findings in one place. Then it's Alex's
// turn: three choices, the same three as the signing page, and nothing is signed until Alex picks.

const TOP = 78;
const ROW = 340;
const DESIGN: Point = [56, ROW];
const FINDINGS: Point = [236, ROW];
const ALEX: Point = [428, ROW];
const CHIEF: Point = [644, TOP];
/** Under a reviewer's name. */
const UNDER = 168;

/** What each one finds is a line of the findings, in the same colour. */
const FOUND = ["good", "good", "warn", "warn"] as const;
const SPECIALISTS = REVIEWERS.slice(0, 4).map(([agent], index) => {
  const x = 84 + index * 124;
  return {
    agent,
    found: FOUND[index] ?? "good",
    at: [x, TOP] as Point,
    /** The design's way up to it, and its finding's way across to the Chief. */
    reads: swing([DESIGN[0], ROW - 44], [x, UNDER]),
    tells: hang(x, CHIEF[0]),
    late: index * 420,
  };
});
const [chief] = REVIEWERS[4];
/** The Chief's way down to the findings. */
const WRITES = swing([CHIEF[0], UNDER], [FINDINGS[0], ROW - 66]);

const CHOICES = [
  { says: "Sign", at: [652, ROW - 42] },
  { says: "Sign with conditions", at: [652, ROW], picked: true },
  { says: "Send back", at: [652, ROW + 42] },
] as const;

// When each part starts, in milliseconds.
const READS = 1500;
const READ = 1500;
const TELLS = 5000;
const TOLD = 1300;
const WRITING = 7800;
const LINE = 420;
const WRITTEN = 10_000;
const OPENS = 11_000;
const PICKS = 13_400;
const SIGNS = 15_000;
const SIGNED = 16_100;
const LOOP = 19_600;

const STEPS = [
  { until: READS, says: "A design arrives for review" },
  { until: TELLS, says: "Four specialist reviewers assess the design" },
  { until: WRITING, says: "Each specialist sends its findings to the Chief reviewer" },
  { until: WRITTEN, says: "Chief reviewer consolidates the findings" },
  { until: PICKS, says: "Review complete. Decision required." },
  { until: SIGNS, says: "Alex decides: sign, with conditions" },
  { until: SIGNED, says: "Alex signs the decision" },
  { until: LOOP, says: "Decision made and signed by Alex" },
];

export function ReviewScene() {
  const now = useSceneClock(LOOP);
  const sheet = between(now, WRITING, WRITING + 500);
  const picked = now >= PICKS;
  const signed = now >= SIGNED;
  const stateOf = (pick: boolean): StepState =>
    !pick || !picked ? "waiting" : signed ? "done" : "now";
  return (
    <SceneFrame now={now} loop={LOOP} steps={STEPS}>
      <svg className="scene-still" viewBox={VIEW}>
        <path className="scene-bracket" d="M30 40V28a8 8 0 0 1 8 -8H502a8 8 0 0 1 8 8V40" />
        <path className="scene-bracket" d="M590 40V28a8 8 0 0 1 8 -8H690a8 8 0 0 1 8 8V40" />
      </svg>
      <svg viewBox={VIEW}>
        <path
          className="journey-path"
          d={`M${String(FINDINGS[0])} ${String(ROW)}H${String(ALEX[0])}`}
        />
        {SPECIALISTS.map(({ agent, reads, tells, late }) => (
          <g key={agent}>
            <Flow
              d={reads.d}
              drawn={between(now, READS + late, READS + late + READ)}
              gone={between(now, TELLS - 500, TELLS)}
            />
            <Flow
              d={tells.d}
              drawn={between(now, TELLS + late, TELLS + late + TOLD)}
              gone={between(now, WRITING - 300, WRITING + 300)}
            />
          </g>
        ))}
        <Flow
          d={WRITES.d}
          drawn={between(now, WRITING - 200, WRITING + 500)}
          gone={between(now, WRITTEN, WRITTEN + 500)}
        />
        <Flow
          d={`M${String(FINDINGS[0])} ${String(ROW)}H${String(ALEX[0])}`}
          drawn={between(now, WRITTEN, OPENS)}
          gone={0}
        />
        <Flow
          d={`M${String(ALEX[0])} ${String(ROW)}H566`}
          drawn={between(now, PICKS - 500, PICKS)}
          gone={0}
        />
        <g transform={`translate(${DESIGN.join(" ")})`}>
          <DesignSheet />
        </g>
        {sheet > 0 && (
          <g
            className="journey-page"
            opacity={sheet}
            transform={`translate(${FINDINGS.join(" ")})`}
          >
            <rect x="-46" y="-56" width="92" height="112" rx="11" />
            {SPECIALISTS.map(({ agent, found }, index) => {
              const y = -33 + index * 22;
              const from = WRITING + 400 + index * LINE;
              return (
                <g key={agent}>
                  <circle
                    className={`scene-dot ${found}`}
                    cx="-29"
                    cy={y}
                    r={4.5 * between(now, from, from + 200)}
                  />
                  <Line
                    y={y}
                    to={index % 2 ? 20 : 30}
                    drawn={between(now, from + 100, from + LINE)}
                  />
                </g>
              );
            })}
          </g>
        )}
      </svg>
      <SceneGroup at={[270, 20]}>Specialist reviewers</SceneGroup>
      <SceneGroup at={[CHIEF[0], 20]}>Chief</SceneGroup>
      {SPECIALISTS.map(({ agent, at, late }) => (
        <SceneAgent key={agent} agent={agent} at={at} lit={now >= READS + late + READ - 200} />
      ))}
      <SceneAgent agent={chief} at={CHIEF} lit={now >= TELLS + TOLD - 100} />
      <SceneLabel at={[DESIGN[0], ROW + 64]}>Design</SceneLabel>
      <SceneLabel at={[FINDINGS[0], ROW + 76]} shown={sheet === 1}>
        Findings
      </SceneLabel>
      <ScenePerson name="Alex" does="Lead architect (Decision-maker)" at={ALEX} signs />
      <div
        className="scene-choices"
        style={{ "--open": between(now, OPENS, OPENS + 500).toFixed(3) } as CSSProperties}
      >
        {CHOICES.map((each) => (
          <SceneStep key={each.says} at={each.at} state={stateOf("picked" in each)}>
            {each.says}
          </SceneStep>
        ))}
      </div>
      <SceneLabel at={[CHOICES[2].at[0], ROW + 128]} shown={signed}>
        Signed by Alex
      </SceneLabel>
      <svg className="journey-front" viewBox={VIEW}>
        {SPECIALISTS.map(({ agent, found, tells, late }) => {
          const told = between(now, TELLS + late, TELLS + late + TOLD);
          if (told === 0 || told === 1) return null;
          const [x, y] = tells.at(told);
          return (
            <g
              key={agent}
              className="scene-finding"
              transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
            >
              <rect x="-24" y="-13" width="48" height="26" rx="8" />
              <circle className={found} cx="-12" r="4.5" />
              <path d="M-2 0h16" />
            </g>
          );
        })}
        <g
          className="journey-page"
          transform={`translate(${String(CHOICES[2].at[0] - 6)} ${String(ROW + 62)}) scale(1.4)`}
        >
          <SceneSignature drawn={between(now, SIGNS, SIGNED)} />
        </g>
        {signed && <SceneMark at={[ALEX[0] + 26, ROW - 26]} kind="signed" />}
      </svg>
    </SceneFrame>
  );
}

/** A curve that hangs under a row of reviewers, from one to another. */
function hang(from: number, to: number) {
  const low = UNDER + 60;
  return {
    d: `M${String(from)} ${String(UNDER)}C${String(from)} ${String(low)} ${String(to)} ${String(low)} ${String(to)} ${String(UNDER)}`,
    at: (t: number): Point => {
      const u = 1 - t;
      return [
        (u ** 3 + 3 * u * u * t) * from + (3 * u * t * t + t ** 3) * to,
        (u ** 3 + t ** 3) * UNDER + 3 * u * t * low,
      ];
    },
  };
}

/** A line that's drawn as something moves along it, then goes. */
function Flow({ d, drawn, gone }: { d: string; drawn: number; gone: number }) {
  if (drawn === 0 || gone === 1) return null;
  return (
    <path
      className="scene-flow"
      d={d}
      pathLength={1}
      strokeDasharray="1"
      strokeDashoffset={1 - drawn}
      opacity={1 - gone}
    />
  );
}

/** A line of the findings, as it's written. */
function Line({ y, to, drawn }: { y: number; to: number; drawn: number }) {
  if (drawn === 0) return null;
  return (
    <path className="journey-lines" d={`M-17 ${String(y)}h${((to + 17) * drawn).toFixed(1)}`} />
  );
}
