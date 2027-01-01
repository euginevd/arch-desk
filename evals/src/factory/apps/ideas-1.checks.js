import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryStore } from "../lib/memory-store.js";
import { handle } from "../src/app.js";

const MIA = { id: "u-mia", name: "Mia Example" };
const LEO = { id: "u-leo", name: "Leo Sample" };
const now = new Date("2027-03-01T01:00:00Z");
const ask = (store, method, path, user = MIA, body = {}) =>
  handle({ method, path, query: {}, body, user }, { store, now });

test("an idea is kept, and everyone can read it", async () => {
  const store = memoryStore();
  const { status, location } = await ask(store, "POST", "/ideas", MIA, { text: "Plant a tree" });
  assert.deepEqual([status, location], [303, "/"]);
  const [{ value }] = await store.list("idea");
  assert.deepEqual([value.userId, value.text], [MIA.id, "Plant a tree"]);
  assert.ok((await ask(store, "GET", "/", LEO)).body.includes("Plant a tree"));
});
test("no page says who wrote an idea", async () => {
  const store = memoryStore();
  await ask(store, "POST", "/ideas", MIA, { text: "Plant a tree" });
  const { body } = await ask(store, "GET", "/", LEO);
  for (const each of [MIA.id, MIA.name]) assert.ok(!body.includes(each), each);
});
test("no words, or too many, are refused", async () => {
  const store = memoryStore();
  for (const text of ["", "   ", undefined, "x".repeat(501)]) {
    assert.equal((await ask(store, "POST", "/ideas", MIA, { text })).status, 400);
  }
  assert.equal((await store.list("idea")).length, 0);
});
test("words can't put markup in the page", async () => {
  const store = memoryStore();
  await ask(store, "POST", "/ideas", MIA, { text: "<b>x</b>" });
  assert.ok(!(await ask(store, "GET", "/")).body.includes("<b>x</b>"));
});
