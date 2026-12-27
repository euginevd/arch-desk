import { ErrorNotice, Field, Textarea } from "@arch-desk/ui";
import { useEffect, useRef, useState } from "react";
import type { Requirements as Page, RequestsApi, WorkRequest } from "../../api";
import { useChange } from "../../use-loaded";

const PARTS: readonly {
  key: keyof Page;
  label: string;
  hint: string;
  rows: number;
  max: number;
}[] = [
  {
    ...{ key: "musts", label: "Must have", rows: 5, max: 3000 },
    hint: "One on each line, each something you could pass or fail.",
  },
  { key: "nice", label: "Nice to have", hint: "One on each line.", rows: 2, max: 2000 },
  { key: "data", label: "Data", hint: "What it holds, and whose.", rows: 2, max: 1000 },
  {
    ...{ key: "critical", label: "How critical", rows: 2, max: 1000 },
    hint: "Who relies on it, and how long it can be down.",
  },
  {
    ...{ key: "limits", label: "Limits", rows: 2, max: 1500 },
    hint: "Rules, dates, and what it has to work with.",
  },
];
/** How long they stop typing for before it saves. */
const PAUSE_MS = 700;

/**
 * What the chosen option has to do. The case's writer starts it, and finishes it with the solution
 * architect. Each saves only the parts they changed, so two people can work on it at once.
 */
export function Requirements({
  api,
  request,
  first,
  onChange,
}: {
  api: RequestsApi;
  request: WorkRequest;
  first: Page;
  onChange: (request: WorkRequest) => void;
}) {
  const { id, editsRequirements: edits } = request;
  /** What they've typed that isn't saved yet. The rest is what the server has. */
  const [mine, setMine] = useState<Partial<Page>>({});
  const { error, run } = useChange();
  const keep = useRef(onChange);
  useEffect(() => {
    keep.current = onChange;
  });
  useEffect(() => {
    if (!Object.keys(mine).length) return;
    const soon = setTimeout(() => {
      void run(async () => {
        keep.current(await api.saveRequirements(id, mine));
        // Anything typed while it was saving stays.
        setMine((now) =>
          Object.fromEntries(
            Object.entries(now).filter(([key, words]) => mine[key as keyof Page] !== words),
          ),
        );
      });
    }, PAUSE_MS);
    return () => {
      clearTimeout(soon);
    };
  }, [api, id, mine, run]);
  /** Someone who only reads them sees what's there, and what isn't in one line. */
  const empty = edits ? [] : PARTS.filter(({ key }) => !first[key]);
  return (
    <div className="requirements">
      {PARTS.filter((each) => !empty.includes(each)).map(({ key, label, hint, rows, max }) =>
        edits ? (
          <Field key={key} label={label} hint={hint}>
            <Textarea
              rows={rows}
              maxLength={max}
              value={mine[key] ?? first[key]}
              onChange={({ target }) => {
                setMine((now) => ({ ...now, [key]: target.value }));
              }}
            />
          </Field>
        ) : (
          <section key={key} className="request-step">
            <h3>{label}</h3>
            <p className="case-words">{first[key]}</p>
          </section>
        ),
      )}
      {empty.length > 0 && (
        <p className="muted small">
          Not written yet: {empty.map(({ label }) => label.toLowerCase()).join(", ")}.
        </p>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </div>
  );
}
