import { randomUUID } from "node:crypto";
import { escape, goTo, page } from "../lib/page.js";

export async function handle(request, { store }) {
  const { method, path } = request;
  if (method === "GET" && path === "/") return showIdeas(store);
  if (method === "POST" && path === "/ideas") return addIdea(request, store);
  return notFound();
}

async function showIdeas(store) {
  const rows = (await store.list("idea")).map(({ value }) => `<li>${escape(value.text)}</li>`);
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

const form = (typed = "") => `<form method="post" action="/ideas">
<label>Your idea <textarea name="text" maxlength="500">${escape(typed)}</textarea></label>
<button>Send</button></form>`;

const notFound = () =>
  page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
