// The portfolio plan through the API as the web app uses it, with stand-ins for the planners' models
// (ARC-49 and ARC-50). Every system, person and figure is made up.
import {
  costsSchema,
  findingsFrom,
  findingsSchema,
  foundText,
  joinSchema,
  planner,
  roadmapSchema,
  totalsText,
} from "@arch-desk/portfolio";
import { type Answers, standInPlanners } from "@arch-desk/portfolio/testing";
import type { System } from "@arch-desk/schemas";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordsBy } from "./agent-records.ts";
import { setFeature } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { DEMO_RULES } from "./demo-data.ts";
import { loadDemoWork } from "./demo.ts";
import { loadDemoPortfolio } from "./demo-portfolio.ts";
import { demoSystems, theLastPlan, thePlan } from "./demo-portfolio-data.ts";
import { memoryStore } from "./files.ts";
import { checkIn, latest } from "./jobs.ts";
import { createLoop } from "./loop.ts";
import { PORTFOLIO_PLAN } from "./portfolio.ts";
import { portfolioPlan } from "./portfolio-runner.ts";
import { rules } from "./rules.ts";
import { testDb } from "./testing.ts";
import { workCaller } from "./testing-work.ts";

const ORG = "health-assist";
const ALEX = "p-alex";
const SOURCE = { repo: "demo/rules", branch: "main", installationId: null };

const system = (code: string, over: Partial<System> = {}): System => ({
  ...{ code, name: `The ${code} system`, company: null, owner: "Head of moorings" },
  ...{ lifecycle: "in use", runsOn: "Own servers", dataClass: null, recoveryTier: null },
  ...{ yearlyCost: 50_000, endOfLife: "2039-06-30", about: `Does the ${code} work.` },
  ...{ design: null, path: `systems/${code.toLowerCase()}.md` },
  ...over,
});
const SYSTEMS = [
  system("DOC", { about: "Keeps documents. Every team uses it.", yearlyCost: 80_000 }),
  system("PAP", { about: "Keeps documents. One team uses it.", yearlyCost: 30_000 }),
  system("TID", { owner: null, yearlyCost: null }),
];

interface PlanBody {
  id: string;
  status: string;
  draft: { openPoints: { kind: string; text: string }[]; roadmap: { id: string }[] } | null;
  gaps: string[];
  decided: { by: string } | null;
  replaces: string | null;
  replacedBy: string | null;
}

let db: Db;
let call: ReturnType<typeof workCaller>;
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db);
  await setFeature(db, { orgId: ORG, feature: "portfolio-team", on: true, byId: "p-jordan" });
});
afterEach(() => db.close());

/** Publishes the rules with this list, as a sync from Git does. */
async function publish(systems = SYSTEMS, problems: string[] = []) {
  const store = rules(db);
  const after = (await store.latest(ORG))?.number ?? 0;
  if (!after) await store.connect(ORG, SOURCE, "a".repeat(40), "p-jordan");
  const loaded = { rules: DEMO_RULES, problems: [], list: { systems, problems } };
  const commit = String(after + 1).padStart(40, "0");
  await store.publish(ORG, await store.save(ORG, SOURCE, commit, after, loaded, "p-mei"), "p-mei");
}
async function work(
  over: Record<string, Answers> = {},
  limits?: { tokens: number; minutes: number },
) {
  const loop = createLoop({
    db,
    handlers: { [PORTFOLIO_PLAN]: portfolioPlan({ modelFor: standInPlanners(over), limits }) },
    hasModel: true,
    pollMs: 10,
    log: () => undefined,
  });
  loop.start();
  await loop.idle();
  await loop.close();
}
const ask = async () => {
  await checkIn(db, { id: "an-engine", hasModel: true });
  return call<{ id: string }>(ALEX, "POST", "/portfolio/plans");
};
const planned = async (): Promise<string> => {
  const asked = await ask();
  expect(asked.status, asked.text).toBe(201);
  await work();
  return asked.body.id;
};
const see = async (id: string) =>
  (await call<PlanBody>(ALEX, "GET", `/portfolio/plans/${id}`)).body;
const decide = (id: string, result: string, reasons = "It's the right order.") =>
  call<PlanBody>(ALEX, "POST", `/portfolio/plans/${id}/decide`, { result, reasons });

describe("the list", () => {
  it("shows every system with its owner, cost and what's missing", async () => {
    await publish(SYSTEMS, ["systems/bad.md: The name is missing."]);
    const { body } = await call<{ systems: object[]; problems: string[]; plans: object[] }>(
      ALEX,
      "GET",
      "/portfolio",
    );
    expect(body.systems).toHaveLength(3);
    expect(body.systems[2]).toMatchObject({ code: "TID", gaps: ["owner", "yearlyCost"] });
    expect(body).toMatchObject({ plans: [], rules: { source: "demo/rules", version: 1 } });
    expect(body.problems).toEqual(["systems/bad.md: The name is missing."]);
  });

  it("answers nothing while the team is off, and stops a plan that was waiting", async () => {
    await publish();
    const { body } = await ask();
    await setFeature(db, { orgId: ORG, feature: "portfolio-team", on: false, byId: "p-jordan" });
    for (const [method, path] of [
      ["GET", ""],
      ["GET", `/plans/${body.id}`],
      ["POST", "/plans"],
      ["POST", `/plans/${body.id}/carry-on`],
      ["POST", `/plans/${body.id}/decide`],
    ] as const) {
      const off = await call(ALEX, method, `/portfolio${path}`, method === "GET" ? undefined : {});
      expect(off, path).toMatchObject({ status: 409, body: { reason: "team-off" } });
    }
    await work();
    await setFeature(db, { orgId: ORG, feature: "portfolio-team", on: true, byId: "p-jordan" });
    expect(await see(body.id)).toMatchObject({
      status: "stopped",
      gaps: [expect.stringContaining("switched off")],
    });
  });

  it("says why a plan can't be made: no engine, no list, or one already under way", async () => {
    expect((await call(ALEX, "POST", "/portfolio/plans")).body).toMatchObject({
      reason: "no-engine",
    });
    expect((await ask()).body).toMatchObject({
      error: expect.stringContaining("Publish") as string,
    });
    await publish([]);
    expect((await ask()).body).toMatchObject({
      error: expect.stringContaining("no systems") as string,
    });
    await publish();
    expect((await ask()).status).toBe(201);
    expect((await ask()).body).toMatchObject({
      error: expect.stringContaining("already") as string,
    });
  });
});

describe("a plan", () => {
  it("goes from the list to a draft with its gaps first", async () => {
    await publish();
    const plan = await see(await planned());
    expect(plan.status).toBe("draft");
    expect(plan.draft?.openPoints[0]).toMatchObject({
      kind: "gap",
      text: "No owner: The TID system (TID).",
    });
    expect(plan.draft?.roadmap).toHaveLength(1);
    // The words are sealed in the database.
    const { rows } = await db.query<{ raw: string }>(
      "SELECT body::text || given::text AS raw FROM portfolio_plans",
    );
    expect(rows[0]?.raw).toContain("sealed.v1.");
    expect(rows[0]?.raw).not.toMatch(/moorings|documents/);
  });

  it("is signed and locked, and a new one replaces it", async () => {
    await publish();
    const first = await planned();
    const signed = await decide(first, "sign");
    expect(signed).toMatchObject({ status: 200, body: { status: "signed", replaces: null } });
    expect((await decide(first, "send-back")).status).toBe(409);
    for (const change of [
      "UPDATE portfolio_plans SET reasons = 'Something else'",
      "UPDATE portfolio_plans SET status = 'draft'",
      "DELETE FROM portfolio_plans",
      "TRUNCATE portfolio_plans",
    ]) {
      await expect(db.query(change), change).rejects.toThrow(/locked|kept/);
    }

    const second = await planned();
    expect((await see(first)).status).toBe("signed");
    await decide(second, "sign");
    expect(await see(second)).toMatchObject({ status: "signed", replaces: first });
    expect(await see(first)).toMatchObject({ status: "superseded", replacedBy: second });
    await expect(db.query("UPDATE portfolio_plans SET reasons = 'x'")).rejects.toThrow(/locked/);
    // A version of a planner that turns out bad leads back to what it worked on.
    const { signed: records } = await recordsBy(db, planner("cost-planner").ref);
    expect(records.map((each) => [each.id, each.kind, each.inForce]).sort()).toEqual([
      [first, "portfolio", false],
      [second, "portfolio", true],
    ]);
    const log = await db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action LIKE 'plan.%' ORDER BY id",
    );
    expect(log.rows.map((each) => each.action)).toEqual([
      ...["plan.ask", "plan.sign", "plan.ask", "plan.sign"],
    ]);
  });

  it("goes back with a reason, and the next one is told it", async () => {
    await publish();
    const first = await planned();
    expect((await decide(first, "send-back", "Name who owns the tides.")).body).toMatchObject({
      status: "sent-back",
      decided: { by: "Alex Reid", reasons: "Name who owns the tides." },
    });
    await ask();
    let told = "";
    await work({
      "roadmap-planner": (given) => {
        told = given.part("past-decisions");
        return { steps: [], clashes: [] };
      },
    });
    expect(told).toBe(`${first} was sent back. Name who owns the tides.`);
  });

  it("stops when a planner fails twice, then carries on from what was saved", async () => {
    await publish();
    const { body } = await ask();
    let asked = 0;
    await work({
      "application-planner": () => {
        asked++;
        return null;
      },
    });
    const stopped = await see(body.id);
    expect(stopped).toMatchObject({ status: "stopped", draft: null });
    expect(stopped.gaps[0]).toContain("The application planner failed twice.");
    expect(asked).toBeGreaterThan(1);
    expect((await call(ALEX, "POST", `/portfolio/plans/${body.id}/carry-on`)).status).toBe(204);
    await work({
      "cost-planner": () => {
        throw new Error("It was asked again");
      },
    });
    expect((await see(body.id)).status).toBe("draft");
    expect((await call(ALEX, "POST", `/portfolio/plans/${body.id}/carry-on`)).status).toBe(409);
  });

  it("stops at its limit, and says which", async () => {
    await publish();
    const { body } = await ask();
    await work({}, { tokens: 1, minutes: 5 });
    expect((await see(body.id)).gaps).toEqual([
      "The plan used more than its 1 tokens, so it stopped.",
    ]);
    expect((await latest(db, { kind: PORTFOLIO_PLAN, ref: body.id }))?.status).toBe("stopped");
  });
});

describe("the demo's plan", () => {
  it("loads once, on a demo from before there was one, and leaves nothing to run", async () => {
    await db.query("DELETE FROM org_features WHERE feature = 'portfolio-team'");
    await loadDemoWork(db, memoryStore());
    expect(await loadDemoPortfolio(db)).toBe(true);
    expect(await loadDemoPortfolio(db)).toBe(false);
    const { body } = await call<{ plans: { id: string; status: string }[]; systems: object[] }>(
      ALEX,
      "GET",
      "/portfolio",
    );
    // Someone switched it on above, so the demo left the switch alone.
    expect(body).toMatchObject({ reason: "team-off" });
    await setFeature(db, { orgId: ORG, feature: "portfolio-team", on: true, byId: "p-jordan" });
    const now = (await call<typeof body>(ALEX, "GET", "/portfolio")).body;
    expect(now.plans.map((each) => each.status)).toEqual(["draft", "signed"]);
    const plan = await see(now.plans[0]?.id ?? "");
    expect(plan.draft?.openPoints[0]?.kind).toBe("gap");
    expect((await db.query("SELECT 1 FROM jobs WHERE status = 'queued'")).rows).toEqual([]);
  });

  it("switches the team on, when nobody has touched the switch", async () => {
    const fresh = await testDb();
    await loadDemoWork(fresh, memoryStore());
    await loadDemoPortfolio(fresh);
    expect((await workCaller(fresh)(ALEX, "GET", "/portfolio")).status).toBe(200);
    await fresh.close();
  });

  it("adds nothing when people connected rules of their own", async () => {
    await publish();
    expect(await loadDemoPortfolio(db)).toBe(false);
  });

  it("passes the same checks as a real planner's answer, so it holds no made-up figure", () => {
    const today = new Date().toISOString().slice(0, 10);
    const systems = [
      ...demoSystems(),
      system("D-0001", { owner: null, yearlyCost: null, endOfLife: null, path: null }),
    ];
    const input = { systems, problems: [], rules: DEMO_RULES, today };
    for (const said of [thePlan(systems), theLastPlan(systems)]) {
      const wrong: ({ issues: object[] } | undefined)[] = [
        findingsSchema("application-planner", input).safeParse(said.application).error,
        findingsSchema("technology-planner", input).safeParse(said.technology).error,
        costsSchema(input, totalsText(input)).safeParse(said.cost).error,
      ];
      const checks = {
        application: { agent: planner("application-planner").ref, answer: said.application },
        technology: { agent: planner("technology-planner").ref, answer: said.technology },
        cost: { agent: planner("cost-planner").ref, answer: said.cost },
      };
      const findings = findingsFrom(checks, input);
      const words = foundText(findings, checks);
      wrong.push(
        roadmapSchema(input, findings, words).safeParse(said.roadmap).error,
        joinSchema(input, said.roadmap, `${words}\n${totalsText(input)}`).safeParse(said.join)
          .error,
      );
      expect(wrong.flatMap((each) => each?.issues ?? [])).toEqual([]);
    }
  });
});
