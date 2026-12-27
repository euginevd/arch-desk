import { describe, expect, it } from "vitest";
import { ASKS, costsOf, earlyCheck, KINDS, type Kind } from "./early-check.ts";
import { talkSchema } from "./request-helper.ts";
import type { WorkRequest } from "./requests.ts";
import { sendWaiting } from "./send-emails.ts";
import type { Letter } from "./mail.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";

const NOTHING = { past: [], systems: [], pages: [], rules: [] };
const pathOf = (kind: Kind, answers: Parameters<typeof earlyCheck>[1], words = "A pipe") =>
  earlyCheck({ words, kind }, answers, NOTHING).path;

describe("what was asked before, and the size", () => {
  const words = "A tool that finds weak settings across our cloud accounts";
  const past = (id: string, text: string) => ({
    ...{ id, kind: "tool" as const, by: "Lee", at: "2027-03-01T00:00:00.000Z" },
    ...{ outcome: "not-now" as const, words: text },
  });
  it("shows an earlier request like it, without what it said", () => {
    const known = {
      ...NOTHING,
      past: [
        past("R-0001", "Something to check weak settings in cloud accounts"),
        past("R-0002", "Let customers freeze a lost card, and reopen accounts"),
      ],
    };
    const { duplicates } = earlyCheck({ words, kind: "tool" }, {}, known);
    expect(duplicates).toEqual([
      {
        ...{ id: "R-0001", kind: "tool", by: "Lee", at: "2027-03-01T00:00:00.000Z" },
        ...{ outcome: "not-now", because: ["weak", "settings", "cloud", "accounts"] },
      },
    ]);
  });

  it("sizes it by the cost and who'd rely on it", () => {
    const size = (cost: "under-50k" | "over-500k" | "unknown", reliedOnBy: "team" | "customers") =>
      pathOf("new", { cost, reliedOnBy, data: "none" })?.size;
    expect(size("under-50k", "team")).toBe("small");
    expect(size("unknown", "team")).toBe("medium");
    expect(size("under-50k", "customers")).toBe("large");
    expect(size("over-500k", "team")).toBe("large");
  });
});

describe("the early architecture check, for each kind of request", () => {
  it("asks three questions, and works out the path once they're answered", () => {
    for (const kind of KINDS) {
      expect(ASKS[kind], kind).toHaveLength(3);
      expect(pathOf(kind, { cost: "under-50k" }), kind).toBeNull();
    }
    const small = { cost: "under-50k", reliedOnBy: "team" } as const;
    expect(pathOf("new", { ...small, data: "none" })?.review).toBe("light");
    // An upgrade isn't asked about data, so it doesn't wait for it.
    expect(pathOf("upgrade", { ...small, change: "version" })?.review).toBe("light");
    expect(pathOf("upgrade", { ...small, data: "none" })).toBeNull();
  });

  it("gives an upgrade a full review when it moves, or holds more", () => {
    const small = { cost: "under-50k", reliedOnBy: "team" } as const;
    for (const change of ["data", "place", "unknown"] as const) {
      expect(pathOf("upgrade", { ...small, change })?.review, change).toBe("full");
    }
  });

  it("has a new vendor checked before anything is signed", () => {
    const tool = { cost: "under-50k", data: "none" } as const;
    const who = (vendor: "known" | "new") =>
      pathOf("tool", { ...tool, vendor })?.steps.map((each) => each.who);
    expect(who("new")).toContain("Whoever checks new vendors");
    expect(who("known")).not.toContain("Whoever checks new vendors");
    expect(pathOf("tool", { ...tool, vendor: "new" })?.review).toBe("full");
  });
});

describe("what the desk can make of a request", () => {
  const said = ["We gather evidence by hand for 500 alerts a day", "maybe 200k, my team only"];
  const sponsors = [{ id: "p-ruth" }];
  const talk = {
    ...{ kind: "new", title: "Gathering evidence for alerts takes too long", sponsor: null },
    answers: [{ about: "cost", is: "50k-500k", from: "maybe 200k" }],
    ...{ asks: "data", say: "Got it. What's in the evidence?", worth: null, fits: [] },
  };
  const takes = (change: object) =>
    talkSchema({
      said,
      answers: { reliedOnBy: "team" },
      sponsors,
      found: [{ id: "PAT-1" }],
    }).safeParse({
      ...talk,
      ...change,
    }).success;

  it("keeps an answer only when the person said it", () => {
    expect(takes({})).toBe(true);
    const cost = { about: "cost", is: "50k-500k" };
    expect(takes({ answers: [{ ...cost, from: "about 300k" }] })).toBe(false);
    expect(takes({ answers: [{ ...cost, is: "cheap", from: "maybe 200k" }] })).toBe(false);
    expect(takes({ title: "Save $900 on alerts" })).toBe(false);
    expect(takes({ sponsor: "p-someone" })).toBe(false);
    const worth = { times: 500, per: "day", minutes: 30, hourly: null };
    expect(takes({ worth: { ...worth, from: ["500 alerts a day"] } })).toBe(true);
    expect(takes({ worth: { ...worth, from: ["half an hour each"] } })).toBe(false);
    // Facts for the sponsor hold no number they didn't give.
    expect(takes({ facts: ["500 alerts come in a day"] })).toBe(true);
    expect(takes({ facts: ["900 alerts come in a day"] })).toBe(false);
    // It picks only from what code found.
    expect(takes({ fits: [{ id: "PAT-1", why: "It holds the alerts" }] })).toBe(true);
    expect(takes({ fits: [{ id: "PAT-9", why: "It holds the alerts" }] })).toBe(false);
  });

  it("asks for one thing at a time, until nothing is missing", () => {
    expect(takes({ asks: null })).toBe(false);
    expect(takes({ asks: "cost" })).toBe(false);
    expect(takes({ say: "What's in it? Who reads it?" })).toBe(false);
    const data = { about: "data", is: "unknown", from: "by hand" };
    expect(takes({ answers: [...talk.answers, data], asks: null, say: "It's ready." })).toBe(true);
  });
});

it("works out what a problem costs in a year", () => {
  const costs = costsOf({ times: 500, per: "day", minutes: 30, hourly: 80 });
  expect(costs).toMatchObject({ hoursAYear: 62_500, people: 36.8, dollarsAYear: 5_000_000 });
  expect(costsOf({ times: 1, per: "week", minutes: 60, hourly: null }).dollarsAYear).toBeNull();
});

describe("between whoever asks and their sponsor", () => {
  it("emails each side when it's their turn, and lets others join or its author take it back", async () => {
    const db = await testDb();
    await sampleRules(db, "financial-group");
    const app = workApp(db);
    const letters: Letter[] = [];
    const mail = {
      onlyTo: null,
      send: (letter: Letter) => Promise.resolve(void letters.push(letter)),
    };
    const told = async () => {
      await sendWaiting(db, mail, "https://desk.example.org", () => undefined);
      return letters
        .splice(0)
        .map(({ to, subject }) => `${to.name}: ${subject.split(":")[0] ?? ""}`);
    };
    const words = "Gathering evidence for laundering alerts takes most of our day";
    const post = <T = WorkRequest>(person: string, path: string, body?: unknown) =>
      app.call<T>(person, "POST", `/requests${path}`, body);
    const ask = async (person: string) => {
      const { id } = (await post<{ id: string }>(person, "", { words })).body;
      const answers = { cost: "50k-500k", data: "sensitive", reliedOnBy: "team" };
      await app.call(person, "PUT", `/requests/${id}/answers`, answers);
      return id;
    };
    const id = await ask("p-maeve");
    expect((await post("p-maeve", `/${id}/notes`, { words: "Hello" })).status).toBe(409);
    await post("p-maeve", `/${id}/send`, { sponsor: "p-ruth" });
    expect(await told()).toEqual(["Ruth: For you to back"]);

    // Someone else needs it. Until they join, it isn't theirs to read or write on.
    const other = await ask("p-tom");
    expect((await app.call("p-tom", "GET", `/requests/${id}`)).status).toBe(404);
    expect((await post("p-tom", `/${other}/join`, { request: "R-9999" })).status).toBe(409);
    expect((await post("p-tom", `/${other}/join`, { request: id })).body.joinedTo).toBe(id);
    const theirs = (await app.call<WorkRequest>("p-tom", "GET", `/requests/${id}`)).body;
    expect(theirs).toMatchObject({ words, talk: [], advice: null, joined: ["Sam"] });
    expect((await post("p-tom", `/${id}/notes`, { words: "Me too" })).status).toBe(403);
    expect(await told()).toEqual(["Maeve: Someone else needs this too"]);

    await post("p-ruth", `/${id}/notes`, { words: "How long does each one take?" });
    const open = async () =>
      (await app.call<WorkRequest>("p-maeve", "GET", `/requests/${id}`)).body;
    expect((await open()).asks).toBe("you");
    // It's with Maeve until they answer, and Ruth can still decide.
    const ruths = async () =>
      (await app.call<WorkRequest>("p-ruth", "GET", `/requests/${id}`)).body.waits;
    expect(await ruths()).toBe(false);
    await post("p-maeve", `/${id}/notes`, { words: "About half an hour." });
    expect(await ruths()).toBe(true);
    expect((await open()).asks).toBeNull();
    expect(await told()).toEqual(["Maeve: New message", "Ruth: New message"]);

    const by = { result: "go-ahead", reasons: "It takes most of the team." };
    expect((await post("p-ruth", `/${id}/decide`, by)).status).toBe(200);
    // Casey has every role, so a backed request is in that queue too.
    expect((await told()).sort()).toEqual([
      ...["Bridget: Needs a business case", "Casey: Needs a business case"],
      ...["Maeve: Answered", "Sam: Answered"],
    ]);
    expect((await post("p-maeve", `/${id}/withdraw`)).status).toBe(409);

    const second = await ask("p-maeve");
    await post("p-maeve", `/${second}/send`, { sponsor: "p-ruth" });
    await told();
    expect((await post("p-maeve", `/${second}/withdraw`)).body.status).toBe("withdrawn");
    expect(await told()).toEqual(["Ruth: Withdrawn"]);
    expect((await app.call("p-ruth", "GET", `/requests/${second}`)).status).toBe(404);
    await db.close();
    // About 30 requests, so it gets longer than the rest.
  }, 60_000);
});
