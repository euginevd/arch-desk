import { Badge, LevelBadge } from "@arch-desk/ui";
import type { FactoryBuild, FactoryGate, FactoryTry } from "../../api";
import { GATE_NAMES, gateSays, ISSUE } from "./words";
import "./factory.css";

/** Every gate of one try, and why any of them stopped it. */
export function Gates({ gates }: { gates: readonly FactoryGate[] }) {
  const said = gates.filter(
    ({ findings, problem, passed }) => findings.length || (problem && !passed),
  );
  return (
    <>
      <ul className="gates" aria-label="Gates">
        {gates.map((each) => (
          <li
            key={each.gate}
            className={each.passed ? "is-passed" : each.findings.length ? "is-failed" : "is-off"}
          >
            <b>{GATE_NAMES[each.gate]}</b>
            <span>{gateSays(each)}</span>
          </li>
        ))}
      </ul>
      {said.length > 0 && (
        <ul className="gate-findings">
          {said.flatMap((gate) =>
            gate.findings.length
              ? gate.findings.map((each, i) => (
                  <li key={`${gate.gate} ${String(i)}`}>
                    <LevelBadge level={each.level} />
                    <div>
                      <b>{each.title}</b>
                      <p>{each.detail}</p>
                      <small className="muted">
                        {GATE_NAMES[gate.gate]}, {each.where}
                      </small>
                    </div>
                  </li>
                ))
              : [
                  <li key={gate.gate}>
                    <Badge>{GATE_NAMES[gate.gate]}</Badge>
                    <p>{gate.problem}</p>
                  </li>,
                ],
          )}
        </ul>
      )}
    </>
  );
}

/** What the agents said about a try, and the change itself. */
export function Change({ of }: { of: FactoryTry }) {
  return (
    <details className="factory-change">
      <summary>Read the change</summary>
      {of.notes.map((each) => (
        <p key={each.by}>
          <b>{each.by}:</b> {each.text}
        </p>
      ))}
      {/* It scrolls, so a keyboard has to be able to reach it. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <pre tabIndex={0} aria-label="The change, line by line">
        {of.diff}
      </pre>
    </details>
  );
}

/** Each issue in order, then the whole app, with the gates as they pass or fail. */
export function Progress({ build }: { build: FactoryBuild }) {
  const { issues, release } = build;
  const last = release.tries.at(-1);
  const now =
    build.status === "working" ? issues.find((each) => each.status === "todo") : undefined;
  return (
    <ol className="factory-steps">
      {issues.map((each) => {
        const shown = each.tries.at(-1);
        return (
          <li key={each.n}>
            <div className="factory-step">
              <h4>{each.title}</h4>
              {each === now ? (
                <Badge tone="info">Building</Badge>
              ) : (
                <Badge tone={ISSUE[each.status].tone}>{ISSUE[each.status].says}</Badge>
              )}
            </div>
            <p className="muted small">
              {each.musts.length > 0 &&
                `Must-have${each.musts.length > 1 ? "s" : ""} ${each.musts.join(", ")}. `}
              {each.tries.length > 1 && `Try ${String(each.tries.length)}. `}
              {each.readBy && `${each.readBy} read it. `}
              {each.status === "look" && each.why}
            </p>
            {shown && (
              <details className="factory-gates" open={!shown.passed || each.status === "look"}>
                <summary>
                  {shown.passed
                    ? "Every gate passed"
                    : `Stopped by ${
                        shown.gates
                          .filter(({ passed, findings }) => !passed && findings.length)
                          .map(({ gate }) => GATE_NAMES[gate])
                          .join(" and ") || "a scan that didn't finish"
                      }`}
                </summary>
                <Gates gates={shown.gates} />
                <Change of={shown} />
              </details>
            )}
          </li>
        );
      })}
      {issues.length > 0 && (
        <li>
          <div className="factory-step">
            <h4>The whole app</h4>
            <Badge tone={build.status === "released" ? "good" : last?.passed ? "warn" : "neutral"}>
              {build.status === "released"
                ? "Released"
                : last?.passed
                  ? "Ready to approve"
                  : "To do"}
            </Badge>
          </div>
          {last && (
            <details className="factory-gates" open={build.status !== "released"}>
              <summary>{last.passed ? "Every gate passed" : "A gate stopped it"}</summary>
              <Gates gates={last.gates} />
            </details>
          )}
        </li>
      )}
    </ol>
  );
}
