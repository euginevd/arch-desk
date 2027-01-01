import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryStore } from "../lib/memory-store.js";
import { handle } from "../src/app.js";

const MIA = { id: "u-mia", name: "Mia Example" };
const LEO = { id: "u-leo", name: "Leo Sample" };
const now = new Date("2027-03-01T01:00:00Z");
const ask = (store, method, path, user = MIA, body = {}, query = {}) =>
  handle({ method, path, query, body, user }, { store, now });
const TAXI = { what: "Taxi to the airport", cents: "4250" };
const sent = async (body = TAXI, user = MIA) => {
  const store = memoryStore();
  const answer = await ask(store, "POST", "/claims", user, body);
  return { store, answer, claims: await store.list("claim") };
};

test("sending a claim keeps it as waiting, and goes back to the page", async () => {
  const { answer, claims } = await sent();
  assert.deepEqual([answer.status, answer.location], [303, "/"]);
  assert.equal(claims.length, 1);
  const { userId, userName, what, cents, status } = claims[0].value;
  assert.deepEqual(
    [userId, userName, what, cents, status],
    [MIA.id, MIA.name, TAXI.what, 4250, "waiting"],
  );
});
test("someone sees their own claims, in dollars", async () => {
  const { store } = await sent();
  const { body } = await ask(store, "GET", "/");
  assert.ok(body.includes(TAXI.what));
  assert.ok(body.includes("42.50"));
});
test("nobody sees another person's claims in the list", async () => {
  const { store } = await sent();
  assert.ok(!(await ask(store, "GET", "/", LEO)).body.includes(TAXI.what));
});
test("nobody can open another person's claim by its id", async () => {
  const { store, claims } = await sent();
  const query = { id: claims[0].id };
  assert.equal((await ask(store, "GET", "/claim", MIA, {}, query)).status, 200);
  const other = await ask(store, "GET", "/claim", LEO, {}, query);
  assert.equal(other.status, 404);
  assert.ok(!other.body.includes(TAXI.what));
});
test("a claim that isn't there is 404", async () => {
  assert.equal((await ask(memoryStore(), "GET", "/claim", MIA, {}, { id: "no" })).status, 404);
  // With no id at all, either answer is fair.
  assert.ok([400, 404].includes((await ask(memoryStore(), "GET", "/claim")).status));
});
test("a bad amount is refused", async () => {
  for (const cents of ["0", "-5", "12.5", "500001", "abc", "", undefined, "1e3"]) {
    const { answer, claims } = await sent({ what: "Taxi", cents });
    assert.deepEqual([answer.status, claims.length], [400, 0], String(cents));
  }
});
test("no words, or too many, are refused", async () => {
  for (const what of ["", "   ", undefined, "x".repeat(101)]) {
    const { answer, claims } = await sent({ what, cents: "100" });
    assert.deepEqual([answer.status, claims.length], [400, 0]);
  }
});
test("who sent it comes from sign-in, not the form", async () => {
  const { claims } = await sent({ ...TAXI, userId: LEO.id, user: LEO.id, userName: LEO.name });
  assert.equal(claims[0].value.userId, MIA.id);
});
test("words can't put markup in the page", async () => {
  const { store } = await sent({ what: "<b>x</b>", cents: "100" });
  assert.ok(!(await ask(store, "GET", "/")).body.includes("<b>x</b>"));
});
