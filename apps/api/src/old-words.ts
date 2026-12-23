import type { MiddlewareHandler } from "hono";

// Older versions of the seeded data and the built-in checks used other words. What's kept is never
// rewritten, because a signed record has to stay as it was signed. It's only shown in today's words.
const TODAY: readonly (readonly [string, string])[] = [
  ["This design is made up for the demo.", "Solution design for review."],
  ["Made up for the demo", "No AI model"],
  ["Practice answers (no AI model)", "Built-in checks (no AI model)"],
  ["Practice review, with no AI model.", "Built-in checks, with no AI model."],
  ["Practice check, with no AI model. ", ""],
  ["Practice answer, with no AI model.", "Built-in answer, with no AI model."],
  ["demo--bank/architecture-standards", "financial--group/architecture-standards"],
  ["demo--made-up/rules", "financial--group/architecture-standards"],
];

export const inTodaysWords = (text: string) =>
  TODAY.reduce((now, [before, after]) => now.replaceAll(before, after), text);

/** For every answer that's words: the pages' data, and a record opened by itself. */
export const todaysWords: MiddlewareHandler = async (c, next) => {
  await next();
  const type = c.res.headers.get("Content-Type") ?? "";
  if (!/^(application\/json|text\/html)\b/.test(type)) return;
  const text = await c.res.clone().text();
  const now = inTodaysWords(text);
  if (now === text) return;
  const headers = new Headers(c.res.headers);
  headers.delete("Content-Length");
  const { status } = c.res;
  c.res = undefined;
  c.res = new Response(now, { status, headers });
};
