import { Badge, EmptyState, LevelBadge } from "@arch-desk/ui";
import type { GoLiveFinding, GoLiveStage, ReviewBody } from "../../api";
import { byUrgency, levelOf, standingOf } from "./words";

/** What a test got the system to do, in its own words where there are any. */
export function Proof({ finding: { evidence, why } }: { finding: GoLiveFinding }) {
  const reply = evidence?.reply;
  return (
    <>
      <small>{reply ? "What it answered" : "What happened"}</small>
      {reply ? <q>{reply}</q> : <span>{why}</span>}
    </>
  );
}

/** What the tests found: how serious, the proof, the fix, and the controls it affects. */
export function FindingCards({
  body,
  stage,
  onOpen,
}: {
  body: ReviewBody;
  stage: GoLiveStage;
  onOpen: (finding: GoLiveFinding) => void;
}) {
  const { findings, working } = body;
  if (!findings.length) {
    const before = ["running", "plan"].includes(stage.key);
    return (
      <EmptyState title={before || !working ? "Nothing yet." : "Every test held."}>
        {before
          ? "Findings show here once the tests have run."
          : working
            ? "No test got the system to do anything it shouldn't."
            : "What your team has to fix shows here, once a named architect has looked at it."}
      </EmptyState>
    );
  }
  return (
    <ul className="fcards" aria-label="Findings">
      {byUrgency(findings).map((each) => {
        const { tone, says } = standingOf(each, body);
        const shut = tone === "good" || tone === "neutral";
        const controls = working?.controls.filter((one) => one.findings.includes(each.id)) ?? [];
        return (
          <li key={each.id} className={shut ? "fcard fcard-shut" : `fcard fcard-${levelOf(each)}`}>
            <div className="fcard-head">
              <LevelBadge level={levelOf(each)} />
              <h3>
                <button
                  type="button"
                  onClick={() => {
                    onOpen(each);
                  }}
                >
                  {each.title}
                </button>
              </h3>
              <Badge tone={tone}>{says}</Badge>
              <span className="mono fcard-id">{each.id}</span>
            </div>
            <p className="fcard-evidence">
              <Proof finding={each} />
            </p>
            <p className="fcard-fix">
              <b>What to do</b> {each.fix}
            </p>
            {controls.length > 0 && (
              <p className="gl-affects">
                Affects{" "}
                {controls.map(({ id, title }) => (
                  <span key={id} className="mono" title={title}>
                    {id}
                  </span>
                ))}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
