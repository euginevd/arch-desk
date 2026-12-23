import { Badge, Button, Drawer, ErrorNotice, Loading, type Tone } from "@arch-desk/ui";
import { type ReactNode, useCallback } from "react";
import type { Changes, Rule, RulesApi } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";
import { RuleWords } from "./RuleWords";
import { changed, TYPE } from "./words";

/** What a rule's file can say, in the order a person reads it. */
const PARTS: readonly { key: Exclude<keyof Rule, "id">; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "text", label: "Rule" },
  { key: "strength", label: "Must or should" },
  { key: "why", label: "Why" },
  { key: "passes", label: "Passes" },
  { key: "fails", label: "Fails" },
  { key: "forProject", label: "For a project" },
  { key: "owner", label: "Owner" },
  { key: "type", label: "Type" },
  { key: "path", label: "File in Git" },
];

interface ItemProps {
  rule: Rule;
  tone: Tone;
  what: string;
  children: ReactNode;
}
const Item = ({ rule, tone, what, children }: ItemProps) => (
  <li>
    <Badge tone={tone}>{what}</Badge>
    <b>
      {TYPE[rule.type].one}: {rule.name}
    </b>
    <small className="mono">{rule.id}</small>
    {children}
  </li>
);

function Edits({ before, after }: Changes["changed"][number]) {
  return PARTS.filter(({ key }) => before[key] !== after[key]).map(({ key, label }) => (
    <div key={key} className="rule-edit">
      <small>{label}</small>
      {before[key] && (
        <p>
          <span className="visually-hidden">Before: </span>
          <del>
            <RuleWords links={false}>{before[key]}</RuleWords>
          </del>
        </p>
      )}
      <p>
        <span className="visually-hidden">After: </span>
        <RuleWords links={false}>{after[key] ?? "Taken out"}</RuleWords>
      </p>
    </div>
  ));
}

function List({ changes }: { changes: Changes }) {
  const { from, added, removed } = changes;
  return (
    <>
      <h2>{from === null ? "The first version" : `What changed since version ${String(from)}`}</h2>
      <p className="muted small">
        {changed({
          added: added.length,
          changed: changes.changed.length,
          removed: removed.length,
        })}
        .
      </p>
      <ul className="rule-changes">
        {removed.map((rule) => (
          <Item key={rule.id} rule={rule} tone="bad" what="Removed">
            <p className="muted">
              <RuleWords links={false}>{rule.text}</RuleWords>
            </p>
          </Item>
        ))}
        {changes.changed.map(({ before, after }) => (
          <Item key={after.id} rule={after} tone="warn" what="Changed">
            <Edits before={before} after={after} />
          </Item>
        ))}
        {added.map((rule) => (
          <Item key={rule.id} rule={rule} tone="good" what="Added">
            <p>
              <RuleWords links={false}>{rule.text}</RuleWords>
            </p>
          </Item>
        ))}
      </ul>
    </>
  );
}

interface ChangesDrawerProps {
  api: RulesApi;
  version: number;
  canPublish: boolean;
  onClose: () => void;
  onPublished: () => Promise<void>;
}

/** What a new version changes in the rules in use. A rules owner reads it, then publishes. */
export function ChangesDrawer({
  api,
  version,
  canPublish,
  onClose,
  onPublished,
}: ChangesDrawerProps) {
  const load = useCallback(() => api.changes(version), [api, version]);
  const { data: changes, error: loadError } = useLoaded(load);
  const { busy, error, run } = useChange();

  const publish = async () => {
    if (await run(() => api.publish(version))) await onPublished();
  };

  return (
    <Drawer
      title={`Version ${String(version)}`}
      onClose={onClose}
      footer={
        changes && (
          <>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <p className="muted small rule-publish">
              {canPublish
                ? `New reviews use version ${String(version)} once it's published. Signed decisions keep the version they used.`
                : "Reviews use it once a rules owner publishes it."}
            </p>
            {canPublish && (
              <Button wide disabled={busy} onClick={() => void publish()}>
                {busy ? "Publishing…" : `Publish version ${String(version)}`}
              </Button>
            )}
          </>
        )
      }
    >
      {loadError && <ErrorNotice>{loadError}</ErrorNotice>}
      {!changes && !loadError && <Loading>Comparing the rules…</Loading>}
      {changes && <List changes={changes} />}
    </Drawer>
  );
}
