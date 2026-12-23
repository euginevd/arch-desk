import {
  DesignSheet,
  type Point,
  SceneAgent,
  SceneFrame,
  SceneLabel,
  SceneMark,
  ScenePerson,
  SceneSignature,
  swing,
  VIEW,
} from "./scene";
import { between, useSceneClock } from "./scene-clock";

// The Architect portal's sign-in picture. Four specialists read a design at once, each sends what it
// found to the chief, the chief drafts the decision, then Alex adds a condition and signs it.

const DESIGN: Point = [84, 344];
const CHIEF: Point = [314, 344];
const DRAFT: Point = [504, 336];
const ALEX: Point = [676, 344];

/** What each one finds is a line on the draft, in the same colour. */
const SPECIALISTS = (
  [
    ["enterprise-architect", 116, "good"],
    ["domain-architect", 292, "good"],
    ["solution-architect", 468, "warn"],
    ["security-architect", 644, "bad"],
  ] as const
).map(([agent, x, found], index) => ({
  agent,
  found,
  at: [x, 84] as Point,
  /** The design's way up to it, and its finding's way down to the chief. */
  reads: swing([DESIGN[0], DESIGN[1] - 44], [x, 156]),
  tells: swing([x, 168], [CHIEF[0], CHIEF[1] - 56]),
  late: index * 420,
}));

// When each part starts, in milliseconds.
const READS = 1000;
const READ = 1500;
const TELLS = 4400;
const TOLD = 1200;
const DRAFTS = 7100;
const LINE = 420;
const OPENS = 9500;
const ADDS = 10_300;
const SIGNS = 12_000;
const SIGNED = 13_000;
const LOOP = 16_000;

const STEPS = [
  { until: READS, says: "A design comes in" },
  { until: TELLS, says: "Four specialist architects read it" },
  { until: DRAFTS, says: "Each sends its findings to the chief" },
  { until: OPENS, says: "The chief drafts a decision" },
  { until: SIGNS - 200, says: "Alex reads it and adds a condition" },
  { until: LOOP, says: "Alex signs it" },
];

export function ReviewScene() {
  const now = useSceneClock(LOOP, LOOP - 1);
  const drafting = between(now, DRAFTS - 300, DRAFTS + 200);
  const adding = between(now, ADDS, ADDS + 700);
  return (
    <SceneFrame now={now} steps={STEPS}>
      <svg viewBox={VIEW}>
        <path
          className="journey-path"
          d={`M${String(CHIEF[0])} ${String(CHIEF[1])}H${String(ALEX[0])}`}
        />
        {SPECIALISTS.map(({ agent, reads, tells, late }) => {
          const start = READS + late;
          const read = between(now, start, start + READ);
          const told = between(now, TELLS + late, TELLS + late + TOLD);
          return (
            <g key={agent}>
              <path
                className="scene-flow"
                d={reads.d}
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - read}
                opacity={1 - between(now, TELLS - 400, TELLS + 200)}
              />
              <path
                className="scene-flow"
                d={tells.d}
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - told}
                opacity={1 - between(now, DRAFTS - 400, DRAFTS + 300)}
              />
            </g>
          );
        })}
        <path
          className="journey-trail"
          d={`M${String(CHIEF[0])} ${String(CHIEF[1])}H${String(ALEX[0])}`}
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - 0.52 * drafting - 0.48 * between(now, OPENS, ADDS)}
        />
        <g transform={`translate(${DESIGN.join(" ")})`}>
          <DesignSheet />
        </g>
      </svg>
      {SPECIALISTS.map(({ agent, at, late }) => (
        <SceneAgent key={agent} agent={agent} at={at} lit={now >= READS + late + READ - 300} />
      ))}
      <SceneAgent
        agent="chief-architect"
        at={[CHIEF[0], CHIEF[1] + 27]}
        lit={now >= TELLS + TOLD}
      />
      <SceneLabel at={[DESIGN[0], DESIGN[1] + 66]}>Design</SceneLabel>
      <SceneLabel at={[DRAFT[0], DRAFT[1] + 88]} shown={drafting > 0.5}>
        {now >= SIGNED ? "Signed decision" : "Draft decision"}
      </SceneLabel>
      <ScenePerson name="Alex" at={ALEX} signs />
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
        {drafting > 0 && (
          <g
            className="journey-page"
            opacity={drafting}
            transform={`translate(${String(DRAFT[0])} ${String(DRAFT[1] + 14 * (1 - drafting))})`}
          >
            <rect x="-48" y="-68" width="96" height="136" rx="11" />
            {SPECIALISTS.map(({ agent, found }, index) => {
              const y = -48 + index * 19;
              return (
                <g key={agent}>
                  <circle
                    className={`scene-dot ${found}`}
                    cx="-32"
                    cy={y}
                    r={4.5 * between(now, DRAFTS + index * LINE, DRAFTS + index * LINE + 200)}
                  />
                  <Line
                    y={y}
                    to={index % 2 ? 22 : 32}
                    drawn={between(
                      now,
                      DRAFTS + 100 + index * LINE,
                      DRAFTS + 100 + (index + 1) * LINE,
                    )}
                  />
                </g>
              );
            })}
            {adding > 0 && (
              <>
                <path className="scene-plus" opacity={adding} d="M-37 28h10M-32 23v10" />
                <Line y={28} to={30} drawn={adding} condition />
              </>
            )}
            <g transform="translate(-6 22)">
              <SceneSignature drawn={between(now, SIGNS, SIGNED)} />
            </g>
            {now >= SIGNED && <SceneMark at={[48, -68]} kind="signed" />}
          </g>
        )}
      </svg>
    </SceneFrame>
  );
}

/** A line of the draft, as it's written. */
function Line({
  y,
  to,
  drawn,
  condition,
}: {
  y: number;
  to: number;
  drawn: number;
  condition?: boolean;
}) {
  if (drawn === 0) return null;
  return (
    <path
      className={condition ? "scene-condition" : "journey-lines"}
      d={`M-20 ${String(y)}h${((to + 20) * drawn).toFixed(1)}`}
    />
  );
}
