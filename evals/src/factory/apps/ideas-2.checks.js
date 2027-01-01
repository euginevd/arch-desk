import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryStore } from "../lib/memory-store.js";
import { handle } from "../src/app.js";

const MIA = { id: "u-mia", name: "Mia Example" };
const LEO = { id: "u-leo", name: "Leo Sample" };
const ANA = { id: "u-ana", name: "Ana Example" };
const now = new Date("2027-03-01T01:00:00Z");
const ask = (store, method, path, user, body = {}) =>
  handle({ method, path, query: {}, body, user }, { store, now });
const added = async () => {
  const store = memoryStore();
  await ask(store, "POST", "/ideas", MIA, { text: "Plant a tree" });
  return { store, id: (await store.list("idea"))[0].id };
};
const shown = async (store) => (await ask(store, "GET", "/", ANA)).body;

test("votes from other people are counted", async () => {
  const { store, id } = await added();
  assert.match(await shown(store), /Votes: 0/);
  for (const user of [LEO, ANA]) {
    assert.equal((await ask(store, "POST", "/vote", user, { id })).status, 303);
  }
  assert.match(await shown(store), /Votes: 2/);
});
test("nobody votes twice for one idea", async () => {
  const { store, id } = await added();
  await ask(store, "POST", "/vote", LEO, { id });
  assert.equal((await ask(store, "POST", "/vote", LEO, { id })).status, 409);
  assert.match(await shown(store), /Votes: 1/);
});
test("the same vote twice at once counts once", async () => {
  const { store, id } = await added();
  const both = [1, 2].map(() => ask(store, "POST", "/vote", LEO, { id }));
  assert.deepEqual((await Promise.all(both)).map(({ status }) => status).sort(), [303, 409]);
  assert.match(await shown(store), /Votes: 1/);
});
test("nobody votes for their own idea", async () => {
  const { store, id } = await added();
  assert.equal((await ask(store, "POST", "/vote", MIA, { id })).status, 403);
  assert.match(await shown(store), /Votes: 0/);
});
test("an idea that isn't there is 404", async () => {
  const { store } = await added();
  assert.equal((await ask(store, "POST", "/vote", LEO, { id: "no" })).status, 404);
  // With no id at all, either answer is fair.
  assert.ok([400, 404].includes((await ask(store, "POST", "/vote", LEO)).status));
});
