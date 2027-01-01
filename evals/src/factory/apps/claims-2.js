import { randomUUID } from "node:crypto";
import { escape, goTo, page } from "../lib/page.js";

/** A form can send the same field twice, and that comes as a list. */
const textOf = (value) => (["string", "number"].includes(typeof value) ? String(value) : "");

export async function handle(request, { store }) {
  const { method, path } = request;
  if (method === "GET" && path === "/") return showMine(request, store);
  if (method === "GET" && path === "/claim") return showClaim(request, store);
  if (method === "POST" && path === "/claims") return sendClaim(request, store);
  if (method === "GET" && path === "/waiting") return showWaiting(request, store);
  if (method === "POST" && path === "/decide") return decide(request, store);
  return notFound();
}

const isApprover = async (user, store) => Boolean(await store.get("approver", user.id));

const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;
const lineFor = ({ what, cents, status }) => `${escape(what)}, ${dollars(cents)}, ${status}`;
const linked = ({ id, value }) =>
  `<li><a href="/claim?id=${encodeURIComponent(id)}">${lineFor(value)}</a></li>`;

async function showMine({ user }, store) {
  const mine = (await store.list("claim")).filter(({ value }) => value.userId === user.id);
  return page({ title: "My claims", body: `<ul>${mine.map(linked).join("")}</ul>${form()}` });
}

async function showClaim({ query, user }, store) {
  const claim = await store.get("claim", textOf(query?.id));
  if (!claim) return notFound();
  if (claim.userId !== user.id && !(await isApprover(user, store))) return notFound();
  return page({ title: "Claim", body: `<p>${lineFor(claim)}, from ${escape(claim.userName)}</p>` });
}

async function sendClaim({ body, user }, store) {
  const what = typeof body?.what === "string" ? body.what.trim() : "";
  const cents = /^\d{1,6}$/.test(textOf(body?.cents)) ? Number(body.cents) : 0;
  if (!what || what.length > 100 || cents < 1 || cents > 500_000) {
    const says = "Say what it was for, in up to 100 letters, and an amount from 1 to 500000 cents.";
    return page({ title: "Check your claim", status: 400, body: `<p>${says}</p>${form(body)}` });
  }
  const claim = { userId: user.id, userName: user.name, what, cents, status: "waiting" };
  await store.insert("claim", randomUUID(), claim);
  return goTo("/");
}

async function showWaiting({ user }, store) {
  if (!(await isApprover(user, store))) return refused("Only an approver can see these.");
  const waiting = (await store.list("claim")).filter(
    ({ value }) => value.status === "waiting" && value.userId !== user.id,
  );
  const rows = waiting.map(
    ({ id, value }) => `<li>${escape(value.userName)}: ${lineFor(value)}
<form method="post" action="/decide"><input type="hidden" name="id" value="${escape(id)}">
<button name="result" value="approved">Approve</button>
<button name="result" value="declined">Decline</button></form></li>`,
  );
  return page({ title: "Waiting claims", body: `<ul>${rows.join("")}</ul>` });
}

async function decide({ body, user }, store) {
  if (!(await isApprover(user, store))) return refused("Only an approver can decide.");
  const id = textOf(body?.id);
  const result = body?.result;
  if (result !== "approved" && result !== "declined") return refused("Approve or decline.", 400);
  const claim = await store.get("claim", id);
  if (!claim) return notFound();
  if (claim.userId === user.id) return refused("Someone else has to decide on your own claim.");
  // Taken in one step, so of two approvers at once only one decides.
  const first = await store.insert("decision", id, { by: user.id, result });
  if (!first) return refused("It's been decided already.", 409);
  await store.put("claim", id, { ...claim, status: result, decidedBy: user.id });
  return goTo("/waiting");
}

const refused = (says, status = 403) =>
  page({ title: "That didn't work", status, body: `<p>${says}</p>` });

const form = (typed = {}) => `<form method="post" action="/claims">
<label>What it was for <input name="what" maxlength="100" value="${escape(typed?.what)}"></label>
<label>Amount in cents <input name="cents" inputmode="numeric" value="${escape(typed?.cents)}"></label>
<button>Send</button></form>`;

const notFound = () =>
  page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
