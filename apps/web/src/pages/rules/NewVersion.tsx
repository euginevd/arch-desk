import { Badge, Button, Panel } from "@arch-desk/ui";
import type { Version } from "../../api";
import { count } from "./words";

/** "standards/std-1.md: The type is…" as its file and what's wrong with it. */
function split(problem: string): { file: string | null; says: string } {
  const at = problem.indexOf(": ");
  const file = problem.slice(0, at);
  // Only a path comes before the colon. A sentence with a colon in it stays whole.
  return at > 0 && !file.includes(" ")
    ? { file, says: problem.slice(at + 2) }
    : { file: null, says: problem };
}

interface NewVersionProps {
  version: Version;
  /** They came from someone's computer, so there's no repo to sync. */
  uploaded: boolean;
  inUse: number | null;
  canPublish: boolean;
  onCheck: () => void;
}

/** The newest version, when reviews don't use it yet: what's wrong with it, or how to publish. */
export function NewVersion({ version, uploaded, inUse, canPublish, onCheck }: NewVersionProps) {
  const name = `Version ${String(version.number)}`;
  const until =
    inUse === null
      ? "No review can start until one is published."
      : `Reviews keep using version ${String(inUse)} until then.`;
  if (version.status === "broken") {
    return (
      <Panel
        title={`${name} has ${count(version.problems.length, "problem")}`}
        actions={<Badge tone="bad">Can&apos;t be used</Badge>}
      >
        <p className="muted small">
          Fix these files{uploaded ? ", then upload them again" : " in Git, then press Sync now"}.{" "}
          {until}
        </p>
        <ul className="rule-problems">
          {version.problems.map(split).map(({ file, says }, at) => (
            <li key={at}>
              {file && <span className="mono">{file}</span>}
              {says}
            </li>
          ))}
        </ul>
      </Panel>
    );
  }
  return (
    <Panel
      title={canPublish ? `${name} is ready to check` : `${name} is waiting for a rules owner`}
      actions={
        <Button small variant={canPublish ? "primary" : "secondary"} onClick={onCheck}>
          {canPublish ? "Check and publish" : "See what changed"}
        </Button>
      }
    >
      <p className="muted small">
        It has {count(version.ruleCount, "rule")}, and no problems.{" "}
        {canPublish ? "" : "Only a rules owner can publish it. "}
        {until}
      </p>
    </Panel>
  );
}
