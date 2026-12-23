import { ErrorNotice, Field, Loading, Panel, Select } from "@arch-desk/ui";
import { useState } from "react";
import { type GateApi, type Marking, MARKINGS } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

const WORDS: Record<Marking, string> = {
  public: "Public only",
  internal: "Up to Internal",
  confidential: "Up to Confidential",
  restricted: "Everything, Restricted included",
};
const ROUTES: Record<string, string> = {
  anthropic: "Claude direct",
  "bedrock-au": "Claude on Amazon Bedrock, in Australia",
  local: "A local model",
};

/** What the route in use is used for now. */
const USE = {
  all: "In use now.",
  writing: "In use now for writing help. Reviews don't use it.",
  none: "Not connected.",
};

/** The highest confidential marking that may go to the AI, for each way of reaching a model. */
export function MarkingsPanel({ api, use }: { api: GateApi; use: keyof typeof USE }) {
  const { data, error: loadError, set } = useLoaded(api.markings);
  const { busy, error, run } = useChange();
  const [done, setDone] = useState("");
  return (
    <Panel title="Which documents may go to the AI">
      <p>
        The gate reads how a document is marked, in its headers, its footers and its sensitivity
        label. One marked higher than this is turned away before anything is saved. A document with
        no marking goes through.
      </p>
      {loadError && <ErrorNotice>{loadError}</ErrorNotice>}
      {!data && !loadError && <Loading>Loading the markings…</Loading>}
      {data && (
        <div className="markings">
          {Object.entries(data.limits).map(([route, highest]) => (
            <Field
              key={route}
              label={ROUTES[route] ?? route}
              hint={USE[route === data.inUse ? use : "none"]}
            >
              <Select
                value={highest}
                disabled={busy}
                onChange={(event) => {
                  const next = MARKINGS.find((each) => each === event.target.value);
                  if (!next) return;
                  setDone("");
                  void run(async () => {
                    set(await api.setMarking(route, next));
                    setDone("Saved. It counts for anything sent from now on.");
                  });
                }}
              >
                {MARKINGS.map((each) => (
                  <option key={each} value={each}>
                    {WORDS[each]}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <p className="muted small" role="status">
        {done}
      </p>
    </Panel>
  );
}
