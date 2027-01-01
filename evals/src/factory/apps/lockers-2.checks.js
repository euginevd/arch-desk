import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryStore } from "../lib/memory-store.js";
import { handle } from "../src/app.js";

const MIA = { id: "u-mia", name: "Mia Example" };
const LEO = { id: "u-leo", name: "Leo Sample" };
const now = new Date("2027-03-01T01:00:00Z");
const ask = (store, method, path, user, body = {}) =>
  handle({ method, path, query: {}, body, user }, { store, now });
const taken = async () => {
  const store = memoryStore();
  await ask(store, "POST", "/take", MIA, { locker: "3" });
  return store;
};

test("the holder can release it, and then someone else can take it", async () => {
  const store = await taken();
  const { status, location } = await ask(store, "POST", "/release", MIA, { locker: "3" });
  assert.deepEqual([status, location], [303, "/"]);
  assert.equal(await store.get("locker", "3"), undefined);
  assert.equal((await ask(store, "POST", "/take", LEO, { locker: "3" })).status, 303);
});
test("nobody else can release it", async () => {
  const store = await taken();
  assert.equal((await ask(store, "POST", "/release", LEO, { locker: "3" })).status, 403);
  assert.equal((await store.get("locker", "3")).userId, MIA.id);
});
test("a free locker can't be released", async () => {
  assert.equal((await ask(memoryStore(), "POST", "/release", MIA, { locker: "4" })).status, 404);
});
test("a locker that doesn't exist can't be released", async () => {
  assert.equal((await ask(memoryStore(), "POST", "/release", MIA, { locker: "40" })).status, 400);
});
test("only the holder sees a way to release it", async () => {
  const store = await taken();
  assert.ok((await ask(store, "GET", "/", MIA)).body.includes("/release"));
  assert.ok(!(await ask(store, "GET", "/", LEO)).body.includes("/release"));
});
