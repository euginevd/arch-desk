import { Badge, Button } from "@arch-desk/ui";
import { GitBranch } from "lucide-react";
import type { Me, Standards } from "../../api";
import { when } from "../../when";
import { changed, count, short, syncState } from "./words";

/** The standards source: its repo, the exact commit in use, and how the last sync went. */
export function TopStrip({ standards }: { standards: Standards }) {
  const { repo, repoLink, branch, inUse, lastSyncedAt, lastTriedAt, lastProblem } = standards;
  const { tone, says } = syncState(standards);
  return (
    <section className="rules-strip" aria-label="Standards source">
      <GitBranch size={18} strokeWidth={1.75} aria-hidden="true" />
      <dl>
        <div>
          <dt>{branch ? "Repository" : "Source"}</dt>
          <dd>
            {repoLink ? (
              <a href={repoLink} target="_blank" rel="noreferrer">
                {repo}
              </a>
            ) : (
              repo
            )}
            {branch && <small>Branch {branch}</small>}
          </dd>
        </div>
        <div>
          <dt>In use</dt>
          <dd>
            {inUse ? `Version ${String(inUse.number)}` : "None yet"}
            {inUse && (
              <small>
                {inUse.commitLink ? "Commit " : "Fingerprint "}
                {inUse.commitLink ? (
                  <a className="mono" href={inUse.commitLink} target="_blank" rel="noreferrer">
                    {short(inUse.commit)}
                  </a>
                ) : (
                  <span className="mono">{short(inUse.commit)}</span>
                )}
              </small>
            )}
          </dd>
        </div>
        {inUse?.publishedAt && (
          <div>
            <dt>Published</dt>
            <dd>
              {when(inUse.publishedAt)}
              {inUse.publishedBy && <small>By {inUse.publishedBy}</small>}
            </dd>
          </div>
        )}
        <div>
          <dt>{branch ? "Last successful sync" : "Last uploaded"}</dt>
          <dd>{lastSyncedAt ? when(lastSyncedAt) : "Not yet"}</dd>
        </div>
        <div>
          <dt>Sync status</dt>
          <dd>
            <Badge tone={tone}>{says}</Badge>
            {lastProblem && (
              <small>
                {lastTriedAt && `${when(lastTriedAt)}. `}
                {lastProblem}
              </small>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

interface WaitingProps {
  waiting: NonNullable<Standards["waiting"]>;
  /** The version reviews use until this one is published. */
  inUse: number | null;
  me: Me;
  onCheck: (version: number) => void;
  onProblems: () => void;
}

/** A newer version that reviews don't use yet. */
export function Waiting({ waiting, inUse, me, onCheck, onProblems }: WaitingProps) {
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
          <small>It can&apos;t be used until the files are fixed and loaded again.{until}</small>
        </span>
        {sees && <Button onClick={onProblems}>See the problems</Button>}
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
