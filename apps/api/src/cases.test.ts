import { afterAll, beforeAll, expect, it } from "vitest";
import type { CasePage } from "./business-case.ts";
import { caseFrom, draftSchema } from "./case-writer.ts";
import type { Db } from "./db.ts";
import type { WorkRequest, WorkRequestSummary } from "./requests.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";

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
  // It's in every business analyst's queue. Whoever asked follows it, and doesn't read it yet.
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

it("keeps a draft to what it was given, with every number left for a person", () => {
  const draft = {
    ...{ problem: "Staff retype each address into three systems.", suggests: 1 },
    options: [{ kind: "build", name: "Join them up", about: "Type it once.", risks: "It's old." }],
    ...{ why: "It ends the retyping.", measures: "Count the retyped ones.", gaps: [] },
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
