import { randomUUID } from "node:crypto";
import { escape, goTo, page } from "../lib/page.js";

/** A form can send the same field twice, and that comes as a list. */
const textOf = (value) => (["string", "number"].includes(typeof value) ? String(value) : "");

export async function handle(request, { store }) {
  const { method, path } = request;
  if (method === "GET" && path === "/") return showIdeas(store);
  if (method === "POST" && path === "/ideas") return addIdea(request, store);
  if (method === "POST" && path === "/vote") return vote(request, store);
  return notFound();
}

async function showIdeas(store) {
  const votes = (await store.list("vote")).map(({ value }) => value.idea);
  const rows = (await store.list("idea")).map(({ id, value }) => {
    const count = votes.filter((each) => each === id).length;
    return `<li>${escape(value.text)} Votes: ${count}
<form method="post" action="/vote"><input type="hidden" name="id" value="${escape(id)}"><button>Vote for it</button></form></li>`;
  });
  return page({ title: "Ideas", body: `<ul>${rows.join("")}</ul>${form()}` });
}

async function addIdea({ body, user }, store) {
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 500) {
    const says = "Write your idea in up to 500 letters.";
    return page({ title: "Check your idea", status: 400, body: `<p>${says}</p>${form(text)}` });
  }
  await store.insert("idea", randomUUID(), { userId: user.id, text });
  return goTo("/");
}

async function vote({ body, user }, store) {
  const id = textOf(body?.id);
  const idea = await store.get("idea", id);
  if (!idea) return notFound();
  if (idea.userId === user.id) return refused(403, "You can't vote for your own idea.");
  const counted = await store.insert("vote", `${id}:${user.id}`, { idea: id });
  return counted ? goTo("/") : refused(409, "You've voted for that one already.");
}

const refused = (status, says) =>
  page({ title: "That didn't work", status, body: `<p>${says}</p>` });

const form = (typed = "") => `<form method="post" action="/ideas">
<label>Your idea <textarea name="text" maxlength="500">${escape(typed)}</textarea></label>
<button>Send</button></form>`;

const notFound = () =>
  page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
