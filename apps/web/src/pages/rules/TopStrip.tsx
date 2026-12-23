import { Button } from "@arch-desk/ui";
import { GitBranch } from "lucide-react";
import type { Me, Standards } from "../../api";
import { href } from "../../route";
import { when } from "../../when";
import { changed, count } from "./words";

/** Where the rules come from, the version in use and the last sync. */
export function TopStrip({ standards, me }: { standards: Standards; me: Me }) {
  const { repo, inUse, lastSyncedAt } = standards;
  return (
    <section className="rules-strip" aria-label="Where the rules come from">
      <GitBranch size={18} strokeWidth={1.75} aria-hidden="true" />
      <dl>
        <div>
          <dt>Repo</dt>
          <dd className="mono">{repo}</dd>
        </div>
        <div>
          <dt>In use</dt>
          <dd>{inUse ? `Version ${String(inUse.number)}` : "None yet"}</dd>
        </div>
        <div>
          <dt>Last synced</dt>
          <dd>{lastSyncedAt ? when(lastSyncedAt) : "Not yet"}</dd>
        </div>
      </dl>
      {me.can.includes("rules.versions") && (
        <a href={href("standards", "connection")}>Connection settings</a>
      )}
    </section>
  );
}

interface WaitingProps {
  waiting: NonNullable<Standards["waiting"]>;
  /** The version reviews use until this one is published. */
  inUse: number | null;
  me: Me;
  onCheck: (version: number) => void;
}

/** A newer version that reviews don't use yet. */
export function Waiting({ waiting, inUse, me, onCheck }: WaitingProps) {
  const { number, status, problems, added, changed: edited, removed } = waiting;
  const name = `Version ${String(number)}`;
  const until = inUse === null ? "" : ` Reviews use ${String(inUse)} until then.`;
  const sees = me.can.includes("rules.versions");
  if (status === "broken") {
    return (
      <section className="rules-new broken" aria-label={`${name} has problems`}>
        <span>
          <b>
            {name} has {count(problems, "problem")}
          </b>
          <small>It can&apos;t be used until the files are fixed in Git and synced.{until}</small>
        </span>
        {sees && <a href={href("standards", "connection")}>See the problems</a>}
      </section>
    );
  }
  const publishes = me.can.includes("rules.publish");
  return (
    <section className="rules-new" aria-label={`${name} is waiting`}>
      <span>
        <b>
          {name} {publishes ? "is ready to check" : "is waiting for a rules owner"}
        </b>
        <small>
          {changed({ added: added ?? 0, changed: edited ?? 0, removed: removed ?? 0 })}. It&apos;s
          used once it&apos;s published.{until}
        </small>
      </span>
      {sees && (
        <Button
          onClick={() => {
            onCheck(number);
          }}
        >
          See what changed
        </Button>
      )}
    </section>
  );
}
