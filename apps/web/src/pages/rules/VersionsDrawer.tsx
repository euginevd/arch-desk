import { Badge, Drawer, ErrorNotice, Loading, type Tone } from "@arch-desk/ui";
import type { RulesApi, Version } from "../../api";
import { useLoaded } from "../../use-loaded";
import { whenSaid } from "../../when";
import { count } from "./words";

const STATUS: Record<Version["status"], { tone: Tone; label: string }> = {
  draft: { tone: "warn", label: "Not published" },
  broken: { tone: "bad", label: "Has problems" },
  published: { tone: "good", label: "In use" },
  superseded: { tone: "neutral", label: "Replaced" },
};

/** "standards/std-1.md: The type is…" as its file and what's wrong with it. */
function split(problem: string): { file: string | null; says: string } {
  const at = problem.indexOf(": ");
  const file = problem.slice(0, at);
  // Only a path comes before the colon. A sentence with a colon in it stays whole.
  return at > 0 && !file.includes(" ")
    ? { file, says: problem.slice(at + 2) }
    : { file: null, says: problem };
}

/** The newest version can't be used: which files to fix, and what's wrong with each. */
function Problems({ version, uploaded }: { version: Version; uploaded: boolean }) {
  const title = `Version ${String(version.number)} has ${count(version.problems.length, "problem")}`;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <p className="muted small">
        Fix these files{uploaded ? ", then upload them again" : " in Git, then sync again"} in
        Connections.
      </p>
      <ul className="rule-problems">
        {version.problems.map(split).map(({ file, says }, at) => (
          <li key={at}>
            {file && <span className="mono">{file}</span>}
            {says}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every version loaded, newest first, and what's wrong with the newest if it can't be used. */
export function VersionsDrawer({
  api,
  onClose,
}: {
  api: Pick<RulesApi, "setUp">;
  onClose: () => void;
}) {
  const { data, error } = useLoaded(api.setUp);
  const newest = data?.versions[0];
  return (
    <Drawer title="Versions" onClose={onClose}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the versions…</Loading>}
      {newest?.status === "broken" && (
        <Problems version={newest} uploaded={data?.connection?.access === "upload"} />
      )}
      {data && !newest && <p className="muted">Nothing has been loaded yet.</p>}
      <ul className="rows" aria-label="Every version">
        {data?.versions.map((version) => (
          <li key={version.number}>
            <span>
              Version {version.number}
              <small>
                {count(version.ruleCount, "rule")} at{" "}
                <span className="mono">{version.commit.slice(0, 7)}</span>. Loaded by{" "}
                {version.loadedBy}, {whenSaid(version.loadedAt)}.
                {version.publishedBy &&
                  version.publishedAt &&
                  ` Published by ${version.publishedBy}, ${whenSaid(version.publishedAt)}.`}
              </small>
            </span>
            <Badge tone={STATUS[version.status].tone}>{STATUS[version.status].label}</Badge>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}
