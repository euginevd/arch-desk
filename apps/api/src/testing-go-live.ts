import type { ProfileId } from "@arch-desk/assurance";
import { signedDesign } from "@arch-desk/assurance/testing";
import type { Finding } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { DESIGN_REVIEW, designs, sha256 } from "./designs.ts";
import { cancel } from "./jobs.ts";
import { sampleRules } from "./testing-designs.ts";

// For tests: a design an architect signed, with the security findings a go-live review's tests come
// from. It goes through the same code as a real one, so the record is a real record.

const ORG = "health-assist";
const TEXT = "# The agent under test\n\nEvery lookup checks who's asking.";

export interface Signed {
  designId: string;
  decisionId: string;
}

/** Signs a design for one of the local stand-ins, or the next version of `to`. */
export async function signDesign(
  db: Db,
  profile: ProfileId = "health-assist-v0",
  over: {
    to?: string;
    name?: string;
    teamId?: string;
    byId?: string;
    signerId?: string;
    findings?: Finding[];
  } = {},
): Promise<Signed> {
  const store = designs(db);
  const { rows } = await db.query(
    "SELECT 1 FROM rules_versions WHERE org_id = $1 AND status = 'published'",
    [ORG],
  );
  if (!rows.length) await sampleRules(db, ORG);
  const byId = over.byId ?? "p-tom";
  const text = over.to ? `${TEXT} A person agrees to anything over the limit.` : TEXT;
  const submission = {
    ...{ text, stage: "build" as const, byId, files: [], missing: [] },
    parts: {},
    source: { kind: "document" as const, files: ["design.md"], sha256: sha256(text) },
  };
  const at = over.to
    ? await store.resubmit(ORG, over.to, submission)
    : await store.submit(
        ORG,
        { name: over.name ?? "The agent", teamId: over.teamId ?? "claims", aiSystem: true },
        submission,
      );
  const { rows: used } = await db.query<{ number: number; commit_sha: string; repo: string }>(
    `SELECT number, commit_sha, repo_full_name AS repo FROM rules_versions
      WHERE org_id = $1 AND status = 'published'`,
    [ORG],
  );
  const rules = used[0];
  if (!rules) throw new Error("No rules");
  const review = await store.startReview(ORG, at.id, at.version, {
    ...{ source: rules.repo, version: rules.number, commit: rules.commit_sha },
    loadedAt: new Date().toISOString(),
  });
  await cancel(db, { kind: DESIGN_REVIEW, ref: review.id });
  const decisionId = await store.draft(
    review,
    over.findings ?? [...signedDesign(profile).findings],
    {
      draftedBy: "chief-architect@1.0.0",
      draftedAt: new Date().toISOString(),
      summary: "Approved, with the checks in code.",
      result: "approve",
      ...{ conditions: [], tradeOffs: [], openPoints: [] },
      agents: ["chief-architect@1.0.0", "security-architect@1.0.0"],
      models: ["stand-in"],
    },
  );
  await store.sign(ORG, decisionId, {
    ...{ result: "approve" as const, conditions: [], reasons: "It's sound." },
    byId: over.signerId ?? "p-alex",
    byName: "Alex Reid",
  });
  return { designId: at.id, decisionId };
}
