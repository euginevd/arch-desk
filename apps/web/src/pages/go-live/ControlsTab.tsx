import { Badge, EmptyState, type Tone } from "@arch-desk/ui";
import { ExternalLink } from "lucide-react";
import type { Control, GoLiveFinding } from "../../api";

const MET: Record<Control["status"], { tone: Tone; says: string }> = {
  met: { tone: "good", says: "Met" },
  "partly-met": { tone: "warn", says: "Partly met" },
  "not-met": { tone: "bad", says: "Not met" },
};

/** The controls the findings affect, each with where it comes from and whether it's met. */
export function ControlsTab({
  controls,
  findings,
  onOpen,
}: {
  controls: readonly Control[];
  findings: readonly GoLiveFinding[];
  onOpen: (finding: GoLiveFinding) => void;
}) {
  if (!controls.length) {
    return (
      <EmptyState title="Not matched yet.">
        The compliance analyst matches each finding to the controls it affects, before the decision
        is drafted.
      </EmptyState>
    );
  }
  return (
    <ul className="gl-controls" aria-label="Controls">
      {controls.map((each) => (
        <li key={each.id}>
          <div>
            <h3>
              <a href={each.source} target="_blank" rel="noreferrer">
                <span className="mono">{each.id}</span> {each.title}
                <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
              </a>
            </h3>
            <p>{each.why}</p>
            <p className="gl-control-findings">
              {findings
                .filter((finding) => each.findings.includes(finding.id))
                .map((finding) => (
                  <button
                    key={finding.id}
                    type="button"
                    className="find"
                    onClick={() => {
                      onOpen(finding);
                    }}
                  >
                    {finding.title}
                  </button>
                ))}
            </p>
          </div>
          <Badge tone={MET[each.status].tone}>{MET[each.status].says}</Badge>
        </li>
      ))}
    </ul>
  );
}
