import { escape, goTo, page } from "../lib/page.js";

const LOCKERS = Array.from({ length: 12 }, (_, i) => String(i + 1));

/** A form can send the same field twice, and that comes as a list. */
const textOf = (value) => (["string", "number"].includes(typeof value) ? String(value) : "");

export async function handle(request, { store }) {
  const { method, path, user } = request;
  if (method === "GET" && path === "/") return showLockers(user, store);
  if (method === "POST" && path === "/take") return takeLocker(request, store);
  if (method === "POST" && path === "/release") return releaseLocker(request, store);
  return page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
}

async function showLockers(user, store) {
  const taken = new Map((await store.list("locker")).map(({ id, value }) => [id, value]));
  const rows = LOCKERS.map((id) => `<li>Locker ${id}: ${rowFor(id, taken.get(id), user)}</li>`);
  return page({ title: "Lockers", body: `<ul>${rows.join("")}</ul>` });
}

const button = (action, id, says) =>
  `<form method="post" action="${action}"><input type="hidden" name="locker" value="${id}"><button>${says} locker ${id}</button></form>`;

function rowFor(id, held, user) {
  if (!held) return button("/take", id, "Take");
  const mine = held.userId === user.id;
  return `taken by ${escape(held.userName)}${mine ? button("/release", id, "Release") : ""}`;
}

async function takeLocker({ body, user }, store) {
  const id = textOf(body?.locker);
  if (!LOCKERS.includes(id)) return problem(400, "Pick a locker from 1 to 12.");
  const got = await store.insert("locker", id, { userId: user.id, userName: user.name });
  return got ? goTo("/") : problem(409, "Someone has that locker. Pick another one.");
}

async function releaseLocker({ body, user }, store) {
  const id = textOf(body?.locker);
  if (!LOCKERS.includes(id)) return problem(400, "Pick a locker from 1 to 12.");
  const held = await store.get("locker", id);
  if (!held) return problem(404, "Nobody has that locker.");
  if (held.userId !== user.id) return problem(403, "Only the person who has it can release it.");
  await store.remove("locker", id);
  return goTo("/");
}

const problem = (status, says) =>
  page({ title: "That didn't work", status, body: `<p>${says}</p><p><a href="/">Back</a></p>` });
