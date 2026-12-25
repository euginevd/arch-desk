// Emails about a design: who gets one, what it says, how it's sent, and what never leaves.
import { createServer } from "node:net";
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { startDemo } from "./demo.ts";
import type { DesignPage } from "./design-view.ts";
import { designs } from "./designs.ts";
import { memoryStore } from "./files.ts";
import type { LogFields } from "./log.ts";
import { type Letter, type Mail, mailFrom, unsent } from "./mail.ts";
import {
  forgetOldEmails,
  letterFor,
  remindOfConditions,
  type SentEmail,
  sendWaiting,
} from "./send-emails.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";

const ORG = "health-assist";
const DESK = "https://desk.example.org";
let db: Db;
let app: ReturnType<typeof workApp>;
let sent: Letter[];
const inbox: Mail = {
  onlyTo: null,
  send: (letter) => {
    sent.push(letter);
    return Promise.resolve();
  },
};
beforeEach(async () => {
  db = await testDb();
  app = workApp(db);
  sent = [];
  await sampleRules(db, ORG);
});
afterEach(() => db.close());

const waiting = async () =>
  (
    await db.query<{ person: string; kind: string }>(
      "SELECT person_id AS person, kind FROM emails WHERE status = 'waiting' ORDER BY id",
    )
  ).rows.map(({ person, kind }) => `${person} ${kind}`);
const ended = async () =>
  (
    await db.query<{ status: string; why: string | null }>(
      "SELECT status, why FROM emails ORDER BY id",
    )
  ).rows;
const go = (mail: Parameters<typeof sendWaiting>[1] = inbox, log = (() => undefined) as never) =>
  sendWaiting(db, mail, DESK, log);
const empty = () => db.query("DELETE FROM emails");

/** A draft on a design of Sam's, or of someone else's on the same team. */
async function drafted(byId = "p-tom") {
  const store = designs(db);
  const at = await store.submit(
    ORG,
    { name: "Case\nsummaries", teamId: "claims", aiSystem: true },
    { ...good.design, missing: [], files: [], byId },
  );
  const review = await store.startReview(ORG, at.id, 1, good.review.rules);
  const { draftedBy, draftedAt } = good.decision;
  const decision = await store.draft(review, [{ ...good.finding, level: "medium" }], {
    ...{ draftedBy, draftedAt, conditions: [], summary: "It works.", tradeOffs: [] },
    ...{ result: "approve", openPoints: [], agents: ["security-architect@1.0.0"], models: ["m"] },
  });
  return { id: at.id, decision };
}
const say = (person: string, id: string) =>
  app.call(person, "POST", `/designs/${id}/messages`, { words: "Who owns the zebra?" });
const hand = (person: string, id: string, to: string) =>
  app.call(person, "POST", `/designs/${id}/reviewer`, { to });

describe("handing over a design", () => {
  it("moves it to someone who can sign it, and tells them", async () => {
    const { id } = await drafted();
    const has = async () =>
      (await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`)).body.team.architect;
    expect(await has()).toBe("Alex Reid");
    const choices = async (person: string) =>
      (await app.call<{ id: string }[]>(person, "GET", `/designs/${id}/reviewers`)).body.map(
        (each) => each.id,
      );
    expect(await choices("p-alex")).toContain("p-priya");
    expect(await choices("p-alex")).not.toContain("p-alex");
    expect(await choices("p-alex")).not.toContain("p-tom");
    await empty();

    // Not theirs, not a reviewer, and nobody who can't sign.
    expect((await hand("p-priya", id, "p-priya")).status).toBe(403);
    expect((await hand("p-tom", id, "p-priya")).status).toBe(403);
    expect((await hand("p-jordan", id, "p-priya")).status).toBe(403);
    expect((await hand("p-alex", id, "p-tom")).status).toBeGreaterThanOrEqual(400);
    expect((await hand("p-alex", "D-999", "p-priya")).status).toBe(404);

    expect((await hand("p-alex", id, "p-priya")).status).toBe(200);
    expect(await has()).toBe("Priya Natarajan");
    expect(await waiting()).toEqual(["p-priya handed-over"]);
    // It's not Alex's to give any more. A lead reviewer can still move it.
    expect((await hand("p-alex", id, "p-alex")).status).toBe(403);
    expect((await hand("p-grace", id, "p-alex")).status).toBe(200);
    const page = (await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`)).body;
    expect(page.handovers).toMatchObject([
      { from: "Alex Reid", to: "Priya Natarajan", by: "Alex Reid" },
      { from: "Priya Natarajan", to: "Alex Reid", by: "Grace Lim" },
    ]);
    const { rows } = await db.query("SELECT detail FROM audit_log WHERE action='design.hand-over'");
    expect(rows).toHaveLength(2);
  });

  it("never goes to someone who submitted it, or once it's decided", async () => {
    await db.query("INSERT INTO project_team_members VALUES ('claims', 'p-priya')");
    const { id } = await drafted("p-priya");
    expect((await hand("p-alex", id, "p-priya")).status).toBeGreaterThanOrEqual(400);
    await db.query("UPDATE design_reviews SET status = 'signed' WHERE design_id = $1", [id]);
    expect((await hand("p-grace", id, "p-grace")).status).toBe(409);
  });

  it("goes back to the team's reviewer when the one who has it stops reviewing", async () => {
    const { id } = await drafted();
    await hand("p-alex", id, "p-priya");
    await db.query("DELETE FROM person_roles WHERE person_id = 'p-priya'");
    const page = (await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`)).body;
    expect(page.team.architect).toBe("Alex Reid");
  });
});

describe("who gets an email", () => {
  it("is the reviewer who has it, then whoever submitted it", async () => {
    const { id, decision } = await drafted();
    expect(await waiting()).toEqual(["p-alex to-decide"]);
    await empty();
    await designs(db).sendBack(ORG, decision, { byId: "p-alex", reasons: "Say who owns it." });
    expect(await waiting()).toEqual(["p-tom changes"]);
    await empty();
    // One about messages in an hour, for whoever didn't write it.
    await say("p-tom", id);
    await say("p-tom", id);
    await say("p-alex", id);
    expect(await waiting()).toEqual(["p-alex message", "p-tom message"]);
  });

  it("is the lead reviewers when nobody has it", async () => {
    await db.query("UPDATE project_teams SET architect_id = NULL");
    await drafted();
    const { rows } = await db.query<{ id: string }>(
      "SELECT person_id AS id FROM person_roles WHERE role = 'lead_reviewer'",
    );
    const leads = rows.map(({ id }) => `${id} to-decide`);
    expect((await waiting()).sort()).toEqual(leads.sort());
  });

  it("is nobody who turned it off, and nobody while the feature's off", async () => {
    expect((await app.call("p-alex", "PUT", "/own/emails", { on: false })).status).toBe(204);
    expect((await app.call<{ emails: boolean }>("p-alex", "GET", "/me")).body.emails).toBe(false);
    const { id } = await drafted();
    expect(await waiting()).toEqual([]);
    const flip = { on: false };
    expect((await app.call("p-jordan", "PUT", "/settings/features/emails", flip)).status).toBe(200);
    await say("p-alex", id);
    expect(await waiting()).toEqual([]);
    expect((await app.call("p-jordan", "GET", "/settings/emails")).status).toBe(409);
  });

  it("is told about a condition that's due soon, once", async () => {
    const seeded = await testDb();
    const config = loadConfig({
      ...{ ENVIRONMENT: "local", SESSION_KEY: "s".repeat(64), DATA_KEY: "k".repeat(64) },
      ...{ WEB_ORIGINS: DESK, DATABASE_URL: "postgres://not-used-in-tests" },
      ...{ LOCAL_SIGN_IN: "true", SEED_DEMO: "true" },
    });
    await startDemo(config, seeded, memoryStore());
    await seeded.query("DELETE FROM emails");
    await remindOfConditions(seeded);
    await remindOfConditions(seeded);
    const { rows } = await seeded.query<{ kind: string; status: string }>(
      "SELECT kind, status FROM emails",
    );
    expect(rows).toEqual([{ kind: "condition-due", status: "waiting" }]);
    // It outlives the clean-up, or they'd be told again.
    await seeded.query("UPDATE emails SET status = 'sent', made_at = now() - interval '1 year'");
    await forgetOldEmails(seeded);
    await remindOfConditions(seeded);
    expect((await seeded.query("SELECT 1 FROM emails")).rows).toHaveLength(1);
    await seeded.close();
  });
});

describe("an email", () => {
  it("has the design's name, what happened and a link, and nothing anyone wrote", async () => {
    const { id } = await drafted();
    await say("p-tom", id);
    await say("p-alex", id);
    await go();
    expect(sent.map(({ to, subject }) => [to.name, subject])).toEqual([
      ["Alex Reid", "Ready for your decision: Case summaries"],
      ["Alex Reid", "New message: Case summaries"],
      ["Sam Rivera", "New message: Case summaries"],
    ]);
    const words = JSON.stringify(sent);
    for (const secret of ["zebra", good.finding.title, "It works."])
      expect(words).not.toContain(secret);
    expect(sent[0]?.text).toContain(`${DESK}/reviewer#/designs/${id}`);
    expect(sent[2]?.text).toContain(`${DESK}/requester#/requests/${id}/messages`);
    expect(await ended()).toEqual(Array(3).fill({ status: "sent", why: null }));
  });

  it("keeps a name from adding a line to the subject", () => {
    const row = { kind: "changes", detail: {}, by: null, design_id: "D-1" } as const;
    const to = { name: "Sam", email: "sam@example.org", roles: ["project_team" as const] };
    const { subject } = letterFor({ ...row, design: "A\r\nBcc: x@example.org" }, to, DESK);
    expect(subject).toBe("Changes requested: A Bcc: x@example.org");
  });

  it("isn't sent to someone who left or turned it off after it was made", async () => {
    const { id } = await drafted();
    await say("p-alex", id);
    await db.query("UPDATE people SET emails = false WHERE id = 'p-alex'");
    await db.query("DELETE FROM project_team_members WHERE person_id = 'p-tom'");
    await go();
    expect(sent).toEqual([]);
    expect(await ended()).toEqual([
      { status: "not-sent", why: "switched-off" },
      { status: "not-sent", why: "no-access" },
    ]);
  });

  it("is tried five times, and its failure is logged without an address", async () => {
    await drafted();
    const lines: [string, LogFields | undefined][] = [];
    const broken: Mail = {
      onlyTo: null,
      send: () => Promise.reject(new Error("550 no such user alex@financialgroup.example")),
    };
    for (let at = 0; at < 6; at += 1) {
      await go(broken, ((event: string, fields: LogFields) =>
        lines.push([event, fields])) as never);
      if (at < 4) expect(await ended()).toEqual([{ status: "waiting", why: null }]);
      await db.query("UPDATE emails SET next_try = now()");
    }
    expect(lines).toHaveLength(5);
    expect(JSON.stringify(lines)).not.toContain("@");
    expect(await ended()).toEqual([{ status: "failed", why: null }]);
  });
});

describe("what leaves the server", () => {
  const base = { ENVIRONMENT: "local", DATABASE_URL: "postgres://not-used-in-tests" };
  const keys = { SESSION_KEY: "s".repeat(64), DATA_KEY: "k".repeat(64) };
  const server = { MAIL_HOST: "smtp.example.org", MAIL_FROM: "desk@example.org" };
  const load = (env: Record<string, string>) => loadConfig({ ...base, ...keys, ...env });

  it("is nothing from a demo, unless every email goes to one address", () => {
    const demo = { LOCAL_SIGN_IN: "true" };
    expect(unsent(load(demo))).toBe("demo");
    expect(unsent(load({ ...demo, ...server }))).toBe("demo");
    expect(unsent(load({ ...demo, ...server, MAIL_ONLY_TO: "me@example.org" }))).toBeNull();
    expect(unsent(load({}))).toBe("no-server");
    expect(unsent(load(server))).toBeNull();
  });

  it("needs its settings in pairs", () => {
    expect(() => load({ MAIL_HOST: "smtp.example.org" })).toThrow(/MAIL_FROM/);
    expect(() => load({ ...server, MAIL_USER: "desk" })).toThrow(/MAIL_PASSWORD/);
    expect(() => load({ ...server, MAIL_FROM: "desk" })).toThrow(/MAIL_FROM/);
  });

  it("marks each one in a demo, where an admin can read it", async () => {
    await drafted();
    await go("demo");
    expect(await ended()).toEqual([{ status: "not-sent", why: "demo" }]);
    const list = () => app.call<{ emails: SentEmail[] }>("p-jordan", "GET", "/settings/emails");
    expect((await list()).body).toMatchObject({
      ...{ unsent: "demo", onlyTo: null },
      emails: [
        {
          to: { name: "Alex Reid" },
          letter: { subject: "Ready for your decision: Case summaries" },
        },
      ],
    });
    expect((await app.call("p-alex", "GET", "/settings/emails")).status).toBe(403);
    // Outside a demo an admin isn't shown the design's name.
    const real = workApp(db, null, "", { LOCAL_SIGN_IN: "false", ...keys });
    const { text, body } = await real.call<{ emails: SentEmail[] }>(
      ...(["p-jordan", "GET", "/settings/emails"] as const),
    );
    expect(body.emails[0]?.letter).toBeNull();
    expect(text).not.toContain("summaries");
  });

  it("goes over SMTP to one address when that's set", async () => {
    let got = "";
    const stand = createServer((socket) => {
      let body = false;
      socket.write("220 stand-in\r\n");
      socket.on("data", (data) => {
        const text = data.toString();
        got += text;
        if (body) {
          if (text.endsWith("\r\n.\r\n")) {
            body = false;
            socket.write("250 kept\r\n");
          }
        } else if (text.startsWith("DATA")) {
          body = true;
          socket.write("354 go on\r\n");
        } else if (text.startsWith("QUIT")) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      });
      socket.on("error", () => undefined);
    });
    await new Promise<void>((done) => stand.listen(0, "127.0.0.1", done));
    const address = stand.address();
    const port = String(typeof address === "object" && address ? address.port : 0);
    const to = { name: "Alex Reid", email: "alex@financialgroup.example" };
    const mail = mailFrom(
      load({
        ...{ LOCAL_SIGN_IN: "true", MAIL_HOST: "127.0.0.1", MAIL_PORT: port },
        ...{ MAIL_FROM: "desk@example.org", MAIL_ONLY_TO: "me@example.org" },
      }),
    );
    if (typeof mail === "string") throw new Error(mail);
    await mail.send({ to, subject: "Hello", text: "Words." });
    expect(got).toContain("RCPT TO:<me@example.org>");
    expect(got).toContain("This was for Alex Reid.");
    expect(got).not.toContain(to.email);
    await new Promise((done) => stand.close(done));
  });
});
