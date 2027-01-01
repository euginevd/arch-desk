import { page } from "../lib/page.js";

/** Answers one request. The README says what it's given and what it returns. */
export async function handle() {
  return page({ title: "Not found", status: 404, body: "<p>There's nothing here.</p>" });
}
