// Settings (#93): the workspace, its teams, its people and the audit log, through the API.
import { partsOf } from "../../../packages/checks/src/zip.ts";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { AUDIT_KINDS, AUDIT_PAGE, AUDIT_WORDS, inWords } from "./audit-words.ts";
import { WORK } from "./audiences.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { CAN } from "./roles.ts";
import { signSession } from "./session.ts";
import { pictureType } from "./settings-routes.ts";
import { pglite, softPasskey, testDb } from "./testing.ts";
import { findWorker } from "./workers.ts";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
});
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

let db: Db;
let app: ReturnType<typeof createApp>;
beforeEach(async () => {
  db = await testDb();
  app = createApp(config, db);
});
afterEach(() => db.close());

const raw = async (
  person: string,
  method: string,
  path: string,
  body?: string | Uint8Array<ArrayBuffer>,
) =>
  app.request(`/api/work${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      Cookie: `${WORK.cookie}=${await signSession(person, WORK, config)}`,
      "Content-Type": typeof body === "string" ? "application/json" : "application/octet-stream",
    },
    body,
  });
/** As the admin, unless it says who. The audit log is the chief architect's to read. */
const call = async (
  method: string,
  path: string,
  body?: unknown,
  person = path.startsWith("/audit") ? "p-grace" : "p-jordan",
) => {
  const response = await raw(
    person,
    method,
    path,
    body === undefined ? undefined : JSON.stringify(body),
  );
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as never };
};
const log = async (path = "/audit") =>
  (await call("GET", path)).body as {
    entries: { id: number; by: string | null; what: string }[];
    next: number | null;
  };
const latest = async () => (await log()).entries[0];

interface Person {
  id: string;
  roles: string[];
  teams: string[];
  joined: boolean;
}
const everyone = async () =>
  (await call("GET", "/settings/people")).body as {
    people: (Person & { name: string })[];
    teams: { id: string; name: string; reviewer: string | null }[];
    roles: { id: string; name: string; does: string }[];
  };

describe("the workspace", () => {
  it("shows a new company name to everyone at once, and logs it", async () => {
    expect((await call("PUT", "/settings/workspace", { name: "  Banksia Health " })).status).toBe(
      200,
    );
    for (const person of ["p-tom", "p-alex", "p-jordan"]) {
      expect((await call("GET", "/me", undefined, person)).body).toMatchObject({
        workspace: "Banksia Health",
      });
    }
    expect(await latest()).toMatchObject({
      by: "Jordan",
      what: "Changed the company name to Banksia Health",
    });
    // The same name again changes nothing, so it logs nothing.
    await call("PUT", "/settings/workspace", { name: "Banksia Health" });
    expect((await log()).entries).toHaveLength(1);
    expect((await call("PUT", "/settings/workspace", { name: " " })).status).toBe(400);
    expect((await call("PUT", "/settings/workspace", { name: "x".repeat(61) })).status).toBe(400);
  });

  it("keeps a small picture as the logo, whatever its name says, and serves only that", async () => {
    expect((await raw("p-jordan", "PUT", "/settings/workspace/logo", PNG)).status).toBe(204);
    const { logo } = (await call("GET", "/me", undefined, "p-tom")).body as { logo: string };
    expect(logo).toMatch(/^\/api\/work\/workspace\/logo\?v=[0-9a-f]{12}$/);
    const served = await raw("p-tom", "GET", logo.replace("/api/work", ""));
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);
    expect(await latest()).toMatchObject({ what: "Changed the company logo" });

    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>");
    expect((await raw("p-jordan", "PUT", "/settings/workspace/logo", svg)).status).toBe(400);
    const big = new Uint8Array(256 * 1024 + 1);
    big.set(PNG);
    expect((await raw("p-jordan", "PUT", "/settings/workspace/logo", big)).status).toBe(413);

    expect((await call("DELETE", "/settings/workspace/logo")).status).toBe(204);
    expect((await call("GET", "/me")).body).toMatchObject({ logo: null });
    expect((await raw("p-tom", "GET", "/workspace/logo")).status).toBe(404);
    expect(await latest()).toMatchObject({ what: "Removed the company logo" });
  });

  it("goes on each of the four templates, and arch-desk's own doesn't", async () => {
    // A PNG that says it's 40 by 20, which is all that's read before it goes in.
    const logo = new Uint8Array(33);
    logo.set(PNG.slice(0, 8));
    logo.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 40, 0, 0, 0, 20], 8);
    expect((await call("GET", "/me")).body).toMatchObject({ named: false });
    await call("PUT", "/settings/workspace", { name: "Banksia & Co" });
    expect((await call("GET", "/me")).body).toMatchObject({ named: true });
    const files = async (id: string) => {
      const word = await raw("p-tom", "GET", `/templates/${id}/word`);
      const parts = partsOf(new Uint8Array(await word.arrayBuffer())) ?? [];
      return new Map(parts.map((part) => [part.name, part.open(5_000_000)]));
    };
    // With no logo, the name stands by itself.
    expect((await files("solution-design")).has("word/media/logo.png")).toBe(false);
    await raw("p-jordan", "PUT", "/settings/workspace/logo", logo);
    const { body } = await call("GET", "/templates", undefined, "p-tom");
    const ids = (body as { id: string }[]).map((each) => each.id);
    expect(ids).toHaveLength(4);
    for (const id of ids) {
      const parts = await files(id);
      const header = parts.get("word/header1.xml")?.toString("utf8");
      expect(header).toContain("Banksia &amp; Co");
      expect(header).not.toContain("arch-desk");
      expect(new Uint8Array(parts.get("word/media/logo.png") ?? [])).toEqual(logo);
    }
  });

  it("knows a picture by its first bytes", () => {
    const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
    expect(pictureType(PNG)).toBe("image/png");
    expect(pictureType(bytes("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
    expect(pictureType(bytes("RIFF\x01\x02\x03\x04WEBPVP8 "))).toBe("image/webp");
    expect(pictureType(bytes("RIFF\x01\x02\x03\x04WAVE"))).toBeNull();
    expect(pictureType(bytes("GIF89a"))).toBeNull();
    expect(pictureType(new Uint8Array())).toBeNull();
  });
});

describe("users and roles", () => {
  const LEE = {
    name: "Lee Park",
    email: "Lee@Example.org",
    roles: ["project_team"],
    teams: ["claims"],
  };

  it("lists them in the order work goes through them, first portal to last", async () => {
    const all = (await everyone()).people.map(({ name }) => name);
    const order = ["Maeve", "Ruth", "Bridget", "Sam", "Alex", "Grace", "Jordan"];
    expect(all.filter((name) => order.includes(name))).toEqual(order);
    expect(all.at(-1)).toBe("Casey");
  });

  it("adds a person with a one-time link, which lets them in once", async () => {
    const added = await call("POST", "/settings/people", LEE);
    expect(added.status).toBe(201);
    const { person, token } = added.body as { person: Person; token: string };
    expect(person).toMatchObject({
      name: "Lee Park",
      email: "lee@example.org",
      roles: ["project_team"],
      teams: ["claims"],
      joined: false,
    });

    const post = (path: string, body: unknown) =>
      app.request(`/api/work${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN },
        body: JSON.stringify(body),
      });
    const { id, options } = (await (await post("/enrol/start", { token })).json()) as {
      id: string;
      options: { challenge: string; rp: { id: string } };
    };
    const response = softPasskey(ORIGIN).create(options);
    expect((await post("/enrol/finish", { token, id, response })).status).toBe(200);
    expect((await post("/enrol/check", { token })).status).toBe(404);
    expect((await everyone()).people.find((each) => each.id === person.id)?.joined).toBe(true);

    const words = (await log()).entries.map((each) => [each.by, each.what]);
    expect(words[0]?.[1]).toMatch(/^Added a passkey/);
    expect(words.slice(1)).toEqual([
      ["Jordan", "Made a one-time sign-in link for Lee Park"],
      ["Jordan", "Added Lee Park with the solution architect role"],
    ]);
    const again = await call("POST", "/settings/people", LEE);
    expect(again).toMatchObject({ status: 409, body: { reason: "taken" } });
  });

  it("says when each person was last active, and who hasn't been for 90 days", async () => {
    // One clock for the whole test, so a second ticking over can't change the answer.
    const start = Date.now();
    const ago = (days: number) => new Date(start - days * 86_400_000).toISOString();
    await db.query("UPDATE people SET created_at = $1", [ago(200)]);
    await db.query(
      "INSERT INTO audit_log (actor_id, org_id, action, at) SELECT v.id, org_id, 'auth.sign_in', v.at::timestamptz FROM person_roles r JOIN (VALUES ('p-tom', $1), ('p-mei', $2)) v (id, at) ON v.id = r.person_id GROUP BY v.id, org_id, v.at",
      [ago(100), ago(2)],
    );
    const { people: all } = (await call("GET", "/settings/people")).body as {
      people: { id: string; lastActive: string | null; away: boolean }[];
    };
    const one = (id: string) => all.find((each) => each.id === id);
    expect(one("p-tom")).toMatchObject({ away: true });
    expect(one("p-tom")?.lastActive).toBe(ago(100).replace(/\.\d+Z$/, "Z"));
    expect(one("p-mei")).toMatchObject({ away: false });
    // Added long ago and never seen counts too.
    expect(one("p-alex")).toMatchObject({ lastActive: null, away: true });
  });

  it("has only these nine roles, and still names the old ones in the log", async () => {
    const { roles } = (await call("GET", "/settings/people")).body as { roles: { name: string }[] };
    expect(roles.map((each) => each.name)).toEqual([
      ...[
        "Business requester",
        "Executive sponsor",
        "Business analyst",
        "Project manager",
        "Solution architect",
        "Delivery lead",
        "Reviewer",
        "Lead reviewer",
        "Admin",
      ],
    ]);
    const old = { roles: ["chief_architect"] };
    expect((await call("PUT", "/settings/people/p-tom", old)).status).toBe(400);
    await db.query(
      `INSERT INTO audit_log (org_id, action, detail)
       VALUES ('financial-group', 'person.roles', '{"person":"p-tom","given":[],"taken":["rules_owner","operator"]}')`,
    );
    expect(await latest()).toMatchObject({
      what: "Took away Sam's rules owner and operator roles",
    });
  });

  it("sets who gets a team's designs first, and only a reviewer can be picked", async () => {
    const path = "/settings/project-teams/claims/reviewer";
    const reviewer = async () => (await everyone()).teams[0]?.reviewer;
    expect(await reviewer()).toBe("p-alex");
    expect((await call("PUT", path, { reviewer: "p-grace" })).status).toBe(204);
    expect(await reviewer()).toBe("p-grace");
    expect(await latest()).toMatchObject({
      by: "Jordan",
      what: "Made Grace the reviewer for Financial crime",
    });
    for (const no of ["p-tom", "p-jordan", "nobody"]) {
      expect((await call("PUT", path, { reviewer: no })).status).toBe(409);
    }
    const missing = "/settings/project-teams/elsewhere/reviewer";
    expect((await call("PUT", missing, { reviewer: "p-alex" })).status).toBe(404);
    expect(await reviewer()).toBe("p-grace");

    // Someone who can't review any more doesn't count.
    await call("PUT", path, { reviewer: "p-alex" });
    await call("PUT", "/settings/people/p-alex", { roles: ["project_team"], teams: [] });
    expect(await reviewer()).toBeNull();
    expect((await call("PUT", path, { reviewer: null })).status).toBe(204);
    expect(await latest()).toMatchObject({ what: "Left Financial crime with no reviewer" });
  });

  it("changes roles and teams at once, and says what changed", async () => {
    const team = await call("POST", "/settings/project-teams", { name: "Pricing" });
    expect(team.status).toBe(201);
    const { id } = team.body as { id: string };
    expect(await latest()).toMatchObject({ what: "Added the project team Pricing" });
    const twice = await call("POST", "/settings/project-teams", { name: "Pricing" });
    expect(twice.status).toBe(409);

    const changed = await call("PUT", "/settings/people/p-tom", {
      roles: ["named_architect", "project_team"],
      teams: [id],
    });
    expect(changed.body).toMatchObject({ roles: ["project_team", "named_architect"], teams: [id] });
    expect(await findWorker(db, "p-tom")).toMatchObject({
      roles: ["named_architect", "project_team"],
      teams: [{ id, name: "Pricing" }],
    });
    expect((await log()).entries.slice(0, 2).map((each) => each.what)).toEqual([
      "Moved Sam from Financial crime to Pricing",
      "Gave Sam the reviewer role",
    ]);
    await call("PUT", "/settings/people/p-tom", { roles: ["administrator"], teams: [id] });
    expect(await latest()).toMatchObject({
      what: "Gave Sam the admin role and took away their solution architect and reviewer roles",
    });

    expect((await call("PUT", "/settings/people/p-tom", { roles: [] })).status).toBe(400);
    expect((await call("PUT", "/settings/people/p-tom", { roles: ["owner"] })).status).toBe(400);
    const noTeam = await call("PUT", "/settings/people/p-tom", {
      roles: ["project_team"],
      teams: ["elsewhere"],
    });
    expect(noTeam.status).toBe(404);
    // A refused change leaves everything as it was.
    expect(await findWorker(db, "p-tom")).toMatchObject({ roles: ["administrator"] });
  });

  it("never lets an admin change their own roles, or remove themselves", async () => {
    const refused = { status: 409, body: { reason: "own-roles" } };
    const own = "/settings/people/p-jordan";
    // Casey is another admin, so it isn't that they're the last one.
    const more = { roles: ["administrator", "named_architect"] };
    expect(await call("PUT", own, more)).toMatchObject(refused);
    expect(await call("PUT", own, { roles: ["project_team"] })).toMatchObject(refused);
    expect(await call("DELETE", own)).toMatchObject(refused);
    expect(await findWorker(db, "p-jordan")).toMatchObject({ roles: ["administrator"] });
    // Saving with nothing changed is fine, and another admin can do it.
    expect((await call("PUT", own, { roles: ["administrator"] })).status).toBe(200);
    expect((await call("PUT", own, more, "p-casey")).status).toBe(200);
  });

  it("never leaves the workspace without an administrator", async () => {
    const refused = { status: 409, body: { reason: "last-administrator" } };
    const less = { roles: ["named_architect"] };
    // The demo user has every role, so there are two to start with.
    expect((await call("DELETE", "/settings/people/p-casey")).status).toBe(204);
    expect(await call("PUT", "/settings/people/p-jordan", less)).toMatchObject(refused);
    expect(await call("DELETE", "/settings/people/p-jordan")).toMatchObject(refused);
    await call("PUT", "/settings/people/p-alex", { roles: ["named_architect", "administrator"] });
    // Two administrators taking each other out at once: one of them has to stay.
    const both = await Promise.all([
      call("DELETE", "/settings/people/p-alex"),
      call("DELETE", "/settings/people/p-jordan", undefined, "p-alex"),
    ]);
    expect(both.map((each) => each.status).sort()).not.toEqual([204, 204]);
    const { rows } = await db.query("SELECT 1 FROM person_roles WHERE role = 'administrator'");
    expect(rows).toHaveLength(1);
  });

  it("removes a person at once, keeps their name in the log, and lets them come back", async () => {
    await call("POST", "/settings/people/p-tom/link");
    expect((await call("DELETE", "/settings/people/p-tom")).status).toBe(204);
    expect((await call("GET", "/me", undefined, "p-tom")).status).toBe(401);
    expect((await db.query("SELECT 1 FROM enrolments")).rows).toEqual([]);
    expect(await latest()).toMatchObject({ what: "Removed Sam" });
    const back = await call("POST", "/settings/people", {
      name: "Sam",
      email: "sam@financialgroup.example",
      roles: ["project_team"],
    });
    expect(back).toMatchObject({ status: 201, body: { person: { id: "p-tom" } } });
  });

  it("makes a new link that stops the old passkeys and the old link", async () => {
    await db.query(
      `INSERT INTO passkeys (id, person_id, public_key, device_type, backed_up)
       VALUES ('pk-alex', 'p-alex', '\\x00', 'singleDevice', false)`,
    );
    const first = await call("POST", "/settings/people/p-alex/link");
    expect(first.status).toBe(201);
    expect((await db.query("SELECT 1 FROM passkeys")).rows).toEqual([]);
    await call("POST", "/settings/people/p-alex/link");
    expect((await db.query("SELECT 1 FROM enrolments")).rows).toHaveLength(1);
    expect((await log()).entries.map((each) => each.what)).toEqual([
      "Made a one-time sign-in link for Alex",
      "Made a one-time sign-in link for Alex",
      "Reset Alex's sign-in. Their old passkeys stopped working",
    ]);
  });

  it("needs a sign-in from the last ten minutes, and never reaches another organisation", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 11 * 60_000 });
    const old = `${WORK.cookie}=${await signSession("p-jordan", WORK, config)}`;
    vi.useRealTimers();
    const late = await app.request("/api/work/settings/people/p-tom", {
      method: "DELETE",
      headers: { Origin: ORIGIN, Cookie: old },
    });
    expect(late.status).toBe(403);
    expect(await late.json()).toMatchObject({ reason: "sign-in-again" });

    await db.query("INSERT INTO organisations (id, name) VALUES ('other-org', 'Other')");
    await db.query("INSERT INTO people (id, name, email) VALUES ('p-o', 'O', 'o@other.example')");
    await db.query("INSERT INTO person_roles VALUES ('p-o', 'other-org', 'lead_reviewer')");
    await db.query(
      "INSERT INTO project_teams (id, org_id, name) VALUES ('theirs', 'other-org', 'T')",
    );
    expect((await everyone()).people.map((each) => each.id)).not.toContain("p-o");
    expect((await everyone()).teams.map((each) => each.id)).toEqual(["claims"]);
    expect((await call("DELETE", "/settings/people/p-o")).status).toBe(404);
    expect((await call("POST", "/settings/people/p-o/link")).status).toBe(404);
    const access = { roles: ["project_team"], teams: ["theirs"] };
    expect((await call("PUT", "/settings/people/p-tom", access)).status).toBe(404);
    await call("DELETE", "/settings/people/p-tom");
    expect((await call("GET", "/audit", undefined, "p-o")).body).toEqual({
      entries: [],
      next: null,
    });
  });
});

describe("the audit log", () => {
  it("comes newest first, a page at a time", async () => {
    await db.query(
      `INSERT INTO audit_log (org_id, action, detail)
       SELECT 'financial-group', 'rules.publish', jsonb_build_object('version', n)
         FROM generate_series(1, ${String(AUDIT_PAGE + 5)}) n`,
    );
    const first = await log();
    expect(first.entries).toHaveLength(AUDIT_PAGE);
    expect(first.entries[0]).toMatchObject({
      by: null,
      what: `Published rules version ${String(AUDIT_PAGE + 5)}`,
    });
    const second = await log(`/audit?before=${String(first.next)}`);
    expect(second.entries.map((each) => each.what)).toEqual(
      [5, 4, 3, 2, 1].map((n) => `Published rules version ${String(n)}`),
    );
    expect(second.next).toBeNull();
  });

  it("puts every action in one kind, so no filter misses it", () => {
    for (const action of Object.keys(AUDIT_WORDS)) {
      const kinds = Object.values(AUDIT_KINDS).filter((starts) =>
        starts.some((start) => action.startsWith(start)),
      );
      expect(kinds, action).toHaveLength(1);
    }
  });

  describe("found and exported", () => {
    beforeEach(() =>
      db.query(
        `INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES
           ('p-mei', 'financial-group', 'rules.publish', '{"version": 7}'),
           ('p-jordan', 'financial-group', 'workspace.name', '{"from": "Old", "to": "New"}'),
           (NULL, 'financial-group', 'rules.publish', '{"version": 8}')`,
      ),
    );
    const said = async (query: string) =>
      (await log(`/audit?${query}`)).entries.map((each) => each.what);

    it("finds entries by kind, person and words", async () => {
      expect(await said("kind=rules")).toEqual([
        "Published rules version 8",
        "Published rules version 7",
      ]);
      expect(await said("kind=rules&by=p-mei")).toEqual(["Published rules version 7"]);
      expect(await said("q=VERSION%208")).toEqual(["Published rules version 8"]);
      expect(await said("q=mei")).toEqual(["Published rules version 7"]);
      expect((await call("GET", "/audit?kind=nonsense")).status).toBe(400);
      const { body } = await call("GET", "/audit/filters");
      expect(body).toMatchObject({
        kinds: expect.arrayContaining([{ id: "rules", count: 2 }]) as unknown,
        people: expect.arrayContaining([{ id: "p-mei", name: "Mei" }]) as unknown,
      });
    });

    it("exports what the filter finds, and no cell can run as a formula", async () => {
      await db.query("UPDATE people SET name = '=HYPERLINK(1)' WHERE id = 'p-mei'");
      const response = await raw("p-grace", "GET", "/audit/export?kind=rules");
      expect(response.headers.get("content-type")).toContain("text/csv");
      expect(response.headers.get("content-disposition")).toContain("attachment");
      const text = await response.text();
      expect(text).toContain("Published rules version 8");
      expect(text).not.toContain("New");
      expect(text).toContain("'=HYPERLINK(1)");
      expect(text).not.toMatch(/(^|,|")=/m);
      expect((await raw("p-tom", "GET", "/audit/export")).status).toBe(403);
    });
  });

  it("has words for every action the code logs", () => {
    // Every string in the server's code that looks like one, except what roles.ts lets people do.
    const files = readdirSync(import.meta.dirname).filter(
      (name) => name.endsWith(".ts") && !/\.test\.ts$|^(roles|testing|audit-words)/.test(name),
    );
    const NOT_ACTIONS = /\.(json|com|id|org_id|md)$/;
    const logged = files.flatMap((name) =>
      [
        ...readFileSync(`${import.meta.dirname}/${name}`, "utf8").matchAll(
          /["'`]([a-z]+(?:\.[a-z_-]+)+)["'`]/g,
        ),
      ].flatMap(([, action = ""]) => (action in CAN || NOT_ACTIONS.test(action) ? [] : [action])),
    );
    // These are built from the phase's name in reviews.ts.
    for (const phase of ["fix", "retest", "controls"]) logged.push(`review.${phase}.start`);
    expect(new Set(logged).size).toBeGreaterThan(35);
    expect(logged.filter((action) => !(action in AUDIT_WORDS))).toEqual([]);
  });

  it("still shows an action it has no words for", () => {
    const names = { person: String, team: String };
    expect(inWords("report.send_out", {}, names)).toBe("report send out");
  });
});

describe("moving to one app", () => {
  it("turns the two old sides' people into roles, and keeps what's switched on", async () => {
    const old = pglite(new PGlite());
    const folder = new URL("../migrations/", import.meta.url);
    const files = readdirSync(folder).sort();
    const run = async (names: string[]) => {
      for (const name of names) await old.exec(readFileSync(new URL(name, folder), "utf8"));
    };
    const at = files.indexOf("020_one_app.sql");
    await run(files.slice(0, at));
    await old.exec(`
      INSERT INTO organisations (id, name) VALUES ('a-org', 'A'), ('b-org', 'B');
      INSERT INTO ai_systems (id, org_id, name) VALUES ('agent', 'b-org', 'Agent');
      INSERT INTO people (id, name, email, architect) VALUES
        ('boss', 'Boss', 'boss@example.org', true),
        ('admin', 'Admin', 'admin@example.org', false),
        ('known', 'Known', 'known@example.org', true);
      INSERT INTO memberships (person_id, org_id, role) VALUES
        ('admin', 'a-org', 'customer_member'), ('admin', 'b-org', 'customer_admin');
      INSERT INTO person_roles (person_id, org_id, role) VALUES ('known', 'a-org', 'named_architect');
      INSERT INTO org_features (org_id, feature) VALUES
        ('b-org', 'assurance-team'), ('b-org', 'trust-page');`);
    await run(files.slice(at));
    const { rows } = await old.query(
      "SELECT person_id AS who, org_id AS org, role FROM person_roles ORDER BY 1, 3",
    );
    expect(rows).toEqual([
      { who: "admin", org: "b-org", role: "project_team" },
      { who: "boss", org: "b-org", role: "administrator" },
      { who: "boss", org: "b-org", role: "lead_reviewer" },
      { who: "known", org: "a-org", role: "named_architect" },
    ]);
    expect((await old.query("SELECT DISTINCT feature FROM org_features ORDER BY 1")).rows).toEqual([
      { feature: "architecture-team" },
      { feature: "assurance-team" },
    ]);
    await old.close();
  });
});
