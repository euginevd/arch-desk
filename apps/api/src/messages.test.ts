// A project team's inbox. What matters most: only its own teams' words are ever in it.
import * as good from "@arch-desk/schemas/samples";
import type { Finding } from "@arch-desk/schemas";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import type { Message } from "./messages.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";

const ORG = "health-assist";
let db: Db;
let app: ReturnType<typeof workApp>;
beforeEach(async () => {
  db = await testDb();
  app = workApp(db);
  await sampleRules(db, ORG);
  await db.query(
    `INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org'),
                                                 ('p-new', 'Kit Moss', 'kit@example.org')`,
  );
  await db.query(
    `INSERT INTO person_roles VALUES ('p-ana', '${ORG}', 'project_team'),
                                     ('p-new', '${ORG}', 'project_team')`,
  );
  await db.query(
    `INSERT INTO project_teams (id, org_id, name) VALUES ('rooms', '${ORG}', 'Rooms')`,
  );
  await db.query("INSERT INTO project_team_members VALUES ('rooms', 'p-ana')");
});
afterEach(() => db.close());

const inbox = async (person: string) =>
  (await app.call<Message[]>(person, "GET", "/messages")).body;

async function drafted(teamId: string, byId: string, name: string, title: string) {
  const store = designs(db);
  const { id } = await store.submit(
    ORG,
    { name, teamId, aiSystem: true },
    { ...good.design, missing: [], files: [], byId },
  );
  const review = await store.startReview(ORG, id, 1, good.review.rules);
  const agents = ["security-architect", "solution-architect"];
  await store.progress(review.id, {
    status: "running",
    tasks: [...agents, "join"].map((step, i) => ({
      ...good.review.tasks[0],
      ...{ step, status: "done", problem: null, tokens: 1, model: "a-model" },
      agent: `${step === "join" ? "chief-architect" : step}@1.0.0`,
      startedAt: "2026-12-01T00:00:00.000Z",
      finishedAt: `2026-12-01T00:0${String(i)}:00.000Z`,
    })) as never,
  });
  const finding: Finding = { ...good.finding, title, raisedBy: ["security-architect@1.0.0"] };
  const { conditions, draftedBy, draftedAt, result, tradeOffs } = good.decision;
  const decision = await store.draft(review, [finding], {
    ...{ conditions, draftedBy, draftedAt, result, tradeOffs },
    summary: `The draft on ${name}, not for the team yet.`,
    openPoints: [{ kind: "open-finding", findingId: finding.id, text: title }],
    agents: ["security-architect@1.0.0"],
    models: ["a-model"],
  });
  return { id, review: review.id, decision };
}
const decide = (decision: string, result: string, reasons: string) =>
  app.call("p-alex", "POST", `/decisions/${decision}/decide`, {
    ...{ result, reasons },
    ...(result !== "send-back" && {
      conditions: [{ text: "Name an owner.", owner: "Head of claims", dueOn: "2099-01-31" }],
    }),
  });

describe("messages", () => {
  it("has what the agents and the architect wrote, newest first, with where it's about", async () => {
    const { id, review, decision } = await drafted("claims", "p-tom", "Reader", "Data leaves");
    await db.query(
      `INSERT INTO finding_questions
         (org_id, review_id, finding_id, about, agent, asked_by, status, answer, ended_at)
       VALUES ($1, $2, 'F-01', 'fix', 'security-architect', 'p-tom', 'answered', 'Move it home.', now())`,
      [ORG, review],
    );
    const accepted = await app.call<{ exception: string }>(
      "p-alex",
      "POST",
      `/decisions/${decision}/findings/F-01/accept`,
      { reason: "The March release fixes it.", endsOn: "2099-01-01" },
    );
    await decide(decision, "approve-with-conditions", "Good enough with the condition.");
    await app.call("p-alex", "POST", `/exceptions/${accepted.body.exception}/ask-fix`, {
      note: "Sooner, please.",
    });

    const all = await inbox("p-tom");
    expect(all.map((each) => [each.kind, each.from.name, each.title, each.words])).toEqual([
      ["fix-asked", "Alex Reid", "Asked you to fix F-01", "Sooner, please."],
      [
        "signed",
        "Alex Reid",
        "Signed the design, with conditions",
        "Good enough with the condition.",
      ],
      ["accepted", "Alex Reid", "Accepted F-01 until 1 Jan 2099", "The March release fixes it."],
      ["answer", "Security architect", "How to fix F-01", "Move it home."],
      [
        "review-done",
        "Chief architect",
        "The review is done",
        "1 finding. A named architect decides next.",
      ],
      ["finding", "Security architect", "Data leaves", good.finding.fix],
    ]);
    expect(all[3]).toMatchObject({
      from: { agent: "security-architect" },
      design: { id, name: "Reader" },
      version: null,
      finding: "F-01",
    });
    expect(all[0]?.from.agent).toBeNull();
    expect(new Set(all.map((each) => each.id)).size).toBe(all.length);
  });

  it("says what intake needs, and which version once there's a newer one", async () => {
    const { id } = await app.send(
      "p-tom",
      "# Portal\n\n## Summary\n\nA portal.\n\n## Data\n\nNames.",
    );
    expect(await inbox("p-tom")).toMatchObject([
      { kind: "add-parts", title: "Add a diagram and its systems", version: null },
    ]);
    await app.send("p-tom", "# Portal\n\n## Summary\n\nA portal.", { to: id });
    expect((await inbox("p-tom")).map((each) => each.version)).toEqual([null, 1]);
  });

  it("never shows another team's messages, or what a draft says", async () => {
    const rooms = await drafted("rooms", "p-ana", "Room bookings", "Rooms has no owner");
    const claims = await drafted("claims", "p-tom", "Reader", "Data leaves");
    await decide(rooms.decision, "send-back", "Rooms needs an owner first.");

    const ana = await inbox("p-ana");
    expect(ana.map((each) => each.kind)).toEqual(["sent-back", "review-done", "finding"]);
    expect(new Set(ana.map((each) => each.design.id))).toEqual(new Set([rooms.id]));
    const tom = await inbox("p-tom");
    expect(tom).toHaveLength(2);
    expect(new Set(tom.map((each) => each.design.id))).toEqual(new Set([claims.id]));
    expect(JSON.stringify(tom)).not.toMatch(/room|not for the team/i);
    // Someone on no team gets nothing, and the other roles don't have an inbox.
    expect(await inbox("p-new")).toEqual([]);
    for (const other of ["p-alex", "p-mei", "p-sam", "p-jordan"]) {
      expect((await app.call(other, "GET", "/messages")).status).toBe(403);
    }
  });
});
