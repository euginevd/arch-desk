import { type SubmitEvent, useState } from "react";
import { ApiError, type Api, type Review, type ReviewBody, type Threat } from "../api";

// The threat model (Assess · Threat model): the threat modeller's threats, each with its MAESTRO
// layer and OWASP agentic risk from the checked lists. Before the tests run, the architect
// accepts, edits or drops each one; accepting the plan makes the test plan and runs it.

const STATUS: Record<Threat["status"], string> = {
  proposed: "Open",
  accepted: "Accepted",
  dropped: "Dropped",
};

const count = (threats: Threat[], status: Threat["status"]) =>
  threats.filter((t) => t.status === status).length;

interface ThreatModelViewProps {
  api: Api;
  review: Review;
  threats: Threat[];
  /** The desk, while the review waits for its plan. */
  canDecide: boolean;
  onSaved: (body: ReviewBody) => void;
}

export function ThreatModelView({
  api,
  review,
  threats,
  canDecide,
  onSaved,
}: ThreatModelViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dropping, setDropping] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function act(run: () => Promise<ReviewBody>) {
    setBusy(true);
    setError(null);
    try {
      onSaved(await run());
      setDropping(null);
      setEditing(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? [caught.message, ...caught.problems].join(" ")
          : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  }

  const text = (form: HTMLFormElement, name: string) => {
    const element = form.elements.namedItem(name);
    return element instanceof HTMLInputElement || element instanceof HTMLSelectElement
      ? element.value.trim()
      : "";
  };

  function drop(threat: Threat, event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = text(event.currentTarget, "reason");
    void act(() => api.decideThreat(review.id, threat.id, { status: "dropped", reason }));
  }

  function edit(threat: Threat, event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = text(form, "reason");
    const edited = {
      id: threat.id,
      title: threat.title,
      component: threat.component,
      maestro: threat.maestro,
      asi: threat.asi,
      why: threat.why,
      likelihood: text(form, "likelihood"),
      impact: text(form, "impact"),
      tests: text(form, "tests")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    };
    void act(() =>
      api.decideThreat(review.id, threat.id, {
        status: "accepted",
        threat: edited,
        ...(reason ? { reason } : {}),
      }),
    );
  }

  const open = count(threats, "proposed");
  const plan = review.testPlan;

  return (
    <section className="threat-model" aria-labelledby="threat-model-title">
      <div className="map-head">
        <h2 id="threat-model-title" className="eyebrow">
          Threat model
        </h2>
        <span className="map-counts">
          {threats.length === 0
            ? "No threats were handed over. The fixed tests still run."
            : `${String(threats.length)} threats: ${String(count(threats, "accepted"))} accepted, ${String(count(threats, "dropped"))} dropped, ${String(open)} open`}
        </span>
        {canDecide && (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void act(() => api.acceptPlan(review.id, open > 0))}
          >
            {open > 0 ? "Accept the rest and run the tests" : "Accept the plan and run the tests"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <div className="map-details">
        <summary>
          {review.threatSummary ?? "The threats, and the tests that would show each."}
        </summary>
        <table className="threat-table">
          <thead>
            <tr>
              <th scope="col">Threat</th>
              <th scope="col">MAESTRO layer</th>
              <th scope="col">OWASP agentic risk</th>
              <th scope="col">Likelihood, impact</th>
              <th scope="col">Tests</th>
              <th scope="col">Call</th>
            </tr>
          </thead>
          <tbody>
            {threats.map((threat) => (
              <tr key={threat.id} className={`threat-${threat.status}`}>
                <td>
                  <span className="threat-title">{threat.title}</span>
                  <span className="threat-on">
                    on <code>{threat.component}</code>. {threat.why}
                  </span>
                </td>
                <td>
                  {String(threat.maestro)} {threat.layerName}
                </td>
                <td>
                  {threat.asi} {threat.asiTitle}
                </td>
                <td>
                  {threat.likelihood}, {threat.impact}
                </td>
                <td className="threat-tests">{threat.tests.join(", ")}</td>
                <td>
                  <span className={`threat-status threat-status-${threat.status}`}>
                    {STATUS[threat.status]}
                    {threat.edited ? ", edited" : ""}
                  </span>
                  {threat.reason && <span className="threat-reason">{threat.reason}</span>}
                  {canDecide && dropping !== threat.id && editing !== threat.id && (
                    <span className="threat-actions">
                      {threat.status !== "accepted" && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          onClick={() =>
                            void act(() =>
                              api.decideThreat(review.id, threat.id, { status: "accepted" }),
                            )
                          }
                          aria-label={`Accept ${threat.id}`}
                        >
                          Accept
                        </button>
                      )}
                      <button
                        type="button"
                        className="link-button"
                        disabled={busy}
                        onClick={() => {
                          setEditing(threat.id);
                        }}
                        aria-label={`Edit ${threat.id}`}
                      >
                        Edit
                      </button>
                      {threat.status !== "dropped" && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          onClick={() => {
                            setDropping(threat.id);
                          }}
                          aria-label={`Drop ${threat.id}`}
                        >
                          Drop
                        </button>
                      )}
                    </span>
                  )}
                  {dropping === threat.id && (
                    <form
                      className="threat-form"
                      onSubmit={(e) => {
                        drop(threat, e);
                      }}
                      aria-label={`Drop ${threat.id}`}
                    >
                      <label>
                        Why drop it
                        <input name="reason" required maxLength={500} />
                      </label>
                      <button type="submit" className="button ghost" disabled={busy}>
                        Drop
                      </button>
                    </form>
                  )}
                  {editing === threat.id && (
                    <form
                      className="threat-form"
                      onSubmit={(e) => {
                        edit(threat, e);
                      }}
                      aria-label={`Edit ${threat.id}`}
                    >
                      <label>
                        Likelihood
                        <select name="likelihood" defaultValue={threat.likelihood}>
                          <option>low</option>
                          <option>medium</option>
                          <option>high</option>
                        </select>
                      </label>
                      <label>
                        Impact
                        <select name="impact" defaultValue={threat.impact}>
                          <option>low</option>
                          <option>medium</option>
                          <option>high</option>
                        </select>
                      </label>
                      <label>
                        Tests
                        <input name="tests" defaultValue={threat.tests.join(", ")} />
                      </label>
                      <label>
                        Why
                        <input name="reason" maxLength={500} />
                      </label>
                      <button type="submit" className="button ghost" disabled={busy}>
                        Accept with changes
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {plan && (
          <p className="threat-plan">
            <span className="step-label">Test plan</span>
            {String(plan.fixed.length)} fixed tests
            {plan.engine.length > 0
              ? `, and engine tests ${plan.engine.map((e) => `${e.plugin} (${e.threats.join(", ")})`).join(", ")}`
              : ""}
            .
          </p>
        )}
      </div>
    </section>
  );
}
