import { Drawer } from "@arch-desk/ui";
import type { PlanDraft, PlanStep, PortfolioSystem } from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { list } from "../design/words";
import { Change } from "./Roadmap";
import { dollars, RESULT, stepNumber, totalSays } from "./words";

const named = (codes: readonly string[], names: ReadonlyMap<string, string>) =>
  list(codes.map((code) => names.get(code) ?? code));

/** One change: why, who and by when, and what else it touches. */
export function StepPanel({
  step,
  draft,
  names,
  onClose,
}: {
  step: PlanStep;
  draft: PlanDraft;
  names: ReadonlyMap<string, string>;
  onClose: () => void;
}) {
  const next = draft.roadmap.filter((each) => each.waitsFor.includes(step.id));
  const found = draft.findings.filter((each) =>
    each.systems.some((code) => step.systems.includes(code)),
  );
  const over = draft.results.find((each) => step.systems.includes(each.system))?.replacedBy;
  const saves = draft.costs.options.find((each) =>
    each.stops.every((code) => step.systems.includes(code)),
  )?.saves;
  const steps = (all: readonly PlanStep[]) =>
    all.map((each) => (
      <span key={each.id} className="plan-line">
        {stepNumber(each.id)}. {each.title}
      </span>
    ));
  return (
    <Drawer title={step.title} onClose={onClose}>
      <div className="finding">
        <div className="chips">
          <Change change={step.change} />
        </div>
        <p>{step.why}</p>
        <dl className="kv">
          <dt>System</dt>
          <dd>{named(step.systems, names)}</dd>
          <dt>Owner</dt>
          <dd>{step.owners.length ? list(step.owners) : "Nobody yet"}</dd>
          <dt>By</dt>
          <dd>{step.by ? day(step.by) : "The list gives no date"}</dd>
          {(step.change === "replace" || step.change === "retire") && (
            <>
              <dt>Takes over</dt>
              <dd>{over ? (names.get(over) ?? over) : "Nothing in the list yet"}</dd>
            </>
          )}
          {saves && (
            <>
              <dt>Saves</dt>
              <dd>{totalSays(saves)} a year</dd>
            </>
          )}
          {step.waitsFor.length > 0 && (
            <>
              <dt>Waits for</dt>
              <dd>{steps(draft.roadmap.filter((each) => step.waitsFor.includes(each.id)))}</dd>
            </>
          )}
          {next.length > 0 && (
            <>
              <dt>Then</dt>
              <dd>{steps(next)}</dd>
            </>
          )}
          {found.length > 0 && (
            <>
              <dt>Fixes</dt>
              <dd>
                {found.map((each) => (
                  <span key={each.id} className="plan-line">
                    {each.title}
                  </span>
                ))}
              </dd>
            </>
          )}
        </dl>
      </div>
    </Drawer>
  );
}

/** One system, as the list has it. */
export function SystemPanel({
  system,
  draft,
  names,
  onClose,
}: {
  system: PortfolioSystem;
  draft: PlanDraft | null;
  names: ReadonlyMap<string, string>;
  onClose: () => void;
}) {
  const plan = draft?.results.find((each) => each.system === system.code);
  return (
    <Drawer title={system.name} onClose={onClose}>
      <div className="finding">
        {system.about && <p>{system.about}</p>}
        <dl className="kv">
          <dt>Code</dt>
          <dd className="mono">{system.code}</dd>
          <dt>Owner</dt>
          <dd>{system.owner ?? "Not given"}</dd>
          <dt>Runs on</dt>
          <dd>{system.runsOn ?? "Not given"}</dd>
          <dt>A year</dt>
          <dd>{system.yearlyCost === null ? "Not given" : dollars(system.yearlyCost)}</dd>
          <dt>Supported</dt>
          <dd>{system.endOfLife ? `Until ${day(system.endOfLife)}` : "Not given"}</dd>
          {system.design && (
            <>
              <dt>Design</dt>
              <dd>
                <a href={href("designs", system.design)}>{system.design}</a>
              </dd>
            </>
          )}
          {plan && (
            <>
              <dt>Plan</dt>
              <dd>
                <b>{RESULT[plan.result]}</b>
                {plan.replacedBy && `, for ${names.get(plan.replacedBy) ?? plan.replacedBy}`}
                <small>{plan.why}</small>
              </dd>
            </>
          )}
        </dl>
      </div>
    </Drawer>
  );
}
