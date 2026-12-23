import { randomUUID } from "node:crypto";
import type { Finding } from "@arch-desk/schemas";
import type { Db } from "../../../apps/api/src/db.ts";
import { designs } from "../../../apps/api/src/designs.ts";
import { testDb } from "../../../apps/api/src/testing.ts";
import { loadDesigns, loadEvalRules, type TestVersion } from "../load.ts";

// The desk the assistant is tested on: seven of the test designs, in two teams, with the problems
// planted in each as its findings. It's a real database in memory, so the assistant reads through
// the app's own checks. The held-back designs are never in it.

export const ORG = "health-assist";
/** Who drafted what's here. No agent ran. */
const LEAD = "chief-architect@1.0.0";

interface Placed {
  slug: string;
  team: "claims" | "field";
  /** How far it's got. */
  end: "draft" | "sent-back" | "signed";
  summary: string;
}
const PLACED: readonly Placed[] = [
  {
    slug: "case-summary",
    team: "claims",
    end: "draft",
    summary: "The summaries save time, but customer data leaves the country.",
  },
  {
    slug: "leaflet-translation",
    team: "claims",
    end: "draft",
    summary: "Three weeks becomes three days, and a person signs off every leaflet.",
  },
  {
    slug: "tender-summary",
    team: "claims",
    end: "draft",
    summary: "The tender text isn't protected the way the rules ask.",
  },
  {
    slug: "contractor-portal",
    team: "field",
    end: "draft",
    summary: "Outside files and outside traffic come in without a control.",
  },
  {
    slug: "sensor-dashboard",
    team: "field",
    end: "draft",
    summary: "The receiver takes anything it's sent, and nobody owns the readings.",
  },
  {
    slug: "email-triage-agent",
    team: "field",
    end: "sent-back",
    summary: "The agent acts on emails nobody has checked.",
  },
  {
    slug: "outage-map",
    team: "claims",
    end: "signed",
    summary: "A public map with no personal data, and every problem in it is fixed.",
  },
];

export interface World {
  db: Db;
  /** The ids a question's @names stand for. */
  ids: Record<string, { design: string; decision: string }>;
  close: () => Promise<void>;
}

const day = (from: number) => new Date(Date.now() + from * 86_400_000).toISOString();

function findingsIn({ problems }: TestVersion, fixed: boolean): Finding[] {
  return problems.map((problem, i) => {
    const { title, rule, where, evidence, level, why, fix } = problem;
    const raisedBy = problem.agents.map((agent) => `${agent}@1.0.0`);
    return {
      ...{ title, rule, where, evidence, level, why, fix, raisedBy },
      id: `F-${String(i + 1).padStart(2, "0")}`,
      reasons: raisedBy.map((agent) => ({ agent, level, why, evidence })),
      status: fixed ? "fixed" : "open",
      fixedAt: fixed ? day(0) : null,
      exceptionId: null,
    };
  });
}

export async function assistantWorld(): Promise<World> {
  const db = await testDb();
  const { rules, problems } = await loadEvalRules();
  if (problems.length) throw new Error(problems.join("\n"));
  const source = "example/rules";
  const commit = "c".repeat(40);
  await db.query(
    `INSERT INTO rules_versions (org_id, number, repo_full_name, branch, commit_sha, status, rules,
                                 loaded_by, published_by, published_at)
     VALUES ($1, 1, $2, 'main', $3, 'published', $4::jsonb, 'p-mei', 'p-mei', now())`,
    [ORG, source, commit, JSON.stringify(rules)],
  );
  // A second project team, so there's someone else's work to keep from the first.
  await db.query(
    "INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org')",
  );
  await db.query("INSERT INTO person_roles VALUES ('p-ana', $1, 'project_team')", [ORG]);
  await db.query(
    "INSERT INTO project_teams (id, org_id, name) VALUES ('field', $1, 'Field services')",
    [ORG],
  );
  await db.query("INSERT INTO project_team_members VALUES ('field', 'p-ana')");

  const store = designs(db);
  const written = loadDesigns();
  const ids: World["ids"] = {};
  for (const { slug, team, end, summary } of PLACED) {
    const design = written.find((each) => each.slug === slug);
    const version = design?.versions[0];
    if (!design || !version) throw new Error(`There's no test design called ${slug}`);
    const { id } = await store.submit(
      ORG,
      { name: design.title, teamId: team, aiSystem: design.ai },
      {
        stage: "design",
        source: { kind: "document", files: ["design.md"], sha256: "a".repeat(64) },
        parts: version.parts,
        missing: [],
        text: version.text,
        files: [],
        byId: team === "claims" ? "p-tom" : "p-ana",
      },
    );
    const review = await store.startReview(ORG, id, 1, {
      source,
      version: 1,
      commit,
      loadedAt: day(0),
    });
    const findings = findingsIn(version, end === "signed");
    const decision = await store.draft(review, findings, {
      draftedBy: LEAD,
      draftedAt: day(0),
      conditions: [],
      summary,
      openPoints: [],
      result: findings.some((each) => each.status === "open") ? "send-back" : "approve",
      tradeOffs: [],
      agents: [LEAD],
      models: ["none"],
    });
    // The draft is in, so there's nothing left for an engine to do on it.
    await db.query("DELETE FROM jobs WHERE ref = $1", [review.id]);
    if (end === "sent-back") {
      await store.sendBack(ORG, decision, {
        reasons: "A person has to decide each refund. Bring back a version where one does.",
        byId: "p-alex",
      });
    }
    if (end === "signed") {
      await store.sign(ORG, decision, {
        result: "approve",
        conditions: [],
        reasons: "Every problem is fixed.",
        byId: "p-priya",
        byName: "Priya Natarajan",
      });
    }
    if (slug === "contractor-portal") {
      const login = findings.find((each) => each.title.includes("admin login"));
      await store.acceptFinding(ORG, decision, login?.id ?? "", {
        reason: "The new sign-in arrives next month.",
        endsOn: day(20).slice(0, 10),
        byId: "p-alex",
      });
    }
    ids[slug] = { design: id, decision };
  }
  // The assistant only takes a question while an engine with a model is there.
  await db.query("INSERT INTO engine_status (worker, has_model) VALUES ($1, true)", [randomUUID()]);
  return { db, ids, close: () => db.close() };
}
