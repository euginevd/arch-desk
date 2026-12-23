import { Badge, Button, ErrorNotice, Panel, Table, type Tone } from "@arch-desk/ui";
import { useState } from "react";
import { ApiError, type TestingApi, type Control, type ReviewBody } from "../api";

// Map controls (Prove, white team): each framework entry the compliance mapper mapped, from the
// checked control table, and whether it's met on the evidence as it stands. Code decides the
// status from the retest and the architect's approvals; the mapper only picks the entries.

const STATUS: Record<Control["status"], { tone: Tone; label: string }> = {
  met: { tone: "good", label: "Met" },
  "partly-met": { tone: "warn", label: "Partly met" },
  "not-met": { tone: "bad", label: "Not met" },
};

const FRAMEWORK: Record<string, string> = {
  "owasp-agentic": "OWASP Agentic",
  "owasp-llm": "OWASP LLM",
  "nist-ai-rmf": "NIST AI RMF",
  "etsi-304-223": "ETSI EN 304 223",
  "asd-ism": "ASD ISM",
  "mitre-atlas": "MITRE ATLAS",
};

interface ControlsViewProps {
  api: TestingApi;
  reviewId: string;
  controls: Control[];
  /** A named architect, before sign-off. */
  canMap: boolean;
  /** The compliance mapper is running now. */
  mapping: boolean;
  onSaved: (body: ReviewBody) => void;
}

export function ControlsView({
  api,
  reviewId,
  controls,
  canMap,
  mapping,
  onSaved,
}: ControlsViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function map() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.mapControls(reviewId));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const count = (status: Control["status"]) => controls.filter((c) => c.status === status).length;

  return (
    <Panel
      title="Controls"
      note={
        <>
          {mapping
            ? "The compliance mapper is mapping…"
            : controls.length === 0
              ? "Not mapped yet."
              : `${String(controls.length)} entries: ${String(count("met"))} met, ${String(count("partly-met"))} partly met, ${String(count("not-met"))} not met`}
        </>
      }
      actions={
        canMap &&
        !mapping && (
          <Button disabled={busy} onClick={() => void map()}>
            {controls.length ? "Map again" : "Map controls"}
          </Button>
        )
      }
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {controls.length > 0 && (
        <Table label="Controls and their evidence" className="controls-table">
          <thead>
            <tr>
              <th scope="col">Entry</th>
              <th scope="col">Status</th>
              <th scope="col">Evidence</th>
            </tr>
          </thead>
          <tbody>
            {controls.map((c) => (
              <tr key={c.id}>
                <td>
                  <a className="control-id" href={c.source} target="_blank" rel="noreferrer">
                    {c.id}
                  </a>
                  <span
                    className="control-title"
                    title={`${FRAMEWORK[c.framework] ?? c.framework}: ${c.title}`}
                  >
                    {c.title}
                  </span>
                </td>
                <td>
                  <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                </td>
                <td className="control-evidence">{c.evidence.join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}
