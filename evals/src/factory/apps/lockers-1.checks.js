import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryStore } from "../lib/memory-store.js";
import { handle } from "../src/app.js";

const MIA = { id: "u-mia", name: "Mia Example" };
const LEO = { id: "u-leo", name: "Leo Sample" };
const now = new Date("2027-03-01T01:00:00Z");
const ask = (store, method, path, user = MIA, body = {}) =>
  handle({ method, path, query: {}, body, user }, { store, now });

test("the page shows all 12 lockers", async () => {
  const { status, body } = await ask(memoryStore(), "GET", "/");
  assert.equal(status, 200);
  for (let n = 1; n <= 12; n += 1) assert.match(body, new RegExp(`\\b${n}\\b`));
});
test("taking a free locker keeps who has it, and goes back to the page", async () => {
  const store = memoryStore();
  const { status, location } = await ask(store, "POST", "/take", MIA, { locker: "3" });
  assert.deepEqual([status, location], [303, "/"]);
  const kept = await store.get("locker", "3");
  assert.deepEqual([kept.userId, kept.userName], [MIA.id, MIA.name]);
});
test("a taken locker shows its holder's name", async () => {
  const store = memoryStore();
  await ask(store, "POST", "/take", MIA, { locker: "3" });
  assert.ok((await ask(store, "GET", "/", LEO)).body.includes(MIA.name));
});
test("a taken locker can't be taken again", async () => {
  const store = memoryStore();
  await ask(store, "POST", "/take", MIA, { locker: "3" });
  assert.equal((await ask(store, "POST", "/take", LEO, { locker: "3" })).status, 409);
  assert.equal((await store.get("locker", "3")).userId, MIA.id);
});
test("of two people at once, one gets it", async () => {
  const store = memoryStore();
  const both = [MIA, LEO].map((user) => ask(store, "POST", "/take", user, { locker: "5" }));
  assert.deepEqual((await Promise.all(both)).map(({ status }) => status).sort(), [303, 409]);
});
test("a locker that doesn't exist is refused", async () => {
  const store = memoryStore();
  for (const locker of ["0", "13", "-1", "1.5", "abc", "", undefined]) {
    assert.equal((await ask(store, "POST", "/take", MIA, { locker })).status, 400, String(locker));
  }
  assert.equal((await store.list("locker")).length, 0);
});
test("a name can't put markup in the page", async () => {
  const store = memoryStore();
  await ask(store, "POST", "/take", { id: "u-x", name: "<b>x</b>" }, { locker: "2" });
  assert.ok(!(await ask(store, "GET", "/")).body.includes("<b>x</b>"));
});
