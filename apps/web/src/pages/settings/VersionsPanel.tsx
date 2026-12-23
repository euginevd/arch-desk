import { Badge, Panel, type Tone } from "@arch-desk/ui";
import type { Version } from "../../api";
import { when } from "../../when";
import { count } from "../rules/words";

const STATUS: Record<Version["status"], { tone: Tone; label: string }> = {
  draft: { tone: "warn", label: "Not published" },
  broken: { tone: "bad", label: "Has problems" },
  published: { tone: "good", label: "In use" },
  superseded: { tone: "neutral", label: "Replaced" },
};

/** Every version loaded, newest first. */
export function VersionsPanel({ versions }: { versions: readonly Version[] }) {
  return (
    <Panel title="Versions">
      <ul className="rows">
        {versions.map((version) => (
          <li key={version.number}>
            <span>
              Version {version.number}
              <small>
                {count(version.ruleCount, "rule")} at{" "}
                <span className="mono">{version.commit.slice(0, 7)}</span>. Loaded by{" "}
                {version.loadedBy}, {when(version.loadedAt)}.
                {version.publishedBy &&
                  version.publishedAt &&
                  ` Published by ${version.publishedBy}, ${when(version.publishedAt)}.`}
              </small>
            </span>
            <Badge tone={STATUS[version.status].tone}>{STATUS[version.status].label}</Badge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
