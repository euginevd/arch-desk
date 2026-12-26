import { agentCalled } from "@arch-desk/engine";
import {
  architect,
  ARCHITECTS,
  type Architect,
  CHIEF,
  type HandedOver,
  MODELLER,
  partNames,
  toThreatModel,
} from "@arch-desk/architecture";
import { type DesignFile, intake, readDesignFile } from "@arch-desk/checks";
import type {
  Brief,
  Condition,
  DecisionRecord,
  Finding,
  NewFinding,
  Rule,
  RulesVersion,
  Task,
} from "@arch-desk/schemas";
import { type Config, demoOn } from "./config.ts";
import { conversation } from "./conversation.ts";
import type { Db } from "./db.ts";
import * as made from "./demo-data.ts";
import { loadDemoGoLive } from "./demo-go-live.ts";
import { DESIGN_REVIEW, designs, type Draft, sha256, type Submission } from "./designs.ts";
import { loadDemoPortfolio } from "./demo-portfolio.ts";
import type { FileStore } from "./files.ts";
import { cancel } from "./jobs.ts";
import { log } from "./log.ts";
import { people } from "./people.ts";
import { rules } from "./rules.ts";
import {
  addReviewers,
  DEMO_ORG,
  dropSurnames,
  OLD_DEMO_ORG,
  seedDemo,
  startEmpty,
} from "./seed.ts";
import { keepThreatModel } from "./threat-model-jobs.ts";
import { today } from "./today.ts";

// The demo (docs/experience.md 1): anyone can sign in as a role. It starts empty, with one person for
// each role, and never shares a database with a real organisation. The designs in here are only
// for the automated checks, which turn on SEED_DEMO. They never go in an install people use.

/** Named on every seeded review, where another names the model it ran on. */
export const NO_MODEL = "No AI model";

const ORG = DEMO_ORG.id;
const [TEAM, TOM, ALEX, PRIYA, MEI, JORDAN] = [
  "claims",
  "p-tom",
  "p-alex",
  "p-priya",
  "p-mei",
  "p-jordan",
] as const;

/**
 * Before the server starts: stops it if the demo's sign-in would open a real organisation, then
 * adds what a new one needs. It's safe to run on every start.
 */
export async function startDemo(
  config: Pick<Config, "LOCAL_SIGN_IN" | "SEED_DEMO"> &
    Partial<Pick<Config, "DEMO" | "DEMO_COMPANY">>,
  db: Db,
  files: FileStore,
): Promise<void> {
  if (!demoOn(config)) return;
  const { rows } = await db.query(
    "SELECT 1 FROM organisations WHERE id <> $1 AND NOT (id = $2 AND name = $3) LIMIT 1",
    [ORG, OLD_DEMO_ORG.id, OLD_DEMO_ORG.name],
  );
  if (rows.length) {
    throw new Error(
      "This database has a real organisation in it, so the server won't start with the demo on. " +
        "Turn off DEMO, LOCAL_SIGN_IN and SEED_DEMO, or give the demo a database of its own. " +
        "If it's a demo from an older version, set DEMO_ORG_ID to its organisation's id to keep its " +
        "work, or start it afresh: docker compose down -v, then up.",
    );
  }
  if (!config.SEED_DEMO) {
    if (!config.DEMO) return;
    if (await startEmpty(db, config.DEMO_COMPANY)) log("demo-started-empty");
    await dropSurnames(db);
    const added = await addReviewers(db);
    if (added.length) log("demo-reviewers-added", { says: added.join(", ") });
    return;
  }
  await seedDemo(db, config.DEMO_COMPANY);
  if (await loadDemoWork(db, files)) log("demo-loaded");
  const again = await loadDemoAml(db, files);
  if (again) log("demo-aml-loaded");
  // By itself, so a demo that was loaded before there were threat models gets it too.
  if (await loadDemoThreats(db, again)) log("demo-threats-loaded");
  if (await loadDemoGoLive(db, files)) log("demo-go-live-loaded");
  if (await loadDemoPortfolio(db)) log("demo-portfolio-loaded");
  if (await startWithArchitecture(db)) log("demo-architecture-only");
}

/** The demo opens with only Architecture on, once. After that the switches are the admin's. */
export async function startWithArchitecture(db: Db): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const { rows } = await tx.query(
      "SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.architecture-only'",
      [ORG],
    );
    if (rows.length) return false;
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.architecture-only')", [
      ORG,
    ]);
    await tx.query(
      "DELETE FROM org_features WHERE org_id = $1 AND feature <> 'architecture-team'",
      [ORG],
    );
    return true;
  });
}

/**
 * Puts a finished threat model on the demo's AML alert agents, once. The design has to be the
 * demo's own, word for word, with the review made up here. One a person sent in is never touched,
 * and neither is one that already has a threat model. `again` is for a design that was only just
 * loaded. Answers whether it was added.
 */
export async function loadDemoThreats(db: Db, again = false): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const before = await tx.query(
      "SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.load-threats'",
      [ORG],
    );
    if (before.rows.length && !again) return false;
    const { name, text, threats } = made.AML_AGENTS;
    const { text: words } = intake([readDesignFile("Design.md", new TextEncoder().encode(text))]);
    const { rows } = await tx.query<{
      design: string;
      version: number;
      review: string;
      sha256: string;
      by: string;
    }>(
      `SELECT d.id AS design, v.version, r.id AS review, v.sha256, p.name AS by
         FROM designs d
         JOIN design_versions v ON v.design_id = d.id AND v.sha256 = $4
         JOIN design_reviews r ON r.design_id = d.id AND r.design_version = v.version
         JOIN people p ON p.id = $3
         JOIN person_roles o ON o.person_id = p.id AND o.org_id = $1 AND o.role = 'named_architect'
        WHERE d.org_id = $1 AND d.name = $2 AND v.text_deleted_at IS NULL
          AND r.status IN ('drafted', 'sent-back', 'signed')
          AND NOT EXISTS (SELECT 1 FROM threat_models t WHERE t.design_id = d.id)
        ORDER BY d.id`,
      [ORG, name, ALEX, sha256(words)],
    );
    for (const { design, version, review, sha256: fingerprint, by } of rows) {
      const tasks = (await designs(tx).review(ORG, review))?.tasks ?? [];
      if (!tasks.length || tasks.some((task) => task.model !== NO_MODEL)) continue;
      await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-threats')", [
        ORG,
      ]);
      const asked = await tx.query<{ id: string }>(
        `INSERT INTO threat_models (org_id, review_id, design_id, design_version, asked_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [ORG, review, design, version, ALEX],
      );
      await keepThreatModel(tx, {
        ...{ id: asked.rows[0]?.id ?? "", orgId: ORG, reviewId: review, askedBy: by },
        design: { id: design, name, version, sha256: fingerprint },
        model: toThreatModel(threats),
        ...{ writtenBy: agentCalled(MODELLER).ref, ranOn: NO_MODEL },
      });
      return true;
    }
    return false;
  });
}

/**
 * Puts a design at each stage: one to sign, one sent back, one stopped, one missing a part, and two
 * signed with an exception each. All of it lands in one transaction, through the same code the app
 * uses, so no engine ever sees a review waiting and no model is called. Answers false when it was
 * loaded before, when someone it needs has been removed, or while a connected repo has no rules
 * published yet. A later start tries that last one again.
 */
export async function loadDemoWork(db: Db, files: FileStore): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Held, so two servers starting together load it once.
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const before = await tx.query(
      "SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.load-bank'",
      [ORG],
    );
    const { rows: known } = await tx.query<{ id: string; name: string }>(
      `SELECT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id AND r.org_id = $1
        WHERE p.id = ANY($2::text[]) AND EXISTS (SELECT 1 FROM project_teams WHERE id = $3)
        GROUP BY p.id`,
      [ORG, [TOM, ALEX, PRIYA, MEI, JORDAN], TEAM],
    );
    if (before.rows.length || known.length < 5) return false;
    const inUse = await rulesInUse(tx);
    if (!inUse) return false;
    // The log is only ever added to, so this is how a later start knows.
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-bank')", [ORG]);
    const name = (id: string) => known.find((each) => each.id === id)?.name ?? id;
    await load(tx, files, inUse, name);
    return true;
  });
}

/**
 * Gives a demo loaded before the AML alert agents had a second version the whole story, once, as a
 * new design. The one it has already stays as it is.
 */
export async function loadDemoAml(db: Db, files: FileStore): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const { text } = made.AML_AGENTS.first;
    const { text: words } = intake([readDesignFile("Design.md", new TextEncoder().encode(text))]);
    const { rows } = await tx.query<{ loaded: boolean; has: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM audit_log
                       WHERE org_id = $1 AND action = 'demo.load-bank')
                AND EXISTS (SELECT 1 FROM project_teams WHERE org_id = $1 AND id = $3) AS loaded,
              EXISTS (SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.load-aml')
                OR EXISTS (SELECT 1 FROM designs d JOIN design_versions v ON v.design_id = d.id
                            WHERE d.org_id = $1 AND v.sha256 = $2) AS has`,
      [ORG, sha256(words), TEAM],
    );
    const inUse = rows[0]?.loaded && !rows[0].has ? await rulesInUse(tx) : null;
    if (!inUse) return false;
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-aml')", [ORG]);
    await loadAml(tx, files, inUse);
    return true;
  });
}

export const inDays = today;

/** What the made-up designs are made with: the same code the app uses, with no model called. */
export function demoDesigns(tx: Db, files: FileStore, inUse: InUse) {
  const store = designs(tx);

  const submission = async (text: string, byId: string): Promise<Submission> => {
    const bytes = new TextEncoder().encode(text);
    const file: DesignFile = readDesignFile("Design.md", bytes);
    const found = intake([file]);
    return {
      ...found,
      source: { kind: "document", files: [file.name], sha256: sha256(found.text) },
      stage: "design",
      files: [{ name: file.name, ...(await files.put(ORG, bytes)) }],
      byId,
    };
  };

  /** Starts a review as the app does, and takes its job back out before any engine can see it. */
  const start = async (at: { id: string; version: number }) => {
    const review = await store.startReview(ORG, at.id, at.version, inUse.version);
    await cancel(tx, { kind: DESIGN_REVIEW, ref: review.id });
    return review;
  };

  const draft = async (
    at: { id: string; version: number },
    written: {
      findings: made.DemoFinding[];
      /** A finding of the version before that this one fixed. */
      fixed?: made.DemoFinding;
      summary: string;
      result: DecisionRecord["result"];
      conditions?: Condition[];
      tradeOffs?: Draft["tradeOffs"];
    },
  ) => {
    const review = await start(at);
    const now = new Date().toISOString();
    const as = (each: made.DemoFinding) => ({
      ...{ by: each.by, differs: each.differs, finding: asNew(each, inUse) },
    });
    const raised = written.findings.map(as);
    const findings = [
      // A fixed one keeps the number it had, so it comes first.
      ...(written.fixed ? [as(written.fixed)] : []),
      ...raised,
    ].map(({ by, differs, finding }, i): Finding => {
      const { level, why, evidence } = finding;
      const fixed = written.fixed !== undefined && i === 0;
      return {
        ...finding,
        id: `F-${String(i + 1).padStart(2, "0")}`,
        raisedBy: by.map((each) => architect(each).ref),
        reasons: by.map((each) => ({
          agent: architect(each).ref,
          level,
          why,
          evidence,
          ...differs?.[each],
        })),
        status: fixed ? "fixed" : "open",
        fixedAt: fixed ? now : null,
        exceptionId: null,
      };
    });
    const tasks = ["plan", ...ARCHITECTS, "join"].map((step) => done(step, now));
    await store.progress(review.id, {
      status: "running",
      tasks,
      briefs: briefs(at, inUse.rules),
      answers: ARCHITECTS.map((each) =>
        handed(
          each,
          now,
          raised.filter(({ by }) => by.includes(each)).map(({ finding }) => finding),
        ),
      ),
    });
    return store.draft(review, findings, {
      draftedBy: architect(CHIEF).ref,
      draftedAt: now,
      summary: written.summary,
      result: written.result,
      conditions: written.conditions ?? [],
      tradeOffs: written.tradeOffs ?? [],
      openPoints: findings
        .filter((each) => each.status === "open")
        .map((each) => ({ kind: "open-finding", findingId: each.id, text: each.title })),
      agents: [CHIEF, ...ARCHITECTS].map((each) => architect(each as Architect).ref),
      models: [NO_MODEL],
    });
  };

  return { store, submission, start, draft };
}

async function load(
  tx: Db,
  files: FileStore,
  inUse: InUse,
  name: (id: string) => string,
): Promise<void> {
  const { store, submission, start, draft } = demoDesigns(tx, files, inUse);

  // Signed on its second version, with an exception about to end.
  const { first, second, fixed } = made.POLICY_SEARCH;
  const search = await store.submit(
    ORG,
    { name: made.POLICY_SEARCH.name, teamId: TEAM, aiSystem: made.POLICY_SEARCH.aiSystem },
    await submission(first.text, TOM),
  );
  const refused = await draft(search, {
    findings: first.findings,
    summary:
      "Lenders would find the right rule faster. But customer names go overseas, and one login is shared.",
    result: "send-back",
  });
  await store.sendBack(ORG, refused, {
    reasons: "Keep customer names in the home region, then send it again.",
    byId: ALEX,
  });
  const again = await store.resubmit(ORG, search.id, await submission(second.text, TOM));
  const agreed = await draft(again, {
    findings: second.findings,
    fixed,
    summary:
      "Names no longer leave the home region. The supplier's admin page still has one shared login.",
    result: "approve",
    tradeOffs: [
      {
        option: "A model in the home region",
        chosen: true,
        why: "It's a little slower, and names never leave.",
      },
      { option: "The first model, hosted overseas", chosen: false, why: "It breaks a must." },
    ],
  });
  await store.acceptFinding(ORG, agreed, "F-02", {
    reason: "The supplier adds single sign-on soon. Until then, only four people have the login.",
    endsOn: inDays(12),
    byId: ALEX,
  });
  await store.sign(ORG, agreed, {
    result: "approve",
    conditions: [],
    reasons: "Names stay home now, and the shared login has an end date.",
    byId: ALEX,
    byName: name(ALEX),
  });

  // Missing a diagram.
  await store.submit(
    ORG,
    { name: made.WEBSITE_MOVE.name, teamId: TEAM, aiSystem: made.WEBSITE_MOVE.aiSystem },
    await submission(made.WEBSITE_MOVE.text, TOM),
  );

  // Sent back.
  const quotes = await store.submit(
    ORG,
    { name: made.LOAN_CHECKS.name, teamId: TEAM, aiSystem: made.LOAN_CHECKS.aiSystem },
    await submission(made.LOAN_CHECKS.text, TOM),
  );
  const quotesDraft = await draft(quotes, {
    findings: made.LOAN_CHECKS.findings,
    summary: "The questions are clear. But the tool turns people down with nobody checking.",
    result: "send-back",
  });
  await store.sendBack(ORG, quotesDraft, { reasons: made.LOAN_CHECKS.sentBack, byId: PRIYA });

  // Another team's, which the demo's project team can't see.
  const { id: otherTeam } = await people(tx).addTeam(ORG, "Branches", JORDAN);
  const { person: nina } = await people(tx).add(
    ORG,
    {
      name: "Nina Patel",
      email: "nina@financialgroup.example",
      roles: ["project_team"],
      teams: [otherTeam],
    },
    JORDAN,
  );
  const roster = await store.submit(
    ORG,
    { name: made.ROSTER.name, teamId: otherTeam, aiSystem: made.ROSTER.aiSystem },
    await submission(made.ROSTER.text, nina.id),
  );
  const rosterDraft = await draft(roster, {
    findings: made.ROSTER.findings,
    summary: "A simple change that does its job. Payroll could hear about changes sooner.",
    result: "approve",
  });
  await store.acceptFinding(ORG, rosterDraft, "F-01", {
    reason: "Payroll joins the shared queue next month. Hourly is often enough until then.",
    endsOn: inDays(27),
    byId: PRIYA,
  });
  const { days: due, ...condition } = made.ROSTER.condition;
  await store.sign(ORG, rosterDraft, {
    result: "approve-with-conditions",
    conditions: [{ ...condition, dueOn: inDays(due) }],
    reasons: "It's safer than the spreadsheet, and the one gap has an end date.",
    byId: PRIYA,
    byName: name(PRIYA),
  });

  const notes = await store.submit(
    ORG,
    { name: made.VISIT_NOTES.name, teamId: otherTeam, aiSystem: made.VISIT_NOTES.aiSystem },
    await submission(made.VISIT_NOTES.text, nina.id),
  );
  const stopped = await start(notes);
  const now = new Date().toISOString();
  const others = ARCHITECTS.filter((each) => each !== "solution-architect");
  await store.progress(stopped.id, {
    status: "stopped",
    gaps: [made.VISIT_NOTES.gap],
    briefs: briefs(notes, inUse.rules),
    answers: others.map((each) => handed(each, now, [])),
    tasks: ["plan", ...ARCHITECTS, "join"].map((step) => {
      if (step === "join") return waiting(step);
      return step === "solution-architect"
        ? {
            ...done(step, now),
            status: "failed",
            attempts: 2,
            problem: "It gave no answer in time.",
          }
        : done(step, now);
    }),
  });

  await loadAml(tx, files, inUse);
}

/** The lead example: sent back once, then finished, and waiting for a reviewer to sign. */
async function loadAml(tx: Db, files: FileStore, inUse: InUse): Promise<void> {
  const { store, submission, draft } = demoDesigns(tx, files, inUse);
  const { first: sent } = made.AML_AGENTS;
  const { id: amlId } = await store.submit(
    ORG,
    { name: made.AML_AGENTS.name, teamId: TEAM, aiSystem: made.AML_AGENTS.aiSystem },
    await submission(sent.text, TOM),
  );
  const amlRefused = await draft(
    { id: amlId, version: 1 },
    { findings: sent.findings, summary: sent.summary, result: "send-back" },
  );
  await store.sendBack(ORG, amlRefused, { reasons: sent.sentBack, byId: ALEX });
  const aml = await store.resubmit(ORG, amlId, await submission(made.AML_AGENTS.text, TOM));
  const { findings, summary, conditions, tradeOffs, messages } = made.AML_AGENTS;
  const waits = await draft(aml, {
    ...{ findings, summary, tradeOffs, result: "approve-with-conditions" },
    fixed: made.AML_AGENTS.fixed,
    conditions: conditions.map(({ days, ...each }) => ({ ...each, dueOn: inDays(days) })),
  });
  // The reviewer has asked about one finding, and the team has answered.
  const { rows } = await tx.query<{ review_id: string }>(
    "SELECT review_id FROM decision_records WHERE id = $1",
    [waits],
  );
  const about = { review: rows[0]?.review_id ?? "", finding: messages.finding };
  const say = (id: string, teams: string[], words: string) =>
    conversation(tx).write(
      { orgId: ORG, id, teams: teams.map((team) => ({ id: team, name: team })) },
      aml.id,
      { words, about },
    );
  await say(ALEX, [], messages.asks);
  await say(TOM, [TEAM], messages.answers);
}

export interface InUse {
  version: RulesVersion;
  rules: Rule[];
}

/** The version people connected and published, or the made-up one when no repo is connected. */
export async function rulesInUse(tx: Db): Promise<InUse | null> {
  const store = rules(tx);
  const now = await store.inUse(ORG);
  if (now?.rules.length) return now;
  if (await store.source(ORG)) return null;
  const commit = sha256(JSON.stringify(made.DEMO_RULES)).slice(0, 40);
  const source = { ...made.DEMO_RULES_SOURCE, installationId: null };
  await store.connect(ORG, source, commit, JORDAN);
  const after = (await store.latest(ORG))?.number ?? 0;
  const loaded = { rules: made.DEMO_RULES, problems: [] };
  await store.publish(ORG, await store.save(ORG, source, commit, after, loaded, MEI), MEI);
  return store.inUse(ORG);
}

/** The finding as a reviewer hands it over, against the rule in use that's about the same thing. */
function asNew(from: made.DemoFinding, { rules: all }: InUse): NewFinding {
  const { rule, quote, title, where, level, why, fix } = from;
  const own = made.DEMO_RULES.find((each) => each.id === rule.id);
  const broken =
    all.find((each) => each.id === rule.id && each.name === own?.name) ??
    all.find((each) => rule.words.test(each.name)) ??
    all.find((each) => rule.words.test(each.text)) ??
    all[0];
  if (!broken) throw new Error("There are no rules to review against");
  return {
    ...{ title, where, level, why, fix },
    rule: broken.id,
    evidence: { kind: "quoted", quote },
  };
}

const waiting = (step: string): Task => ({
  step,
  agent: architect(step === "plan" || step === "join" ? CHIEF : (step as Architect)).ref,
  model: NO_MODEL,
  status: "waiting",
  attempts: 0,
  startedAt: null,
  finishedAt: null,
  tokens: 0,
  problem: null,
});
const done = (step: string, at: string): Task => ({
  ...waiting(step),
  status: "done",
  attempts: 1,
  startedAt: at,
  finishedAt: at,
});

const handed = (name: Architect, at: string, findings: NewFinding[]): HandedOver => ({
  architect: name,
  agent: architect(name).ref,
  at,
  checked: "Every rule it was given, against the parts of the design it reads.",
  findings,
});

const briefs = (at: { id: string; version: number }, all: Rule[]): Brief[] =>
  ARCHITECTS.map((name) => ({
    agent: architect(name).ref,
    design: { id: at.id, version: at.version },
    parts: partNames(name),
    rules: all.map((each) => each.id),
    focus: "Where the data goes, who can reach it, and who decides.",
  }));
