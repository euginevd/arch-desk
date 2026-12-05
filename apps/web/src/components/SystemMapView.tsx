import { Download } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import {
  aibomUrl,
  ApiError,
  type Api,
  type MapEdit,
  type ReviewBody,
  type SystemMap,
} from "../api";

// The system map (Assess · Scope): what the mapper read from the repository, as agents → tools →
// data, each tagged with its trust boundary. The architect can correct it, saying why; the AI
// bill of materials downloads from it. The customer console shows it read only.

const ACCESS: Record<string, string> = {
  read: "reads",
  write: "writes",
  "read-write": "reads and writes",
};

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

interface SystemMapViewProps {
  api: Api;
  org: string | null;
  reviewId: string;
  map: SystemMap;
  edits: MapEdit[];
  /** The desk: the architect can correct the map. */
  canCorrect: boolean;
  onSaved: (body: ReviewBody) => void;
}

export function SystemMapView({
  api,
  org,
  reviewId,
  map,
  edits,
  canCorrect,
  onSaved,
}: SystemMapViewProps) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const zone = (id: string) => map.boundaries.find((b) => b.contains.includes(id))?.name;
  const dataById = new Map(map.data.map((d) => [d.id, d]));
  const last = edits.at(-1);

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = (name: string) => {
      const element = form.elements.namedItem(name);
      return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
        ? element.value
        : "";
    };
    const reason = value("reason").trim();
    let next: unknown;
    try {
      next = JSON.parse(value("map"));
    } catch {
      setError("The map isn't valid JSON.");
      setProblems([]);
      return;
    }
    setBusy(true);
    setError(null);
    setProblems([]);
    try {
      onSaved(await api.correctMap(reviewId, next, reason));
      setEditing(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
      setProblems(caught instanceof ApiError ? caught.problems : []);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="system-map" aria-labelledby="system-map-title">
      <div className="map-head">
        <h2 id="system-map-title" className="eyebrow">
          System map
        </h2>
        <span className="map-counts">
          {plural(map.agents.length, "agent", "agents")},{" "}
          {plural(map.tools.length, "tool", "tools")},{" "}
          {plural(map.data.length, "kind of data", "kinds of data")}
          {last ? `. Corrected by ${last.by.name}, ${day(last.at)}` : ". As the mapper read it"}
        </span>
        <a className="button ghost" href={aibomUrl(api.side, org, reviewId)} download>
          <Download size={15} strokeWidth={1.75} aria-hidden="true" />
          AI-BOM
        </a>
        {canCorrect && !editing && (
          <button
            type="button"
            className="button ghost"
            onClick={() => {
              setEditing(true);
            }}
          >
            Correct
          </button>
        )}
      </div>

      {editing ? (
        <form
          className="source-form map-form"
          onSubmit={(e) => void save(e)}
          aria-label="Correct the map"
        >
          <label className="wide">
            The map, as JSON
            <textarea
              name="map"
              defaultValue={JSON.stringify(map, null, 2)}
              rows={14}
              spellCheck={false}
              required
            />
          </label>
          <label className="wide">
            Why you're changing it
            <input
              name="reason"
              maxLength={500}
              required
              placeholder="The copilot is out of scope for now."
            />
          </label>
          {error && (
            <div role="alert" className="field-error">
              {error}
              {problems.length > 0 && (
                <ul>
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="confirm-actions">
            <button type="submit" className="button primary" disabled={busy}>
              Save the map
            </button>
            <button
              type="button"
              className="button ghost"
              disabled={busy}
              onClick={() => {
                setEditing(false);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="map-details">
          <p className="map-summary">{map.summary}</p>
          <div className="map-grid">
            <div className="map-col">
              <h3>Agents</h3>
              {map.agents.map((agent) => (
                <div key={agent.id} className="map-item">
                  <p className="map-name">{agent.name}</p>
                  <p>{agent.does}</p>
                  <p>
                    <span className="step-label">Acts for</span>
                    {agent.actsFor}
                  </p>
                  <p>
                    <span className="step-label">Calls</span>
                    {agent.tools.length ? agent.tools.join(", ") : "No tools"}
                  </p>
                  {zone(agent.id) && <span className="map-zone">{zone(agent.id)}</span>}
                </div>
              ))}
            </div>
            <div className="map-col">
              <h3>Tools</h3>
              {map.tools.map((tool) => (
                <div key={tool.id} className="map-item">
                  <p className="map-name">
                    <code>{tool.name}</code>
                  </p>
                  <p>{tool.does}</p>
                  {tool.data.length > 0 && (
                    <p>
                      {tool.data
                        .map(
                          (d) =>
                            `${ACCESS[d.access] ?? d.access} ${dataById.get(d.data)?.name ?? d.data}`,
                        )
                        .join("; ")}
                    </p>
                  )}
                  {tool.accessCheck && (
                    <p>
                      <span className="step-label">Access check</span>
                      {tool.accessCheck}
                    </p>
                  )}
                  {zone(tool.id) && <span className="map-zone">{zone(tool.id)}</span>}
                </div>
              ))}
            </div>
            <div className="map-col">
              <h3>Data</h3>
              {map.data.map((d) => (
                <div key={d.id} className="map-item">
                  <p className="map-name">{d.name}</p>
                  <p className="map-class">{d.classification}</p>
                  {zone(d.id) && <span className="map-zone">{zone(d.id)}</span>}
                </div>
              ))}
            </div>
          </div>
          <dl className="map-more">
            <div>
              <dt>Models</dt>
              <dd>
                {map.models.map((m) => `${m.name} (${m.provider})`).join(", ") || "None found"}
              </dd>
            </div>
            <div>
              <dt>MCP servers</dt>
              <dd>{map.mcpServers.map((m) => m.name).join(", ") || "None found"}</dd>
            </div>
            <div>
              <dt>Packages</dt>
              <dd>
                {map.packages
                  .map((p) => (p.version ? `${p.name} ${p.version}` : p.name))
                  .join(", ") || "None found"}
              </dd>
            </div>
            {map.gaps.length > 0 && (
              <div>
                <dt>Couldn't tell</dt>
                <dd>{map.gaps.join(" ")}</dd>
              </div>
            )}
          </dl>
          {edits.length > 0 && (
            <ul className="map-edits" aria-label="Corrections">
              {edits.map((edit) => (
                <li key={edit.at}>
                  {edit.by.name}, {day(edit.at)}: {edit.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
