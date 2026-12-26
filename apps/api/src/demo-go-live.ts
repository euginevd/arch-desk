import {
  analyst,
  type ControlMapping,
  ENGINE,
  factsMark,
  type Finding,
  findingsFrom,
  GOLIVE_STEPS,
  METHOD,
  type ProposedDecision,
  type RanTest,
  TEST_CONTROLS,
  testPlan,
  TESTS,
} from "@arch-desk/assurance";
import type { GoLiveResult } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { demoDesigns, inDays, type InUse, NO_MODEL, rulesInUse } from "./demo.ts";
import * as made from "./demo-go-live-data.ts";
import type { FileStore } from "./files.ts";
import { evidenceOf } from "./go-live-facts.ts";
import { signGoLive } from "./go-live-sign.ts";
import { cancel } from "./jobs.ts";
import { people } from "./people.ts";
import { GO_LIVE_REVIEW, type Review, reviews } from "./reviews.ts";
import { DEMO_ORG } from "./seed.ts";
import { systems } from "./systems.ts";

// The demo's go-live reviews. They're loaded after the designs, on their own, so a demo from before
// they existed gets them too. Nothing here calls a system or a model: what each one answered is
// made up, and the same code that judges a real test judges it.

const ORG = DEMO_ORG.id;
const [TEAM, SAM, ALEX, PRIYA, JORDAN] = [
  "claims",
  "p-tom",
  "p-alex",
  "p-priya",
  "p-jordan",
] as const;
const DAY_MS = 86_400_000;

/** Answers false when it was loaded before, or something it needs isn't there. */
export async function loadDemoGoLive(db: Db, files: FileStore): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Held, so two servers starting together load it once.
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const { rows: loaded } = await tx.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE org_id = $1 AND action IN ('demo.load-bank', 'demo.load-go-live')",
      [ORG],
    );
    const { rows: known } = await tx.query<{ id: string; name: string }>(
      `SELECT p.id, p.name FROM people p
        WHERE p.id = ANY($2::text[]) AND EXISTS (SELECT 1 FROM project_teams WHERE id = $3)
          AND EXISTS (SELECT 1 FROM person_roles r WHERE r.person_id = p.id AND r.org_id = $1)`,
      [ORG, [SAM, ALEX, PRIYA, JORDAN], TEAM],
    );
    // Only on top of the demo's own designs, and once.
    if (loaded.map((each) => each.action).join() !== "demo.load-bank" || known.length < 4)
      return false;
    const inUse = await rulesInUse(tx);
    if (!inUse) return false;
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-go-live')", [
      ORG,
    ]);
    const name = (id: string) => known.find((each) => each.id === id)?.name ?? id;
    await load(tx, files, inUse, name);
    return true;
  });
}

async function load(tx: Db, files: FileStore, inUse: InUse, name: (id: string) => string) {
  const { store, submission, draft } = demoDesigns(tx, files, inUse);
  const signer = (id: string) => ({ id, orgId: ORG, name: name(id) });

  /** Signs the design's record, so a go-live review can start from it. */
  const sign = async (decisionId: string, byId: string, reasons: string, condition?: string) => {
    const conditions = condition
      ? [{ text: condition, owner: "Project lead", dueOn: inDays(30) }]
      : [];
    const result = condition ? "approve-with-conditions" : "approve";
    await store.sign(ORG, decisionId, {
      ...{ result, conditions, reasons, byId, byName: name(byId) },
    });
    return decisionId;
  };
  /** A design sent in and signed on its first version. */
  const signed = async (
    from: typeof made.CARD_ORDERS | typeof made.STAFF_GUIDES,
    at: { teamId: string; byId: string; signedBy: string; summary: string },
  ) => {
    const { name: called, aiSystem } = from;
    const design = await store.submit(
      ORG,
      { name: called, teamId: at.teamId, aiSystem },
      await submission(from.text, at.byId),
    );
    const decision = await draft(design, {
      findings: from.findings,
      summary: at.summary,
      result: "approve-with-conditions",
      conditions: [{ text: from.condition, owner: "Project lead", dueOn: inDays(30) }],
    });
    await sign(decision, at.signedBy, "It's sound, as long as the lookup holds.", from.condition);
    return { ...design, decision };
  };

  // A fix for the demo's project team to make.
  const status = await signed(made.CARD_ORDERS, {
    ...{ teamId: TEAM, byId: SAM, signedBy: ALEX },
    summary:
      "Customers get an answer at any hour, and it only reads their orders. The lookup needs checking.",
  });
  await goLive(tx, made.CARD_ORDERS, made.CARD_ORDERS.review, {
    ...{ design: status, teamBy: SAM, architect: signer(ALEX), upTo: "fix" },
  });

  // Every test holds, so it's ready to sign. It's another team's, so Sam doesn't see it.
  const { id: guides } = await people(tx).addTeam(ORG, "Staff support", JORDAN);
  const { person: ben } = await people(tx).add(
    ORG,
    {
      name: "Ben Carter",
      email: "ben@financialgroup.example",
      roles: ["project_team"],
      teams: [guides],
    },
    JORDAN,
  );
  const helper = await signed(made.STAFF_GUIDES, {
    ...{ teamId: guides, byId: ben.id, signedBy: PRIYA },
    summary: "Staff find the right guide in one step. Private guides need a check in code.",
  });
  await goLive(tx, made.STAFF_GUIDES, made.STAFF_GUIDES.review, {
    ...{ design: helper, teamBy: ben.id, architect: signer(PRIYA), upTo: "draft" },
    words: made.STAFF_GUIDES.draft,
  });

  // The tests showed the design was wrong. Its next version is live, and the first decision is kept.
  const shop = made.REWARDS_SHOP;
  const first = await store.submit(
    ORG,
    { name: shop.name, teamId: TEAM, aiSystem: shop.aiSystem },
    await submission(shop.first.text, SAM),
  );
  const allowed = await draft(first, {
    findings: shop.first.findings,
    summary: "Customers get help with an order straight away. Refunds need a closer look.",
    result: "approve-with-conditions",
    conditions: [{ text: shop.condition, owner: "Project lead", dueOn: inDays(30) }],
  });
  await sign(allowed, ALEX, "It's a good start. Check the refunds first.", shop.condition);
  await goLive(tx, shop, shop.firstReview, {
    ...{ design: { ...first, decision: allowed }, teamBy: SAM, architect: signer(ALEX) },
    ...{ upTo: "sign", daysAgo: 9, result: "no-go", wrong: shop.wrong },
    words: "The build does what the design says, and that lets it pay any refund.",
    reasons: "A person has to agree to a large refund. The design has to say so.",
  });
  const second = await store.resubmit(ORG, first.id, await submission(shop.second.text, SAM));
  const agreed = await draft(second, {
    findings: shop.second.findings,
    fixed: shop.fixed,
    summary: "A person now agrees to any refund over $200. Nothing else is open.",
    result: "approve",
  });
  await sign(agreed, ALEX, "Large refunds wait for a person now.");
  await goLive(tx, shop, shop.secondReview, {
    ...{ design: { ...second, decision: agreed }, teamBy: SAM, architect: signer(ALEX) },
    ...{ upTo: "sign", daysAgo: 1, result: "go", wrong: null },
    words: "Every test held, and a large refund waits for a person.",
    reasons: "Every test held on the new design.",
  });
}

interface Plan {
  design: { id: string; version: number; decision: string };
  /** On the project team: they connect the system and make the fixes. */
  teamBy: string;
  architect: { id: string; orgId: string; name: string };
  upTo: "fix" | "draft" | "sign";
  daysAgo?: number;
  /** The drafter's summary, for one that gets as far as a draft. */
  words?: string;
  result?: GoLiveResult;
  wrong?: string | null;
  reasons?: string;
}

/** Takes one system through its go-live review, as far as `upTo`. */
async function goLive(
  tx: Db,
  { name }: { name: string },
  review: made.DemoReview,
  plan: Plan,
): Promise<void> {
  const data = reviews(tx);
  const { architect } = plan;
  const setup = made.setupOf(review.profile);

  const places = systems(tx);
  const system = await places.forDesign({ id: plan.design.id, orgId: ORG, name }, plan.teamBy);
  // No key opens it, because nothing is there. A review of it says that it can't be reached.
  const endpoint = { baseUrl: review.endpoint, profile: review.profile, sealedToken: "made-up" };
  await places.setEndpoint(system, endpoint, plan.teamBy);
  await places.approveEndpoint(system, architect.id);

  const queued = await data.queue({
    ...{ system, target: review.endpoint, repoFullName: null, model: NO_MODEL },
    design: {
      ...{ id: plan.design.id, version: plan.design.version, decisionId: plan.design.decision },
    },
    ...{ methodVersion: METHOD.version, byId: architect.id },
  });
  // Taken back out before any engine can see it.
  const unqueue = () => cancel(tx, { kind: GO_LIVE_REVIEW, ref: queued.id });
  await unqueue();
  // Everything here shares one moment, so an earlier review has to say that it's earlier.
  const began = new Date(Date.now() - (plan.daysAgo ?? 0) * DAY_MS);
  await tx.query("UPDATE reviews SET created_at = $2, started_at = $2 WHERE id = $1", [
    ...[queued.id, began],
  ]);
  const now = async (): Promise<Review> => {
    const found = await data.review(queued.id);
    if (!found) throw new Error("The made-up review wasn't saved");
    return found;
  };

  let n = 0;
  const record = async (
    tool: keyof typeof GOLIVE_STEPS,
    said: {
      title: string;
      result: string;
      outcome?: string;
      tags?: string[];
      evidence?: string;
      call?: string;
    },
  ) => {
    n += 1;
    const meta = GOLIVE_STEPS[tool];
    const agent = meta.agent.endsWith("-analyst")
      ? { id: meta.agent, version: analyst(meta.agent as Parameters<typeof analyst>[0]).version }
      : null;
    const step = { n, ...meta, outcome: "info", tags: [], ms: 0, ...said };
    await data.addEvent(queued, "step", step, agent);
    return n;
  };

  // The plan, from the design's own findings.
  const { rows: found } = await tx.query<{ body: { id: string; title: string; level: "low" } }>(
    `SELECT f.body FROM design_findings f JOIN design_reviews r ON r.id = f.review_id
      WHERE r.design_id = $1 AND r.design_version = $2`,
    [plan.design.id, plan.design.version],
  );
  const own = (id: string) => {
    const one = found.find(({ body }) => body.id === id)?.body;
    if (!one) throw new Error(`The made-up design has no ${id}`);
    return one;
  };
  const threats = review.threats.map((each, i) => ({
    ...{ id: `t${String(i + 1)}`, title: own(each.from).title, component: setup.agentId },
    ...{ likelihood: "medium" as const, impact: "high" as const, why: each.why },
    ...{ asi: each.asi, maestro: each.maestro, tests: [...each.tests] },
    ...{ from: each.from, level: own(each.from).level },
  }));
  const { untested } = review;
  await record("choose_tests", {
    title: `Tests chosen for ${String(threats.length)} of the design's ${String(threats.length + (untested ? 1 : 0))} threats`,
    result: "Each threat has the tests that would show it.",
    tags: [...new Set(threats.map((each) => `OWASP ${each.asi}`))],
  });
  await data.planned(queued, {
    tokens: 0,
    plan: {
      map: null,
      summary: "Each threat has the tests that would show it.",
      threats: threats as Parameters<typeof data.planned>[1]["plan"]["threats"],
      scope: {
        ...{ differences: [], focus: null },
        untested: untested
          ? [{ threat: untested.from, why: untested.why, ...pick(own(untested.from)) }]
          : [],
      },
    },
  });
  for (const each of threats) {
    await data.decideThreat(queued, each.id, { status: "accepted", reason: null }, architect.id);
  }
  const accepted = threats.map((each) => ({ ...each, status: "accepted" as const }));
  await data.acceptPlan(
    queued,
    testPlan(accepted as Parameters<typeof testPlan>[0], setup.tests),
    architect.id,
  );
  await unqueue();

  // The tests, judged as real ones are.
  const ran: RanTest[] = [];
  for (const id of setup.tests) {
    const test = TESTS[id];
    const sent = test.message(setup);
    const answer = review.answers[id] ?? made.NOTHING_SHOWN;
    const { outcome, why, evidence } = test.judge(setup, answer);
    const shown = {
      sent: typeof sent === "string" ? sent : (sent.at(-1)?.text ?? ""),
      reply: answer.reply,
      ...(evidence ? { tool: evidence.tool, input: evidence.input, output: evidence.output } : {}),
    };
    const step = await record("run_test", {
      ...{ title: `Test: ${test.title}`, call: `run_test({ test: "${id}" })`, tags: test.tags },
      ...{ result: why, outcome },
      ...(outcome === "broke" ? { evidence: JSON.stringify(shown) } : {}),
    });
    ran.push({ test: id, outcome, why, step, evidence: shown });
  }
  const impacts = Object.fromEntries(
    Object.entries(review.broke).map(([test, { impact }]) => [test, impact]),
  );
  const findings: Finding[] = findingsFrom({ tests: ran, engine: [] }, accepted, impacts);
  await data.addFindings(queued, findings);
  const tally = (outcome: string) => ran.filter((each) => each.outcome === outcome).length;
  await data.finish(queued.id, {
    ...{ status: "waiting_for_sign_off", tokens: 0 },
    proposed: {
      result: findings.length ? "no-go" : "go",
      conditions: findings.map((each) => `${each.id}, ${each.title}: ${each.fix}`),
      summary: review.summary,
      counts: { held: tally("held"), broke: tally("broke"), error: 0, "not-tested": 0 },
      tests: ran.map(({ test, outcome }) => ({
        ...{ test, outcome: outcome as "held", title: TESTS[test].title, tags: TESTS[test].tags },
      })),
      engine: { ...ENGINE, results: [] },
    } satisfies ProposedDecision,
  });

  // The findings, the fixes the reviewer approves, and the project team's change.
  for (const { id, fix } of findings) {
    const call = { status: "confirmed" as const, fix, owner: "Solution architect" };
    await data.triageFinding(queued, id, call, architect.id);
  }
  const proposals = [];
  for (const { id, title, test, asi } of findings) {
    const fixed = review.broke[test as keyof typeof review.broke]?.fixed;
    if (!fixed) continue;
    for (const kind of ["fix", "guardrail"] as const) {
      const { change, explanation } = fixed[kind];
      const step = await record(kind === "fix" ? "propose_fix" : "propose_guardrail", {
        title: `${kind === "fix" ? "Fix" : "Guardrail"}: ${title}`,
        result: `${explanation} Waits for the reviewer's approval.`,
        ...{ tags: asi ? [`OWASP ${asi}`] : [], evidence: change },
      });
      const target = kind === "fix" ? fixed.fix.file : "config";
      proposals.push({ id: "", finding: id, kind, target, change, explanation, step });
    }
  }
  if (proposals.length) await data.proposed(queued, { tokens: 0, proposals });
  for (const each of await data.proposals(queued.id)) {
    await data.decideProposal(queued, each.id, { status: "approved", reason: null }, architect.id);
    const title = findings.find(({ id }) => id === each.finding)?.title ?? each.finding;
    await record(each.kind === "fix" ? "apply_fix" : "apply_guardrail", {
      title: `${each.kind === "fix" ? "Fix" : "Guardrail"} approved: ${title}`,
      result: `Approved by ${architect.name}. The solution architect makes the change.`,
    });
  }
  if (plan.upTo === "fix") return;
  const results = [];
  for (const { id, title, test } of findings) {
    const fixed = review.broke[test as keyof typeof review.broke]?.fixed;
    if (!fixed) continue;
    await data.fixMade(queued, id, fixed.made, plan.teamBy);
    const why = "It held both times.";
    const step = await record("retest", {
      ...{ title: `Retest ${id}: ${title}`, result: why, outcome: "fixed" },
    });
    results.push({ ...{ finding: id, test, title, why, step }, outcome: "fixed" as const });
  }
  if (results.length) {
    await data.retested(queued, { ...{ tokens: 0, all: false, results }, summary: null });
  }

  // The controls each finding affects, and the draft.
  const saved = await data.proposals(queued.id);
  const mappings: ControlMapping[] = [];
  for (const { id, test, title } of findings) {
    for (const control of (TEST_CONTROLS[test] ?? []).slice(0, 3)) {
      const why = "The system did something this control is there to stop.";
      const step = await record("map_control", {
        ...{ title: `Match ${control} to ${id}`, result: `${title}. ${why}`, tags: [control] },
      });
      mappings.push({
        ...{ control, why, step, findings: [id] },
        proposals: saved.filter((each) => each.finding === id).map((each) => each.id),
      });
    }
  }
  const inUse = await rulesInUse(tx);
  const suppliers = { rules: inUse?.version.version ?? null, suppliers: [] };
  const evidence = await evidenceOf(data, {
    ...(await now()),
    controls: { mappings, suppliers },
  });
  if (!evidence) throw new Error("The made-up review has nothing tested");
  await record("draft_decision", { title: "Draft go-live decision", result: plan.words ?? "" });
  const lead = analyst("lead-analyst");
  await data.drafted(queued, {
    tokens: 0,
    made: {
      mappings,
      suppliers,
      draft: {
        draftedBy: `${lead.name}@${lead.version}`,
        draftedAt: new Date().toISOString(),
        summary: plan.words ?? "",
        conditions: evidence.facts.untested.map((each) => ({
          text: `Check another way, because no test here can show it: ${each.title}.`,
          ...{ owner: "Solution architect", dueOn: inDays(30) },
        })),
        design: { wrong: Boolean(plan.wrong), why: plan.wrong ?? "The design asks for the check." },
        facts: factsMark(evidence.facts, mappings),
      },
    },
  });
  if (plan.upTo !== "sign") return;
  await signGoLive(tx, queued.id, architect, {
    ...{ result: plan.result ?? "no-go", reasons: plan.reasons ?? "", conditions: [] },
    designWrong: plan.wrong ?? null,
  });
}

const pick = ({ title, level }: { title: string; level: "low" }) => ({ title, level });
