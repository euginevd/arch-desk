import * as good from "@arch-desk/schemas/samples";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CasePage } from "./business-case.ts";
import { caseFrom, draftSchema } from "./case-writer.ts";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import type { DraftView } from "./drafts.ts";
import { setFeature } from "./features.ts";
import type { WorkRequest, WorkRequestSummary } from "./requests.ts";
import { remindOfBenefits } from "./send-emails.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";
import { today } from "./today.ts";

let db: Db;
let app: ReturnType<typeof workApp>;
beforeAll(async () => {
  db = await testDb();
  await sampleRules(db, "financial-group");
  app = workApp(db);
}, 60_000);
afterAll(() => db.close());

const post = <T = WorkRequest>(person: string, path: string, body?: unknown) =>
  app.call<T>(person, "POST", `/requests${path}`, body);
const see = (person: string, id: string) => app.call<WorkRequest>(person, "GET", `/requests/${id}`);
const save = (person: string, id: string, page: unknown) =>
  app.call<WorkRequest>(person, "PUT", `/requests/${id}/case`, page);

/** Sam's design for this request, sent in. */
async function sentDesign(request: string): Promise<string> {
  const { id } = await designs(db).submit(
    "financial-group",
    { name: "Join the systems", teamId: "claims", aiSystem: false },
    { ...good.design, missing: [], files: [], byId: "p-tom" },
  );
  await db.query("UPDATE business_requirements SET design_id = $1 WHERE request_id = $2", [
    id,
    request,
  ]);
  return id;
}

/** The same, signed by Alex with one condition. */
async function signedDesign(request: string): Promise<string> {
  const store = designs(db);
  const id = await sentDesign(request);
  const review = await store.startReview("financial-group", id, 1, good.review.rules);
  const { draftedBy, draftedAt, openPoints, result, summary, tradeOffs } = good.decision;
  const decision = await store.draft(review, [], {
    ...{ conditions: [], draftedBy, draftedAt, openPoints, result, summary, tradeOffs },
    ...{ agents: ["security-architect@1.0.0"], models: ["a-model"] },
  });
  await store.sign("financial-group", decision, {
    ...{ result: "approve-with-conditions" as const, reasons: "Fine once the keys change." },
    conditions: [{ text: "Change the keys.", owner: "Delivery lead", dueOn: today(30) }],
    ...{ byId: "p-alex", byName: "Alex" },
  });
  return id;
}

/** Raised by one, and backed by the other. */
async function backed(by: string, sponsor: string): Promise<string> {
  const words = "Staff retype the same address into three systems";
  const { id } = (await post<{ id: string }>(by, "", { words })).body;
  const answers = { cost: "50k-500k", data: "personal", reliedOnBy: "team" };
  await app.call(by, "PUT", `/requests/${id}/answers`, answers);
  expect((await post(by, `/${id}/send`, { sponsor })).status).toBe(200);
  const go = { result: "go-ahead", reasons: "It wastes most mornings." };
  expect((await post(sponsor, `/${id}/decide`, go)).status).toBe(200);
  return id;
}
const PAGE: CasePage = {
  problem: "Staff retype each address three times.",
  options: [
    {
      ...{ kind: "nothing", name: "Do nothing", about: "", risks: "" },
      // Sent wrong on purpose: doing nothing never has a price.
      ...{ once: 5, yearly: 5, saves: 5 },
    },
    {
      ...{ kind: "build", name: "Join the systems", about: "Type it once.", risks: "It's old." },
      ...{ once: 100_000, yearly: 10_000, saves: null },
    },
  ],
  ...{ pick: 1, why: "It ends the retyping.", measures: "Addresses typed twice.", gaps: [] },
};

it("goes from the queue to a signature, and only its sponsor signs", async () => {
  const id = await backed("p-maeve", "p-ruth");
  // It's in every analyst's queue. Whoever asked follows it, and doesn't read it yet.
  const queue = (await app.call<WorkRequestSummary[]>("p-bridget", "GET", "/requests")).body;
  expect(queue.find((each) => each.id === id)?.case).toMatchObject({ takes: true, writer: null });
  expect((await see("p-maeve", id)).body.casePage).toBeNull();
  expect((await see("p-tess", id)).status).toBe(404);

  expect((await save("p-bridget", id, PAGE)).status).toBe(403);
  expect((await post("p-bridget", `/${id}/case/take`)).body.waits).toBe(true);
  expect((await post("p-ruth", `/${id}/case/take`)).status).toBe(403);
  const kept = (await save("p-bridget", id, PAGE)).body;
  expect(kept.casePage?.options[0]).toMatchObject({ once: 0, yearly: 0, saves: 0 });
  expect(kept.caseNeeds).toEqual(['Fill in the numbers for "Join the systems"']);
  expect((await post("p-bridget", `/${id}/case/send`)).status).toBe(409);

  // They ask, and whoever raised it answers.
  await post("p-bridget", `/${id}/notes`, { words: "How many a day?" });
  expect((await see("p-maeve", id)).body.asks).toBe("you");
  await post("p-maeve", `/${id}/notes`, { words: "About 40." });
  expect((await see("p-bridget", id)).body.waits).toBe(true);

  const options = PAGE.options.map((each) => ({ ...each, saves: 80_000 }));
  await save("p-bridget", id, { ...PAGE, options });
  expect((await post("p-ruth", `/${id}/case/sign`)).status).toBe(409);
  expect((await post("p-bridget", `/${id}/case/send`)).body.case?.status).toBe("sent");
  expect((await save("p-bridget", id, PAGE)).status).toBe(409);
  const returned = await post("p-ruth", `/${id}/case/return`, { words: "Add a cheaper one." });
  expect(returned.body.case).toMatchObject({ status: "open", returned: true });
  // Being sent back is for its writer, not a question for whoever asked.
  expect((await see("p-maeve", id)).body.asks).toBeNull();
  await post("p-bridget", `/${id}/case/send`);
  expect((await post("p-bridget", `/${id}/case/sign`)).status).toBe(403);
  expect((await post("p-ruth", `/${id}/case/sign`)).body.case?.status).toBe("signed");
  expect((await see("p-maeve", id)).body.casePage?.why).toBe(PAGE.why);
  await expect(
    db.query("UPDATE business_cases SET page = NULL WHERE request_id = $1", [id]),
  ).rejects.toThrow(/signed and locked/);
}, 60_000);

it("lets a sponsor raise a request for another to back, and write their own case", async () => {
  const names = await app.call<{ id: string }[]>("p-ruth", "GET", "/requests/sponsors");
  expect(names.body.map((each) => each.id)).toEqual(["p-casey", "p-tess"]);
  const id = await backed("p-ruth", "p-tess");
  // Ruth is a sponsor, but not of this one.
  expect((await post("p-ruth", `/${id}/case/take`)).status).toBe(403);
  await post("p-tess", `/${id}/case/take`);
  expect((await see("p-bridget", id)).status).toBe(404);
  const options = PAGE.options.map((each) => ({ ...each, saves: 80_000 }));
  await save("p-tess", id, { ...PAGE, options });
  expect((await post("p-tess", `/${id}/case/send`)).status).toBe(409);
  expect((await post("p-tess", `/${id}/case/sign`)).body.case?.status).toBe("signed");
}, 60_000);

it("goes from a signed case to a design, with every step in sight", async () => {
  const id = await backed("p-maeve", "p-ruth");
  const now = async (person: string) =>
    (await see(person, id)).body.trail.find(({ state }) => state === "now" || state === "stopped");
  expect(await now("p-maeve")).toMatchObject({
    name: "Write the business case",
    who: "An analyst",
  });
  await post("p-bridget", `/${id}/case/take`);
  const options = PAGE.options.map((each) => ({ ...each, saves: 80_000 }));
  await save("p-bridget", id, { ...PAGE, options });
  await post("p-bridget", `/${id}/case/send`);
  expect(await now("p-maeve")).toMatchObject({ name: "Sign it", who: "Ruth" });
  await post("p-ruth", `/${id}/case/sign`);

  // The approvals are given elsewhere. Someone on the case writes them down, in order.
  const agreed = (step: string, who: string, yes = true) => ({ step, agreed: yes, who, note: "" });
  const approve = (person: string, body: object) => post(person, `/${id}/approvals`, body);
  expect((await approve("p-maeve", agreed("board", "Grace"))).status).toBe(403);
  expect((await approve("p-tess", agreed("board", "Grace"))).status).toBe(404);
  expect((await approve("p-bridget", agreed("money", "Margot"))).status).toBe(409);
  await approve("p-bridget", agreed("board", "Grace", false));
  expect(await now("p-maeve")).toMatchObject({ state: "stopped", who: "Grace" });
  await approve("p-bridget", agreed("board", "The review board"));
  expect((await see("p-tom", id)).status).toBe(404);
  await approve("p-ruth", agreed("money", "Margot"));
  await expect(db.query("DELETE FROM request_approvals")).rejects.toThrow(/are kept/);

  // Petra gets it ready. They write down what others agreed to, and nobody designs it before that.
  expect(await now("p-maeve")).toMatchObject({ phase: 2, who: "A project manager" });
  expect((await post("p-tom", `/${id}/design/take`)).status).toBe(403);
  await post("p-petra", `/${id}/project/take`);
  expect((await approve("p-petra", agreed("plan", "Ruth"))).status).toBe(409);
  await approve("p-petra", agreed("team", "Sam and two engineers"));
  await approve("p-petra", agreed("plan", "Ruth"));
  await approve("p-petra", agreed("release", "Margot"));

  // It's with the solution architects now. Two people write the requirements, a part each.
  expect((await see("p-tom", id)).body).toMatchObject({ designs: true, editsRequirements: false });
  const write = (person: string, body: object) =>
    app.call<WorkRequest>(person, "PUT", `/requests/${id}/requirements`, body);
  await write("p-bridget", { musts: "Staff type an address once.\nAll three match." });
  expect((await write("p-tom", { critical: "x" })).status).toBe(403);
  expect((await post("p-bridget", `/${id}/requirements/finish`)).status).toBe(409);
  await post("p-tom", `/${id}/design/take`);
  await post("p-tom", `/${id}/notes`, { words: "How fast must they match?" });
  expect((await see("p-bridget", id)).body.asks).toBe("you");
  await write("p-tom", { critical: "It can be down for a day." });
  expect((await see("p-bridget", id)).body.requirements).toMatchObject({
    ...{ musts: "Staff type an address once.\nAll three match.", data: "People's details." },
    critical: "It can be down for a day.",
  });
  expect((await post("p-tom", `/${id}/design`)).status).toBe(409);
  expect((await post("p-tom", `/${id}/requirements/finish`)).status).toBe(200);
  expect((await write("p-bridget", { musts: "Something else." })).status).toBe(403);

  // The design starts with all of it, each part still to check.
  const { draft } = (await post<{ draft: string }>("p-tom", `/${id}/design`)).body;
  expect((await post<{ draft: string }>("p-tom", `/${id}/design`)).body.draft).toBe(draft);
  const sections = (await app.call<DraftView>("p-tom", "GET", `/drafts/${draft}`)).body.sections;
  const summary = sections.find((each) => each.id === "summary");
  expect(summary).toMatchObject({ state: "to-check" });
  expect(summary?.text).toContain("1. Staff type an address once.");
  expect(sections.find((each) => each.id === "cost")?.text).toContain("Margot approved the money");
  expect(await now("p-maeve")).toMatchObject({ phase: 3, who: "Sam" });

  for (const page of ["request", "case", "requirements", "starter"]) {
    const file = await app.call("p-tom", "GET", `/requests/${id}/pages/${page}`);
    expect(file.headers.get("Content-Type"), page).toBe("application/pdf");
  }
  expect((await app.call("p-tess", "GET", `/requests/${id}/pages/case`)).status).toBe(404);

  // The trail says who has the design and what for. One that's sent back is Sam's turn again.
  const first = await sentDesign(id);
  await designs(db).startReview("financial-group", first, 1, good.review.rules);
  expect(await now("p-maeve")).toMatchObject({ name: "Check the design", who: "The AI reviewers" });
  expect((await see("p-tom", id)).body.waits).toBe(false);
  await db.query("UPDATE design_reviews SET status = 'sent-back' WHERE design_id = $1", [first]);
  expect(await now("p-tom")).toMatchObject({
    name: "Change the design and send it again",
    you: true,
  });
  expect((await see("p-tom", id)).body.waits).toBe(true);

  // It's signed, with a condition, and Ravi builds it.
  const design = await signedDesign(id);
  await setFeature(db, {
    ...{ orgId: "financial-group", feature: "assurance-team", on: false, byId: "p-jordan" },
  });
  expect((await see("p-ravi", id)).body.takes).toBe("build");
  const built = (await post("p-ravi", `/${id}/build/take`)).body.delivery;
  expect(built?.build?.conditions[0]?.accountable).toMatchObject({ id: "p-ravi" });
  expect(built?.design?.id).toBe(design);
  expect(
    (await app.call("p-ravi", "GET", `/requests/${id}/pages/build`)).headers.get("Content-Type"),
  ).toBe("application/pdf");

  // Something changed. The architect and the security reviewer are told, and it can't go live.
  await post("p-ravi", `/${id}/changes`, { words: "The address system moved to another vendor." });
  expect((await see("p-alex", id)).body.waits).toBe(true);
  expect(await now("p-maeve")).toMatchObject({ who: "Sam or a reviewer" });
  const [change] = (await see("p-tom", id)).body.delivery?.build?.changes ?? [];
  const answer = { covered: true, answer: "Same controls, so nothing in the design moves." };
  expect((await post("p-ravi", `/${id}/changes/${change?.id ?? ""}/answer`, answer)).status).toBe(
    403,
  );
  await post("p-tom", `/${id}/changes/${change?.id ?? ""}/answer`, answer);

  // Each must-have gets its part of the design from Sam, and its test from Ravi.
  const must = (person: string, n: number, body: object) =>
    app.call<WorkRequest>(person, "PUT", `/requests/${id}/musts/${String(n)}`, body);
  await must("p-tom", 1, { section: "Summary" });
  expect((await must("p-tom", 1, { test: "x", passed: true })).status).toBe(403);
  for (const n of [1, 2]) await must("p-ravi", n, { test: `Test run ${String(n)}`, passed: true });
  const { decisionId, n } = built?.build?.conditions[0] ?? { decisionId: "", n: 0 };
  const condition = `/decisions/${decisionId}/conditions/${String(n)}`;
  await app.call("p-ravi", "POST", `${condition}/evidence`, { note: "The keys are changed." });
  expect(await now("p-maeve")).toMatchObject({ name: "Confirm the conditions" });
  expect((await approve("p-ravi", { step: "live", agreed: true, note: "" })).status).toBe(403);
  await app.call("p-alex", "POST", `${condition}/done`, { proof: "Saw the new keys." });

  // Ruth accepts the results in her own name. A no sends it back until a test changes.
  await approve("p-ruth", { step: "results", agreed: false, note: "Test 2 is thin." });
  expect(await now("p-maeve")).toMatchObject({ name: "Build it and show it works", who: "Ravi" });
  await must("p-ravi", 2, { test: "A longer run", passed: true });
  await approve("p-ruth", { step: "results", agreed: true, note: "" });

  // With AI testing on, an AI system waits for its go-live decision, and anything else goes ahead.
  const testing = {
    orgId: "financial-group",
    feature: "assurance-team",
    byId: "p-jordan",
  } as const;
  await setFeature(db, { ...testing, on: true });
  const ai = (is: boolean) =>
    db.query("UPDATE designs SET ai_system = $2 WHERE id = $1", [design, is]);
  await ai(true);
  const early = await approve("p-ravi", { step: "live", agreed: true, note: "" });
  expect(early.status).toBe(409);
  await ai(false);
  const live = (await approve("p-ravi", { step: "live", agreed: true, note: "" })).body;
  expect(live.delivery?.liveAt).not.toBeNull();
  expect(live.trail.at(-1)).toMatchObject({ state: "next", at: live.delivery?.benefitsOn });

  // Six months on, she's asked once whether it delivered.
  expect((await see("p-ruth", id)).body.records).toBeNull();
  await db.query("ALTER TABLE request_approvals DISABLE TRIGGER USER");
  await db.query("UPDATE request_approvals SET at = at - interval '7 months' WHERE step = 'live'");
  await db.query("ALTER TABLE request_approvals ENABLE TRIGGER USER");
  await remindOfBenefits(db);
  await remindOfBenefits(db);
  const asked = await db.query("SELECT 1 FROM emails WHERE kind = 'benefits-due'");
  expect(asked.rows).toHaveLength(1);
  expect((await see("p-ruth", id)).body).toMatchObject({ waits: true, records: "benefits" });
  await approve("p-ruth", { step: "benefits", agreed: true, note: "The retyping is gone." });
  expect((await see("p-ruth", id)).body.trail.every(({ state }) => state === "done")).toBe(true);
}, 120_000);

it("gives a case to its sponsor when analysts are switched off, and takes the role away", async () => {
  const id = await backed("p-maeve", "p-ruth");
  await post("p-bridget", `/${id}/case/take`);
  const turn = (on: boolean) =>
    setFeature(db, { orgId: "financial-group", feature: "analyst", on, byId: "p-jordan" });
  await turn(false);
  expect((await app.call("p-bridget", "GET", "/requests")).status).toBe(403);
  // Nobody is told it's still with the analyst, or to leave it for one.
  const left = (await see("p-ruth", id)).body;
  expect(left.case).toMatchObject({ writer: null, analysts: false, takes: true });
  expect(left.trail.find((each) => each.name === "Write the business case")?.who).toBe("Ruth");
  expect((await post("p-ruth", `/${id}/case/take`)).body.case).toMatchObject({ writes: true });
  await turn(true);
  expect((await app.call("p-bridget", "GET", "/requests")).status).toBe(200);
}, 60_000);

it("keeps a draft to what it was given, with every number left for a person", () => {
  const draft = {
    ...{ problem: "Staff retype each address into three systems.", suggests: 1 },
    options: [{ kind: "build", name: "Join them up", about: "Type it once.", risks: "It's old." }],
    ...{ why: "It ends the retyping.", measures: "Count the retyped ones.", gaps: [] },
    musts: ["Staff type an address once."],
  };
  const takes = (over: object, reuses = false) =>
    draftSchema("Staff retype each address into three systems", reuses).safeParse({
      ...draft,
      ...over,
    });
  expect(takes({}).success).toBe(true);
  expect(takes({ why: "It would save $90,000 a year." }).success).toBe(false);
  expect(takes({ suggests: 2 }).success).toBe(false);
  const reuse = { options: [{ ...draft.options[0], kind: "reuse" }] };
  expect(takes(reuse).success).toBe(false);
  expect(takes(reuse, true).success).toBe(true);
  const page = caseFrom(takes({}).data as never);
  expect(page.options.map((each) => each.once)).toEqual([0, null]);
  expect(page.pick).toBe(1);
});
