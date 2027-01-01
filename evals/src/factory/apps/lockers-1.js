import { escape, goTo, page } from "../lib/page.js";

const LOCKERS = Array.from({ length: 12 }, (_, i) => String(i + 1));

/** A form can send the same field twice, and that comes as a list. */
const textOf = (value) => (["string", "number"].includes(typeof value) ? String(value) : "");

export async function handle(request, { store }) {
  const { method, path } = request;
  if (method === "GET" && path === "/") return showLockers(store);
  if (method === "POST" && path === "/take") return takeLocker(request, store);
  return page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
}

async function showLockers(store) {
  const taken = new Map((await store.list("locker")).map(({ id, value }) => [id, value]));
  const rows = LOCKERS.map((id) => `<li>Locker ${id}: ${rowFor(id, taken.get(id))}</li>`);
  return page({ title: "Lockers", body: `<ul>${rows.join("")}</ul>` });
}

const rowFor = (id, held) =>
  held
    ? `taken by ${escape(held.userName)}`
    : `<form method="post" action="/take"><input type="hidden" name="locker" value="${id}"><button>Take locker ${id}</button></form>`;

async function takeLocker({ body, user }, store) {
  const id = textOf(body?.locker);
  if (!LOCKERS.includes(id)) return problem(400, "Pick a locker from 1 to 12.");
  const got = await store.insert("locker", id, { userId: user.id, userName: user.name });
  return got ? goTo("/") : problem(409, "Someone has that locker. Pick another one.");
}

const problem = (status, says) =>
  page({ title: "That didn't work", status, body: `<p>${says}</p><p><a href="/">Back</a></p>` });
