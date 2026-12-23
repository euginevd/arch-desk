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
import type { Config } from "./config.ts";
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
import { DEMO_ORG, OLD_DEMO_ORG, seedDemo } from "./seed.ts";
import { keepThreatModel } from "./threat-model-jobs.ts";

// The demo (docs/experience.md 1): anyone can sign in as a role, and everything in it is made up.
// It never shares a database with a real organisation.

/** Named on every made-up review, where a real one names the model it ran on. */
export const NO_MODEL = "Made up for the demo";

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
 * loads the made-up data where that's asked for. It's safe to run on every start.
 */
export async function startDemo(
  config: Pick<Config, "LOCAL_SIGN_IN" | "SEED_DEMO"> & Partial<Pick<Config, "DEMO_COMPANY">>,
  db: Db,
  files: FileStore,
): Promise<void> {
  if (!config.LOCAL_SIGN_IN && !config.SEED_DEMO) return;
  const { rows } = await db.query(
    "SELECT 1 FROM organisations WHERE id <> $1 AND NOT (id = $2 AND name = $3) LIMIT 1",
    [ORG, OLD_DEMO_ORG.id, OLD_DEMO_ORG.name],
  );
  if (rows.length) {
    throw new Error(
      "This database has a real organisation in it, so the server won't start with the demo on. " +
        "Turn off DEMO, LOCAL_SIGN_IN and SEED_DEMO, or give the demo a database of its own.",
    );
  }
  if (!config.SEED_DEMO) return;
  await seedDemo(db, config.DEMO_COMPANY);
  if (await loadDemoWork(db, files)) log("demo-loaded");
  // By itself, so a demo that was loaded before there were threat models gets it too.
  if (await loadDemoThreats(db)) log("demo-threats-loaded");
  if (await loadDemoGoLive(db, files)) log("demo-go-live-loaded");
  if (await loadDemoPortfolio(db)) log("demo-portfolio-loaded");
}

/**
 * Puts a finished threat model on the demo's claim photo reader, once. The design has to be the
 * demo's own, word for word, with the review made up here. One a person sent in is never touched,
 * and neither is one that already has a threat model. Answers whether it was added.
 */
export async function loadDemoThreats(db: Db): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const before = await tx.query(
      "SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.load-threats'",
      [ORG],
    );
    if (before.rows.length) return false;
    const { name, text, threats } = made.CLAIM_PHOTOS;
    const { text: words } = intake([readDesignFile("Design.md", new TextEncoder().encode(text))]);
    const { rows } = await tx.query<{ design: string; review: string; sha256: string; by: string }>(
      `SELECT d.id AS design, r.id AS review, v.sha256, p.name AS by
         FROM designs d
         JOIN design_versions v ON v.design_id = d.id AND v.version = 1
         JOIN design_reviews r ON r.design_id = d.id AND r.design_version = 1
         JOIN people p ON p.id = $3
         JOIN person_roles o ON o.person_id = p.id AND o.org_id = $1 AND o.role = 'named_architect'
        WHERE d.org_id = $1 AND d.name = $2 AND v.sha256 = $4 AND v.text_deleted_at IS NULL
          AND r.status IN ('drafted', 'sent-back', 'signed')
          AND NOT EXISTS (SELECT 1 FROM threat_models t WHERE t.design_id = d.id)
        ORDER BY d.id`,
      [ORG, name, ALEX, sha256(words)],
    );
    for (const { design, review, sha256: fingerprint, by } of rows) {
      const tasks = (await designs(tx).review(ORG, review))?.tasks ?? [];
      if (!tasks.length || tasks.some((task) => task.model !== NO_MODEL)) continue;
      await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-threats')", [
        ORG,
      ]);
      const asked = await tx.query<{ id: string }>(
        `INSERT INTO threat_models (org_id, review_id, design_id, design_version, asked_by)
         VALUES ($1, $2, $3, 1, $4) RETURNING id`,
        [ORG, review, design, ALEX],
      );
      await keepThreatModel(tx, {
        ...{ id: asked.rows[0]?.id ?? "", orgId: ORG, reviewId: review, askedBy: by },
        design: { id: design, name, version: 1, sha256: fingerprint },
        model: toThreatModel(threats),
        ...{ writtenBy: architect(MODELLER).ref, ranOn: NO_MODEL },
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
      "SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.load'",
      [ORG],
    );
    const { rows: known } = await tx.query<{ id: string; name: string }>(
      `SELECT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id AND r.org_id = $1
        WHERE p.id = ANY($2::text[]) AND EXISTS (SELECT 1 FROM project_teams WHERE id = $3)
        GROUP BY p.id`,
      [ORG, [TOM, ALEX, PRIYA, MEI, JORDAN], TEAM],
    );
    if (before.rows.length) await addMessages(tx);
    if (before.rows.length || known.length < 5) return false;
    const inUse = await rulesInUse(tx);
    if (!inUse) return false;
    // The log is only ever added to, so this is how a later start knows.
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load')", [ORG]);
    const name = (id: string) => known.find((each) => each.id === id)?.name ?? id;
    await load(tx, files, inUse, name);
    await addMessages(tx);
    return true;
  });
}

/**
 * A few words between the architect and the team on the design that waits for a signature. A demo
 * from before there were messages gets them too. It only touches the demo's own design, as the demo
 * wrote it: still a draft, and with nobody's messages on it.
 */
async function addMessages(tx: Db): Promise<void> {
  const { name, text, messages } = made.CLAIM_PHOTOS;
  const written = intake([readDesignFile("Design.md", new TextEncoder().encode(text))]).text;
  const { rows } = await tx.query<{ id: string; review: string }>(
    `SELECT d.id, r.id AS review FROM designs d
       JOIN design_versions v ON v.design_id = d.id
       JOIN design_reviews r ON r.design_id = d.id AND r.status = 'drafted'
       JOIN design_findings f ON f.review_id = r.id AND f.id = $6
      WHERE d.org_id = $1 AND d.team_id = $2 AND d.name = $3 AND v.sha256 = $4
        AND v.submitted_by = $5
        AND NOT EXISTS (SELECT 1 FROM design_versions w WHERE w.design_id = d.id AND w.version > 1)
        AND NOT EXISTS (SELECT 1 FROM design_messages m WHERE m.design_id = d.id)
        -- Both still have the roles they write in.
        AND EXISTS (SELECT 1 FROM project_team_members WHERE team_id = $2 AND person_id = $5)
        AND EXISTS (SELECT 1 FROM person_roles WHERE person_id = $7 AND role = 'named_architect')
      ORDER BY d.id LIMIT 1`,
    [ORG, TEAM, name, sha256(written), TOM, messages.finding, ALEX],
  );
  const at = rows[0];
  if (!at) return;
  const about = { review: at.review, finding: messages.finding };
  const say = (id: string, teams: string[], words: string) =>
    conversation(tx).write(
      { orgId: ORG, id, teams: teams.map((team) => ({ id: team, name: team })) },
      at.id,
      { words, about },
    );
  await say(ALEX, [], messages.asks);
  await say(TOM, [TEAM], messages.answers);
}

export const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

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
    const raised = written.findings.map((each) => ({ by: each.by, finding: asNew(each, inUse) }));
    const findings = [
      // A fixed one keeps the number it had, so it comes first.
      ...(written.fixed ? [{ by: written.fixed.by, finding: asNew(written.fixed, inUse) }] : []),
      ...raised,
    ].map(({ by, finding }, i): Finding => {
      const { level, why, evidence } = finding;
      const fixed = written.fixed !== undefined && i === 0;
      return {
        ...finding,
        id: `F-${String(i + 1).padStart(2, "0")}`,
        raisedBy: by.map((each) => architect(each).ref),
        reasons: by.map((each) => ({ agent: architect(each).ref, level, why, evidence })),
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
      "Staff would find policy wording faster. But member names go overseas, and one login is shared.",
    result: "send-back",
  });
  await store.sendBack(ORG, refused, {
    reasons: "Keep member names in the home region, then send it again.",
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
    { name: made.COVER_QUOTES.name, teamId: TEAM, aiSystem: made.COVER_QUOTES.aiSystem },
    await submission(made.COVER_QUOTES.text, TOM),
  );
  const quotesDraft = await draft(quotes, {
    findings: made.COVER_QUOTES.findings,
    summary: "The questions are clear. But the tool turns people down with nobody checking.",
    result: "send-back",
  });
  await store.sendBack(ORG, quotesDraft, { reasons: made.COVER_QUOTES.sentBack, byId: PRIYA });

  // Another team's, which the demo's project team can't see.
  const { id: otherTeam } = await people(tx).addTeam(ORG, "Member services", JORDAN);
  const { person: rosa } = await people(tx).add(
    ORG,
    {
      name: "Rosa Lim",
      email: "rosa@demo.example",
      roles: ["project_team"],
      teams: [otherTeam],
    },
    JORDAN,
  );
  const roster = await store.submit(
    ORG,
    { name: made.ROSTER.name, teamId: otherTeam, aiSystem: made.ROSTER.aiSystem },
    await submission(made.ROSTER.text, rosa.id),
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
  await store.sign(ORG, rosterDraft, {
    result: "approve",
    conditions: [],
    reasons: "It's safer than the spreadsheet, and the one gap has an end date.",
    byId: PRIYA,
    byName: name(PRIYA),
  });

  const notes = await store.submit(
    ORG,
    { name: made.VISIT_NOTES.name, teamId: otherTeam, aiSystem: made.VISIT_NOTES.aiSystem },
    await submission(made.VISIT_NOTES.text, rosa.id),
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

  // Finished, and waiting for a named architect to sign.
  const photos = await store.submit(
    ORG,
    { name: made.CLAIM_PHOTOS.name, teamId: TEAM, aiSystem: made.CLAIM_PHOTOS.aiSystem },
    await submission(made.CLAIM_PHOTOS.text, TOM),
  );
  await draft(photos, {
    findings: made.CLAIM_PHOTOS.findings,
    summary:
      "The design does its job, and the member checks every field. The photo store needs an owner.",
    result: "approve-with-conditions",
    conditions: [
      {
        text: "Name an owner for the photo store, and say when photos are deleted.",
        owner: "Head of data",
        dueOn: inDays(30),
      },
    ],
    tradeOffs: [
      {
        option: "The member checks what was read",
        chosen: true,
        why: "One more step, and a wrong amount is caught before it's sent.",
      },
      {
        option: "Send the claim straight away",
        chosen: false,
        why: "A misread receipt gets paid.",
      },
    ],
  });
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

/** The finding as an architect hands it over, against the rule in use that's about the same thing. */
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
