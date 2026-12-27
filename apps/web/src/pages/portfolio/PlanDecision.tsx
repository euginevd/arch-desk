import { AssistantMark, Avatar, Button, ErrorNotice, Field, Textarea } from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type { PlanDraft, PortfolioPlan } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { useChange } from "../../use-loaded";
import { at, plural } from "../design/words";
import { tidy, isMoving, RESULT, RESULTS } from "./words";

interface PlanDecisionProps {
  /** Null while nobody has asked for one. */
  plan: PortfolioPlan | null;
  /** It's the newest one. An older one is only for reading. */
  newest: boolean;
  may: { plan: boolean; decide: boolean };
  name: string;
  /** There's something to plan for. */
  ready: boolean;
  notNow: string | null;
  onAsk: () => Promise<void>;
  onCarryOn: () => Promise<void>;
  onDecide: (decision: { result: "sign" | "send-back"; reasons: string }) => Promise<void>;
}

/** Who's speaking: the lead planner, or whoever decided. */
function By({ plan }: { plan: PortfolioPlan | null }) {
  if (plan?.decided) {
    const back = plan.status === "sent-back";
    return (
      <p className="decision-by">
        <Avatar name={plan.decided.by} />
        <span>
          {back ? "Sent back" : "Signed"} by {plan.decided.by}, {at(plan.decided.at)}
          {plan.replaces && (
            <>
              . It replaced <span className="plan-id">{plan.replaces}</span>
            </>
          )}
          {plan.replacedBy && (
            <>
              . Now replaced by <span className="plan-id">{plan.replacedBy}</span>
            </>
          )}
        </span>
      </p>
    );
  }
  return (
    <p className="decision-by">
      {isMoving(plan?.status) ? (
        <AssistantMark size={26} working />
      ) : (
        <AgentIcon agent="lead-planner" />
      )}
      {plan?.draft ? "Lead planner's draft" : "Lead planner"}
    </p>
  );
}

function headline(plan: PortfolioPlan | null, ready: boolean): { title: string; reason: string } {
  switch (plan?.status) {
    case undefined:
      return ready
        ? {
            title: "No plan yet.",
            reason: "Two planners read the list, say what's missing, and put the changes in order.",
          }
        : { title: "Nothing to plan yet.", reason: "A plan needs a list of systems first." };
    case "queued":
      return { title: "The planners are about to start.", reason: plan.waiting ?? "" };
    case "running":
      return {
        title: "The planners are on it now.",
        reason: "They use only what's in the list. What's missing comes back as a gap.",
      };
    case "stopped":
      return {
        title: "The plan stopped before it was finished.",
        reason: "Nothing is guessed to fill the hole. What was done is kept.",
      };
    case "draft": {
      const changes = plan.draft?.roadmap.length ?? 0;
      return {
        title: changes ? `Make ${plural(changes, "change")}.` : "Change nothing.",
        reason: tidy(plan.draft?.summary ?? ""),
      };
    }
    case "sent-back":
      return { title: "Sent back.", reason: plan.decided?.reasons ?? "" };
    case "signed":
      return { title: "This is the plan.", reason: plan.decided?.reasons ?? "" };
    case "superseded":
      return { title: "An earlier plan.", reason: plan.decided?.reasons ?? "" };
  }
}

/** How many systems stay, and how many change, as one bar. */
function Mix({ results }: { results: PlanDraft["results"] }) {
  const parts = RESULTS.map((result) => ({
    result,
    n: results.filter((each) => each.result === result).length,
  })).filter(({ n }) => n > 0);
  return (
    <div className="plan-mix">
      <span className="plan-bar" aria-hidden="true">
        {parts.map(({ result, n }) => (
          <i key={result} className={`plan-${result}`} style={{ flexGrow: n }} />
        ))}
      </span>
      <ul aria-label="What happens to the systems">
        {parts.map(({ result, n }) => (
          <li key={result} className={`plan-${result}`}>
            <i aria-hidden="true" />
            {RESULT[result]} <b>{n}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Beside the plan, always in view: what the planners say, and the signature. */
export function PlanDecision(props: PlanDecisionProps) {
  const { plan, newest, may, ready, notNow, onAsk, onCarryOn } = props;
  const { busy, error, run } = useChange();
  const { title, reason } = headline(plan, ready);
  const gaps = plan?.draft?.openPoints.filter((each) => each.kind === "gap").length ?? 0;
  const deciding = plan?.status === "draft" && may.decide;
  // One at a time: a new plan can start once the last one is decided or has stopped.
  const canAsk = may.plan && ready && newest && plan?.status !== "draft" && !isMoving(plan?.status);
  const carriesOn = canAsk && plan?.status === "stopped";
  return (
    <aside className="decision" aria-labelledby="verdict">
      <div className="decision-says">
        <By plan={plan} />
        <h2 id="verdict" tabIndex={-1}>
          {title}
        </h2>
        {reason && <p className="decision-reason">{reason}</p>}
        {plan?.status === "stopped" && (
          <ul className="decision-list" aria-label="Why it stopped">
            {plan.gaps.map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        )}
        {plan?.draft && <Mix results={plan.draft.results} />}
      </div>
      {deciding && <Decide key={plan.id} gaps={gaps} {...props} />}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {canAsk && (
        <div className="decision-do">
          {notNow ? (
            <p className="muted small plan-not-now">{notNow}</p>
          ) : (
            <Button
              disabled={busy}
              variant={plan?.status === "signed" ? "secondary" : "primary"}
              onClick={() => void run(carriesOn ? onCarryOn : onAsk)}
            >
              {carriesOn ? "Carry on" : plan ? "Make a new plan" : "Make a plan"}
            </Button>
          )}
        </div>
      )}
    </aside>
  );
}

function Decide({ name, gaps, onDecide }: PlanDecisionProps & { gaps: number }) {
  const [result, setResult] = useState<"sign" | "send-back">("sign");
  const [reasons, setReasons] = useState("");
  const { busy, error, run } = useChange();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(() => onDecide({ result, reasons: reasons.trim() }));
  };
  const back = result === "send-back";
  return (
    <form className="sign-form" aria-label="The decision" onSubmit={submit}>
      <fieldset className="choices sign-choices">
        <legend className="visually-hidden">Your decision</legend>
        {(["sign", "send-back"] as const).map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="result"
              checked={result === each}
              onChange={() => {
                setResult(each);
              }}
            />
            {each === "sign" ? "Go with this plan" : "Send back"}
          </label>
        ))}
      </fieldset>
      <Field
        label={back ? "What has to change, and why" : "Your reasons"}
        hint={back ? "The planners read this next time." : "They go on the record, in your name."}
      >
        <Textarea
          rows={3}
          maxLength={4000}
          value={reasons}
          onChange={(event) => {
            setReasons(event.target.value);
          }}
        />
      </Field>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="sign-foot">
        <Button type="submit" disabled={busy || !reasons.trim()}>
          {back ? "Send back" : `Sign as ${name}`}
        </Button>
        <small>
          {!reasons.trim() && "First, write your reasons. "}
          {back
            ? "This draft stays on file."
            : `Signing locks it${gaps ? `, with ${plural(gaps, "gap")} still open` : ""}.`}
        </small>
      </div>
    </form>
  );
}
