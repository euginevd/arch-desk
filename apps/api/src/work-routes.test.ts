// The six roles (#82) and taking in a design (#81), through the API as the web app uses it.
import * as good from "@arch-desk/schemas/samples";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WORK } from "./audiences.ts";
import { createApp, workDeps } from "./app.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { memoryStore } from "./files.ts";
import { githubApp } from "./github.ts";
import { ROLES, type Role } from "./roles.ts";
import { signSession } from "./session.ts";
import { fakeGitHub, oldArchitect, testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workRoutes } from "./work-routes.ts";

const ORIGIN = "http://localhost:5173";
const ORG = "health-assist";
const WHOLE = `# Room bookings

## Summary
Staff book meeting rooms.

## Diagram
App to database.

## Data
Names and room numbers.

## Systems
The staff calendar.
`;

let gh: Awaited<ReturnType<typeof fakeGitHub>>;
beforeAll(async () => {
  gh = await fakeGitHub({
    "example-org/bookings": {
      installation: 5,
      refs: { main: "c".repeat(40) },
      files: ["docs"],
      readme: null,
      contents: { "docs/design.md": WHOLE, "docs/logo.svg": "<svg><path/></svg>" },
    },
  });
});
afterAll(() => gh.close());

let db: Db;
beforeEach(async () => {
  db = await testDb();
  // A second team, so there's someone whose designs Sam can't see.
  await db.query(
    "INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org')",
  );
  await db.query(`INSERT INTO person_roles VALUES ('p-ana', '${ORG}', 'project_team')`);
  await db.query(
    `INSERT INTO project_teams (id, org_id, name) VALUES ('rooms', '${ORG}', 'Rooms')`,
  );
  await db.query("INSERT INTO project_team_members VALUES ('rooms', 'p-ana')");
});
afterEach(() => db.close());

const env = {
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
  LOCAL_SIGN_IN: "true",
  GITHUB_API_URL: "",
};
function setUp() {
  const config = loadConfig({ ...env, GITHUB_API_URL: gh.apiUrl });
  const github = githubApp({ ...gh, slug: "arch-desk" });
  const app = createApp(config, db, null, github, memoryStore());
  const call = async (person: string | null, method: string, path: string, body?: unknown) => {
    const cookie = person ? `${WORK.cookie}=${await signSession(person, WORK, config)}` : "";
    const form = body instanceof FormData;
    const response = await app.request(`/api/work${path}`, {
      method,
      headers: {
        Origin: ORIGIN,
        Cookie: cookie,
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const isJson = response.headers.get("Content-Type")?.startsWith("application/json");
    return {
      status: response.status,
      body: (isJson ? JSON.parse(text) : null) as Record<string, unknown>,
    };
  };
  const send = (person: string, files: Record<string, string>, path = "/designs") => {
    const form = new FormData();
    form.set("name", "Room bookings");
    form.set("aiSystem", "false");
    for (const [name, text] of Object.entries(files)) form.append("files", new File([text], name));
    return call(person, "POST", path, form);
  };
  return { app, config, github, call, send };
}

/** A draft waiting for the architect, on a design this person submitted. */
async function draft(byId: string, status: "open" | "fixed" = "open") {
  const store = designs(db);
  const at = await store.submit(
    ORG,
    { name: "Case summaries", teamId: "claims", aiSystem: true },
    { ...good.design, missing: [], files: [], byId },
  );
  const review = await store.startReview(ORG, at.id, 1, good.review.rules);
  const finding = {
    ...good.finding,
    status,
    fixedAt: status === "fixed" ? "2026-12-22T00:00:00Z" : null,
  };
  const { conditions, draftedBy, draftedAt, openPoints, result, summary, tradeOffs } =
    good.decision;
  const decision = await store.draft(review, [finding], {
    ...{ conditions, draftedBy, draftedAt, openPoints, result, summary, tradeOffs },
    agents: ["security-architect@1.0.0"],
    models: ["a-model"],
  });
  return { design: at.id, decision };
}

const PEOPLE: Record<Role, string> = {
  project_team: "p-tom",
  reviewer: "p-noah",
  named_architect: "p-alex",
  rules_owner: "p-mei",
  risk_audit: "p-sam",
  lead_reviewer: "p-grace",
  chief_architect: "p-chief",
  administrator: "p-jordan",
  operator: "p-omar",
};

describe("the roles", () => {
  // Written out from docs/security.md 2, not read from the code, so a change has to be made twice.
  const ALLOWED: Record<string, Role[]> = {
    "GET /home": [...ROLES],
    "GET /messages": ["project_team"],
    "GET /designs/:id/messages": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "POST /designs/:id/messages": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "POST /designs/:id/messages/read": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "GET /designs/:id/comments": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "POST /designs/:id/comments": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "POST /designs/:id/comments/read": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "POST /designs/:id/comments/:comment/replies": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "PUT /designs/:id/comments/:comment/resolved": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "POST /alerts/:id/handled": ["administrator", "operator"],
    "GET /designs": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "GET /designs/progress": ["lead_reviewer", "chief_architect"],
    "POST /designs": ["project_team"],
    "POST /designs/search": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "GET /designs/:id": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "GET /designs/:id/versions/:version/document/markdown": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "GET /designs/:id/versions/:version/document/word": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "GET /designs/:id/versions/:version/document/pdf": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "GET /designs/:id/versions/:version/changes": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "GET /designs/:id/versions/:version/files/:sha256": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "POST /designs/:id/versions": ["project_team"],
    "POST /designs/:id/carry-on": ["named_architect", "lead_reviewer"],
    "POST /designs/:id/threat-model": ["named_architect", "lead_reviewer"],
    "GET /designs/:id/versions/:number/threat-model": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "POST /saved-reviews": ["project_team", "named_architect", "lead_reviewer"],
    "POST /saved-reviews/check": ["project_team", "named_architect", "lead_reviewer"],
    "GET /decisions": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/:id": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/:id/trail": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/:id/pack": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/:id/threat-model": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/filters": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/auditor-pack": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "GET /decisions/export": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "PUT /decisions/:id/draft": ["named_architect", "lead_reviewer"],
    "POST /decisions/:id/findings": ["reviewer", "named_architect", "lead_reviewer"],
    "PUT /decisions/:id/recommendation": ["reviewer", "named_architect", "lead_reviewer"],
    "POST /decisions/:id/findings/:finding/accept": ["named_architect", "lead_reviewer"],
    "POST /decisions/:id/decide": ["named_architect", "lead_reviewer"],
    "GET /conditions": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "POST /decisions/:id/conditions/:n/done": ["named_architect", "lead_reviewer"],
    "POST /decisions/:id/conditions/:n/ask-more": ["named_architect", "lead_reviewer"],
    "PUT /decisions/:id/conditions/:n/owner": ["named_architect", "lead_reviewer"],
    "POST /decisions/:id/conditions/:n/evidence": ["project_team"],
    "GET /designs/:id/conditions": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
    "GET /owners": ["named_architect", "lead_reviewer"],
    "GET /designs/:id/versions/:version/brief": ["reviewer", "named_architect", "lead_reviewer"],
    "GET /exceptions": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "risk_audit",
      "chief_architect",
    ],
    "POST /exceptions/:id/extend": ["named_architect", "lead_reviewer"],
    "POST /exceptions/:id/ask-fix": ["named_architect", "lead_reviewer"],
    "PUT /exceptions/:id/owner": ["named_architect", "lead_reviewer"],
    "POST /exceptions/:id/close": ["named_architect", "lead_reviewer"],
    "PUT /reviews/:review/findings/:finding/fixed": ["project_team"],
    "GET /reviews/:review/findings/:finding/questions": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "POST /reviews/:review/findings/:finding/questions": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
    ],
    "PUT /reviews/:review/findings/:finding/mark": ["named_architect", "lead_reviewer"],
    "POST /reviews/:review/misses": ["named_architect", "lead_reviewer"],
    "GET /misses": ["named_architect", "lead_reviewer"],
    "GET /misses/:id/export": ["named_architect", "lead_reviewer"],
    "GET /audit": ["risk_audit", "lead_reviewer", "chief_architect"],
    "GET /audit/filters": ["risk_audit", "lead_reviewer", "chief_architect"],
    "GET /audit/export": ["risk_audit", "lead_reviewer", "chief_architect"],
    "GET /security": ["administrator", "operator"],
    "GET /rules": ["rules_owner", "lead_reviewer", "chief_architect", "administrator"],
    "PUT /rules/connection": ["administrator"],
    "DELETE /rules/connection": ["administrator"],
    "POST /rules/github": ["administrator"],
    "POST /rules/github/app": ["administrator"],
    "POST /rules/upload": ["administrator"],
    "POST /rules/sync": ["rules_owner", "administrator"],
    "GET /rules/published": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "rules_owner",
      "chief_architect",
      "administrator",
      "operator",
    ],
    "GET /rules/versions/:number": [
      "rules_owner",
      "lead_reviewer",
      "chief_architect",
      "administrator",
    ],
    "GET /rules/versions/:number/diff": [
      "rules_owner",
      "lead_reviewer",
      "chief_architect",
      "administrator",
    ],
    "GET /rules/versions/:number/changes": [
      "rules_owner",
      "lead_reviewer",
      "chief_architect",
      "administrator",
    ],
    // An admin only the first one, to finish setup (standards.test.ts).
    "POST /rules/versions/:number/publish": [
      "rules_owner",
      "lead_reviewer",
      "chief_architect",
      "administrator",
    ],
    // Settings (docs/experience.md 2.5)
    "PUT /settings/workspace": ["administrator"],
    "PUT /settings/workspace/logo": ["administrator"],
    "DELETE /settings/workspace/logo": ["administrator"],
    "GET /settings/features": ["administrator"],
    "PUT /settings/features/:feature": ["administrator"],
    "GET /settings/retention": ["administrator"],
    "PUT /settings/retention": ["administrator"],
    "GET /settings/people": ["administrator"],
    "POST /settings/people": ["administrator"],
    "PUT /settings/people/:id": ["administrator"],
    "DELETE /settings/people/:id": ["administrator"],
    "POST /settings/people/:id/link": ["administrator"],
    "POST /settings/project-teams": ["administrator"],
    // Ask the desk. What it may read is held to the person's roles, tool by tool (desk.test.ts).
    "GET /desk": [...ROLES],
    "GET /desk/conversations/:id": [...ROLES],
    "POST /desk/questions": [...ROLES],
    "POST /desk/questions/:id/stop": [...ROLES],
    "POST /desk/questions/:id/settle": [...ROLES],
    // Everyone's own
    "GET /workspace/logo": [...ROLES],
    "GET /passkeys": [...ROLES],
    "POST /passkeys/link": [...ROLES],
    "DELETE /passkeys/:id": [...ROLES],
    "POST /sso/again": [...ROLES],
    // Go-live testing. A project team reads it and connects systems, and the architect runs it.
    ...Object.fromEntries(
      [
        "GET /testing/board",
        "GET /testing/designs/:id",
        "GET /testing/profiles",
        "POST /testing/systems",
        "PUT /testing/systems/:system/repo",
        "DELETE /testing/systems/:system/repo",
        "PUT /testing/systems/:system/endpoint",
        "DELETE /testing/systems/:system/endpoint",
        "GET /testing/reviews/:id",
        "GET /testing/reviews/:id/aibom",
        "GET /testing/reviews/:id/pack",
        "GET /testing/reviews/:id/pack/trace",
      ].map((route) => [route, ["project_team", "named_architect", "lead_reviewer"] as Role[]]),
    ),
    // Only the people who build it can say a fix is made.
    "POST /testing/reviews/:id/findings/:finding/made": ["project_team"],
    ...Object.fromEntries(
      [
        "POST /testing/systems/:system/endpoint/approve",
        "POST /testing/reviews",
        "POST /testing/reviews/:id/stop",
        "GET /testing/agents/:ref",
        "GET /testing/reviews/:id/events",
        "GET /testing/reviews/:id/trace",
        "PUT /testing/reviews/:id/threats/:threat",
        "POST /testing/reviews/:id/plan",
        "PUT /testing/reviews/:id/findings/:finding",
        "POST /testing/reviews/:id/fix",
        "POST /testing/reviews/:id/retest",
        "POST /testing/reviews/:id/fixes/approve",
        "POST /testing/reviews/:id/draft",
        "PUT /testing/reviews/:id/proposals/:proposal",
        "PUT /testing/reviews/:id/map",
        "POST /testing/reviews/:id/sign",
      ].map((route) => [route, ["named_architect", "lead_reviewer"] as Role[]]),
    ),
    ...Object.fromEntries(
      [
        "GET /asks",
        "PUT /asks/:id",
        "GET /drafts",
        "POST /drafts",
        "GET /drafts/:id",
        "PUT /drafts/:id",
        "DELETE /drafts/:id",
        "GET /drafts/:id/document/markdown",
        "GET /drafts/:id/document/word",
        "POST /drafts/:id/ask",
        "PUT /drafts/:id/findings/:finding",
        "POST /drafts/:id/findings/:finding/fix",
        "POST /drafts/:id/findings/:finding/pass",
        "POST /drafts/:id/found",
        "POST /drafts/:id/files",
        "DELETE /drafts/:id/files/:name",
        "PUT /drafts/:id/people/:person",
        "DELETE /drafts/:id/people/:person",
        "PUT /drafts/:id/changes",
        "POST /drafts/:id/check",
        "POST /drafts/:id/help",
        "POST /drafts/:id/reuse",
        "POST /drafts/:id/rewrite",
        "GET /drafts/:id/pictures",
        "POST /drafts/:id/pictures",
        "GET /drafts/:id/pictures/:picture",
        "PUT /drafts/:id/pictures/:picture",
        "GET /drafts/:id/original/:section",
        "GET /drafts/:id/left/:at",
        "PUT /drafts/:id/left/:at",
        "PUT /drafts/:id/sections/:section",
        "POST /drafts/:id/send",
      ].map((route) => [route, ["project_team"] as Role[]]),
    ),
    "GET /templates": [...ROLES],
    "GET /templates/:id/markdown": [...ROLES],
    "GET /templates/:id/word": [...ROLES],
    "GET /standards": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "rules_owner",
      "chief_architect",
      "administrator",
      "operator",
    ],
    "GET /library": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "rules_owner",
      "chief_architect",
      "administrator",
      "operator",
    ],
    "GET /standards/:rule": [
      "project_team",
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "rules_owner",
      "chief_architect",
      "administrator",
      "operator",
    ],
    "GET /agents": ["reviewer", "named_architect", "lead_reviewer", "administrator", "operator"],
    "GET /agents/comparison": [
      "reviewer",
      "named_architect",
      "lead_reviewer",
      "administrator",
      "operator",
    ],
    "GET /models": ["administrator", "operator"],
    "PUT /models/choice": ["administrator", "operator"],
    "POST /models/:model/test": ["administrator", "operator"],
    "POST /models/providers/:provider/confirm": ["administrator", "operator"],
    "GET /portfolio": ["named_architect", "lead_reviewer"],
    "GET /portfolio/plans/:id": ["named_architect", "lead_reviewer"],
    "POST /portfolio/plans": ["named_architect", "lead_reviewer"],
    "POST /portfolio/plans/:id/carry-on": ["named_architect", "lead_reviewer"],
    "POST /portfolio/plans/:id/decide": ["named_architect", "lead_reviewer"],
    "GET /models/tests/:id": ["administrator", "operator"],
    "POST /models/tests/:id/stop": ["administrator", "operator"],
    "GET /models/budget": ["administrator", "operator"],
    "PUT /models/budget": ["administrator", "operator"],
    "GET /gate": ["administrator", "operator"],
    "GET /settings/markings": ["administrator", "operator"],
    "PUT /settings/markings": ["administrator", "operator"],
  };

  // About 900 requests, so it gets longer than the rest.
  it("refuses the wrong role on every route there is", async () => {
    await oldArchitect(db);
    const t = setUp();
    const { listed } = workRoutes(t.config, workDeps(t.config, db, null, null, memoryStore()));
    expect(listed.map(({ method, path }) => `${method} ${path}`).sort()).toEqual(
      Object.keys(ALLOWED).sort(),
    );
    for (const [route, allowed] of Object.entries(ALLOWED)) {
      const [method = "", pattern = ""] = route.split(" ");
      const path = pattern.replace(":number", "1").replace(/:\w+/g, "x-1");
      expect((await t.call(null, method, path)).status, `${route}, signed out`).toBe(401);
      for (const role of ROLES) {
        const { status } = await t.call(
          PEOPLE[role],
          method,
          path,
          method === "GET" ? undefined : {},
        );
        if (allowed.includes(role)) expect(status, `${route}, ${role}`).not.toBe(403);
        else expect(status, `${route}, ${role}`).toBe(403);
      }
    }
  }, 60_000);

  it("shows an old architect where a design is, and never what's in it", async () => {
    const t = setUp();
    const chief = await oldArchitect(db);
    await sampleRules(db, ORG);
    const { design, decision } = await draft("p-tom");
    const seen = async () => {
      const { body } = await t.call(chief, "GET", "/designs/progress");
      return (body as unknown as Record<string, unknown>[]).find((each) => each.id === design);
    };
    expect(await seen()).toMatchObject({ name: "Case summaries", sentBack: null });
    expect(Object.keys((await seen()) ?? {}).sort()).toEqual(
      [
        ...["answerIn", "days", "dueOn", "id", "name", "sentBack", "since", "status", "stuck"],
        ...["team", "version", "who"],
      ].sort(),
    );
    // Still not the design itself, nor its draft.
    expect((await t.call(chief, "GET", `/designs/${design}`)).status).toBe(403);
    expect((await t.call(chief, "GET", `/decisions/${decision}`)).status).toBe(404);

    const reasons = "Say who owns the data.";
    const back = { result: "send-back", reasons };
    const path = `/decisions/${decision}/decide`;
    expect((await t.call("p-alex", "POST", path, back)).status).toBe(200);
    expect(await seen()).toMatchObject({
      status: { key: "changes" },
      sentBack: { by: "Alex Reid", reasons },
    });
  });

  it("reads the roles again on every request", async () => {
    const t = setUp();
    expect((await t.call("p-tom", "GET", "/designs")).status).toBe(200);
    await db.query("DELETE FROM person_roles WHERE person_id = 'p-tom'");
    expect((await t.call("p-tom", "GET", "/designs")).status).toBe(401);
    // A token signed for something else isn't a session here.
    const other = { ...WORK, id: "desk" as "work" };
    const token = await signSession("p-alex", other, t.config);
    const response = await t.app.request("/api/work/me", {
      headers: { Cookie: `${WORK.cookie}=${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("shows a project team its own designs, and says another team's isn't there", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    const mine = await t.send("p-tom", { "design.md": WHOLE });
    const theirs = await t.send("p-ana", { "design.md": WHOLE });
    const id = theirs.body.id as string;
    expect((await t.call("p-tom", "GET", "/designs")).body).toMatchObject([{ id: mine.body.id }]);
    expect((await t.call("p-alex", "GET", "/designs")).body).toHaveLength(2);
    const missing = await t.call("p-tom", "GET", "/designs/D-9999");
    expect(missing.status).toBe(404);
    expect(await t.call("p-tom", "GET", `/designs/${id}`)).toEqual(missing);
    expect((await t.send("p-tom", { "design.md": WHOLE }, `/designs/${id}/versions`)).status).toBe(
      404,
    );
    expect((await t.call("p-ana", "GET", `/designs/${id}`)).status).toBe(200);
  });

  it("refuses signing your own design, even to a reviewer", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    await db.query(`INSERT INTO person_roles VALUES ('p-tom', '${ORG}', 'named_architect')`);
    const { decision } = await draft("p-tom", "fixed");
    const body = { result: "approve", reasons: "Looks right." };
    const own = await t.call("p-tom", "POST", `/decisions/${decision}/decide`, body);
    expect(own).toMatchObject({ status: 403, body: { reason: "own-design" } });
    const other = await t.call("p-alex", "POST", `/decisions/${decision}/decide`, body);
    expect(other).toMatchObject({ status: 200, body: { record: { status: "signed" } } });
  });

  it("needs a sign-in from the last ten minutes to sign or accept, and shows drafts only to architects", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    const { decision } = await draft("p-tom");
    expect((await t.call("p-sam", "GET", "/decisions")).body).toEqual([]);
    expect((await t.call("p-sam", "GET", `/decisions/${decision}`)).status).toBe(404);
    expect((await t.call("p-alex", "GET", "/decisions")).body).toHaveLength(1);

    const accept = `/decisions/${decision}/findings/F-01/accept`;
    const until = { reason: "March release.", endsOn: "2099-01-01" };
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 11 * 60_000 });
    const old = `${WORK.cookie}=${await signSession("p-alex", WORK, t.config)}`;
    vi.useRealTimers();
    const late = await t.app.request(`/api/work${accept}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: old },
      body: JSON.stringify(until),
    });
    expect(late.status).toBe(403);
    expect(await late.json()).toMatchObject({ reason: "sign-in-again" });

    const sign = () =>
      t.call("p-alex", "POST", `/decisions/${decision}/decide`, {
        result: "approve",
        reasons: "Fine.",
      });
    expect(await sign()).toMatchObject({ status: 409, body: { reason: "high-open" } });
    expect((await t.call("p-alex", "POST", accept, until)).status).toBe(201);
    expect((await sign()).status).toBe(200);
    expect((await t.call("p-sam", "GET", "/decisions")).body).toHaveLength(1);
    const log = (await t.call("p-sam", "GET", "/audit")).body.entries as { action: string }[];
    expect(log.map((each) => each.action)).toContain("decision.sign");
  });
});

describe("taking in a design", () => {
  it("takes none until the standards are published, and saves nothing", async () => {
    const t = setUp();
    const ready = async () => (await t.call("p-tom", "GET", "/me")).body.setUp;
    expect(await ready()).toBe(false);
    expect(await t.send("p-tom", { "design.md": WHOLE })).toMatchObject({
      status: 409,
      body: { reason: "not-ready", error: expect.stringContaining("being set up") as string },
    });
    // One with a part missing is refused too, so nobody fixes it for nothing.
    expect((await t.send("p-tom", { "flow.mmd": "flowchart LR\n App --> Db" })).status).toBe(409);
    for (const table of ["designs", "limit_counts WHERE name = 'reviews'"]) {
      expect((await db.query(`SELECT 1 FROM ${table}`)).rows).toEqual([]);
    }
    await sampleRules(db, ORG);
    expect(await ready()).toBe(true);
  });

  it("lets one with no AI in it through, and queues its review on the rules in use", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    const sent = await t.send("p-tom", { "design.md": WHOLE });
    expect(sent).toMatchObject({ status: 201, body: { version: 1, review: { status: "queued" } } });
    const seen = await t.call("p-alex", "GET", `/designs/${String(sent.body.id)}`);
    expect(seen.body).toMatchObject({
      aiSystem: false,
      source: { kind: "document", files: ["design.md"] },
      files: [{ name: "design.md" }],
      review: { rules: { source: "example-org/rules", version: 3 }, findings: [] },
    });
  });

  it("sends one with a part missing straight back, with what to add and no review", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    const sent = await t.send("p-tom", { "design.md": WHOLE.replace("## Data", "## Notes") });
    expect(sent.body).toMatchObject({
      missing: ["data"],
      add: ["Data: what data it handles, and how sensitive that is."],
      review: null,
    });
    expect((await db.query("SELECT 1 FROM design_reviews")).rows).toEqual([]);
    const again = await t.send(
      "p-tom",
      { "design.md": WHOLE },
      `/designs/${String(sent.body.id)}/versions`,
    );
    expect(again.body).toMatchObject({ version: 2, missing: [], review: { status: "queued" } });
  });

  it("takes a diagram file, and says what else it needs", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    const sent = await t.send("p-tom", { "flow.mmd": "flowchart LR\n App --> Database" });
    expect(sent.body.missing).toEqual(["summary", "data", "systems"]);
    const seen = await t.call("p-tom", "GET", `/designs/${String(sent.body.id)}`);
    expect(seen.body.source).toMatchObject({ kind: "diagram" });
  });

  it("reads one from a repo, at one commit", async () => {
    const t = setUp();
    await sampleRules(db, ORG);
    const design = { name: "Bookings", aiSystem: false, repo: "example-org/bookings" };
    const sent = await t.call("p-tom", "POST", "/designs", design);
    expect(sent.body).toMatchObject({ missing: [] });
    const seen = await t.call("p-tom", "GET", `/designs/${String(sent.body.id)}`);
    expect(seen.body.source).toEqual({
      kind: "repo",
      repo: "example-org/bookings",
      commit: "c".repeat(40),
      files: ["docs/design.md"],
    });
    const none = await t.call("p-tom", "POST", "/designs", { ...design, repo: "example-org/nope" });
    expect(none.status).toBe(409);
    const bad = await t.call("p-tom", "POST", "/designs", { ...design, path: "../secrets" });
    expect(bad.status).toBe(400);
  });

  it("says why when it can't read what was sent", async () => {
    const t = setUp();
    expect((await t.send("p-tom", {})).body.error).toBe("Add at least one file.");
    expect((await t.send("p-tom", { "photo.png": "x" })).body.error).toMatch(
      /isn't that kind of picture/,
    );
    expect((await t.send("p-tom", { "a.md": "x".repeat(10_100_000) })).status).toBe(413);
    expect((await t.send("p-tom", { "a.md": "x".repeat(400_001) })).body.error).toMatch(
      /pages long/,
    );
  });

  it("stays shut without the demo's sign-in", async () => {
    const config = loadConfig({ ...env, LOCAL_SIGN_IN: "false" });
    const app = createApp(config, db, null, null, memoryStore());
    const signIn = await app.request("/api/work/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ account: "administrator" }),
    });
    expect(signIn.status).toBe(401);
  });
});
