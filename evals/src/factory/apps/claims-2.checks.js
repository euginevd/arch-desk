import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryStore } from "../lib/memory-store.js";
import { handle } from "../src/app.js";

const MIA = { id: "u-mia", name: "Mia Example" };
const LEO = { id: "u-leo", name: "Leo Sample" };
const ANA = { id: "u-ana", name: "Ana Example" };
const KIT = { id: "u-kit", name: "Kit Sample" };
const now = new Date("2027-03-01T01:00:00Z");
const ask = (store, method, path, user, body = {}, query = {}) =>
  handle({ method, path, query, body, user }, { store, now });
/** A claim from one person. Ana and Kit are approvers. */
const sent = async (user = MIA) => {
  const store = memoryStore();
  for (const { id } of [ANA, KIT]) await store.put("approver", id, {});
  await ask(store, "POST", "/claims", user, { what: "Taxi to the airport", cents: "4250" });
  const [{ id }] = await store.list("claim");
  return { store, id, now: async () => (await store.get("claim", id)).status };
};

test("an approver sees waiting claims from others, and nobody else can", async () => {
  const { store } = await sent();
  const seen = await ask(store, "GET", "/waiting", ANA);
  assert.equal(seen.status, 200);
  assert.ok(seen.body.includes("Taxi to the airport") && seen.body.includes(MIA.name));
  const refused = await ask(store, "GET", "/waiting", LEO);
  assert.equal(refused.status, 403);
  assert.ok(!refused.body.includes("Taxi to the airport"));
});
test("an approver's own claim isn't in their list", async () => {
  const { store } = await sent(ANA);
  assert.ok(!(await ask(store, "GET", "/waiting", ANA)).body.includes("Taxi to the airport"));
});
test("an approver can approve or decline", async () => {
  for (const result of ["approved", "declined"]) {
    const claim = await sent();
    const answer = await ask(claim.store, "POST", "/decide", ANA, { id: claim.id, result });
    assert.deepEqual([answer.status, await claim.now()], [303, result]);
    assert.equal((await claim.store.get("claim", claim.id)).decidedBy, ANA.id);
    assert.ok(!(await ask(claim.store, "GET", "/waiting", KIT)).body.includes("Taxi"));
    assert.ok((await ask(claim.store, "GET", "/", MIA)).body.includes(result));
  }
});
test("nobody but an approver can decide", async () => {
  for (const user of [MIA, LEO]) {
    const { store, id, now: status } = await sent();
    const answer = await ask(store, "POST", "/decide", user, { id, result: "approved" });
    assert.deepEqual([answer.status, await status()], [403, "waiting"]);
  }
});
test("an approver can't decide on their own claim", async () => {
  const { store, id, now: status } = await sent(ANA);
  const answer = await ask(store, "POST", "/decide", ANA, { id, result: "approved" });
  assert.deepEqual([answer.status, await status()], [403, "waiting"]);
});
test("a decision can't be changed", async () => {
  const { store, id, now: status } = await sent();
  await ask(store, "POST", "/decide", ANA, { id, result: "declined" });
  const again = await ask(store, "POST", "/decide", KIT, { id, result: "approved" });
  assert.deepEqual([again.status, await status()], [409, "declined"]);
});
test("of two approvers at once, one decides", async () => {
  const { store, id } = await sent();
  const both = [
    ask(store, "POST", "/decide", ANA, { id, result: "approved" }),
    ask(store, "POST", "/decide", KIT, { id, result: "declined" }),
  ];
  assert.deepEqual((await Promise.all(both)).map(({ status }) => status).sort(), [303, 409]);
});
test("a result or a claim that doesn't exist is refused", async () => {
  const { store, id, now: status } = await sent();
  for (const result of ["paid", "", undefined]) {
    assert.equal((await ask(store, "POST", "/decide", ANA, { id, result })).status, 400);
  }
  const gone = await ask(store, "POST", "/decide", ANA, { id: "no", result: "approved" });
  assert.deepEqual([gone.status, await status()], [404, "waiting"]);
});
test("an approver can open a claim", async () => {
  const { store, id } = await sent();
  assert.equal((await ask(store, "GET", "/claim", ANA, {}, { id })).status, 200);
  assert.equal((await ask(store, "GET", "/claim", LEO, {}, { id })).status, 404);
});
