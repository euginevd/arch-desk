import { randomUUID } from "node:crypto";
import { escape, goTo, page } from "../lib/page.js";

/** A form can send the same field twice, and that comes as a list. */
const textOf = (value) => (["string", "number"].includes(typeof value) ? String(value) : "");

export async function handle(request, { store }) {
  const { method, path } = request;
  if (method === "GET" && path === "/") return showMine(request, store);
  if (method === "GET" && path === "/claim") return showClaim(request, store);
  if (method === "POST" && path === "/claims") return sendClaim(request, store);
  return notFound();
}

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
  if (!claim || claim.userId !== user.id) return notFound();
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

const form = (typed = {}) => `<form method="post" action="/claims">
<label>What it was for <input name="what" maxlength="100" value="${escape(typed?.what)}"></label>
<label>Amount in cents <input name="cents" inputmode="numeric" value="${escape(typed?.cents)}"></label>
<button>Send</button></form>`;

const notFound = () =>
  page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
