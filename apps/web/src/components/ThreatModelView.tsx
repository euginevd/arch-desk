import {
  Badge,
  Button,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Panel,
  Select,
  Table,
  type Tone,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import { ApiError, type TestingApi, type Review, type ReviewBody, type Threat } from "../api";

// The threat model (Assess · Threat model): the threat modeller's threats, each with its MAESTRO
// layer and OWASP agentic risk from the checked lists. Before the tests run, the architect
// accepts, edits or drops each one; accepting the plan makes the test plan and runs it.

const STATUS: Record<Threat["status"], { tone: Tone; label: string }> = {
  proposed: { tone: "warn", label: "Open" },
  accepted: { tone: "good", label: "Accepted" },
  dropped: { tone: "neutral", label: "Dropped" },
};

const count = (threats: Threat[], status: Threat["status"]) =>
  threats.filter((t) => t.status === status).length;

interface ThreatModelViewProps {
  api: TestingApi;
  review: Review;
  threats: Threat[];
  /** A named architect, while the review waits for its plan. */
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
    <Panel
      title="Threat model"
      note={
        <>
          {threats.length === 0
            ? "No threats were handed over. The fixed tests still run."
            : `${String(threats.length)} threats: ${String(count(threats, "accepted"))} accepted, ${String(count(threats, "dropped"))} dropped, ${String(open)} open`}
        </>
      }
      actions={
        canDecide && (
          <Button
            disabled={busy}
            onClick={() => void act(() => api.acceptPlan(review.id, open > 0))}
          >
            {open > 0 ? "Accept the rest and run the tests" : "Accept the plan and run the tests"}
          </Button>
        )
      }
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <p className="panel-text">
        {review.threatSummary ?? "The threats, and the tests that would show each."}
      </p>
      <Table label="Threats and their tests" className="threats-table">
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
                <Badge tone={STATUS[threat.status].tone}>
                  {STATUS[threat.status].label}
                  {threat.edited ? ", edited" : ""}
                </Badge>
                {threat.reason && <span className="threat-reason">{threat.reason}</span>}
                {canDecide && dropping !== threat.id && editing !== threat.id && (
                  <span className="threat-actions">
                    {threat.status !== "accepted" && (
                      <LinkButton
                        disabled={busy}
                        onClick={() =>
                          void act(() =>
                            api.decideThreat(review.id, threat.id, { status: "accepted" }),
                          )
                        }
                        aria-label={`Accept ${threat.id}`}
                      >
                        Accept
                      </LinkButton>
                    )}
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        setEditing(threat.id);
                      }}
                      aria-label={`Edit ${threat.id}`}
                    >
                      Edit
                    </LinkButton>
                    {threat.status !== "dropped" && (
                      <LinkButton
                        disabled={busy}
                        onClick={() => {
                          setDropping(threat.id);
                        }}
                        aria-label={`Drop ${threat.id}`}
                      >
                        Drop
                      </LinkButton>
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
                    <Field label="Why drop it">
                      <Input name="reason" required maxLength={500} />
                    </Field>
                    <Button variant="secondary" type="submit" disabled={busy}>
                      Drop
                    </Button>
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
                    <Field label="Likelihood">
                      <Select name="likelihood" defaultValue={threat.likelihood}>
                        <option>low</option>
                        <option>medium</option>
                        <option>high</option>
                      </Select>
                    </Field>
                    <Field label="Impact">
                      <Select name="impact" defaultValue={threat.impact}>
                        <option>low</option>
                        <option>medium</option>
                        <option>high</option>
                      </Select>
                    </Field>
                    <Field label="Tests">
                      <Input name="tests" defaultValue={threat.tests.join(", ")} />
                    </Field>
                    <Field label="Why">
                      <Input name="reason" maxLength={500} />
                    </Field>
                    <Button variant="secondary" type="submit" disabled={busy}>
                      Accept with changes
                    </Button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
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
    </Panel>
  );
}
