/**
 * node scripts/send-designs.ts --web http://localhost:5173 [--rules owner/repo] [--out folder] <name=file.md>...
 *
 * Sends designs to a running demo of arch-desk, all at once, through the same addresses the web app
 * uses. It waits for each draft, and says how long each one took. It signs nothing: a named
 * architect does that in the web app.
 *
 * --rules connects a rules repo first, and publishes what's in it. --out saves each draft, with its
 * findings, as JSON. With a model key on the engine, this costs money.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    web: { type: "string", default: "http://localhost:5173" },
    rules: { type: "string" },
    out: { type: "string" },
    minutes: { type: "string", default: "40" },
  },
});
const web = values.web.replace(/\/$/, "");

/** One signed-in demo person. */
async function as(account: string) {
  const first = await fetch(`${web}/api/work/test-sign-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: web },
    body: JSON.stringify({ account }),
  });
  if (!first.ok) throw new Error(`Can't sign in as ${account}: ${await first.text()}`);
  const cookie = first.headers.getSetCookie().map((each) => each.split(";")[0]);
  return async <T>(method: string, path: string, body?: object): Promise<T> => {
    const form = body instanceof FormData;
    const response = await fetch(`${web}/api/work${path}`, {
      method,
      headers: {
        Cookie: cookie.join("; "),
        Origin: web,
        ...(body && !form ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : body && JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${String(response.status)} ${text}`);
    return JSON.parse(text) as T;
  };
}

if (values.rules) {
  const jordan = await as("administrator");
  await jordan("PUT", "/rules/connection", { repo: values.rules });
  const { version } = await jordan<{
    version: { number: number; ruleCount?: number; problems?: unknown[]; status: string };
  }>("POST", "/rules/sync", {});
  if (version.status !== "published") {
    const grace = await as("chief-architect");
    await grace("POST", `/rules/versions/${String(version.number)}/publish`, {});
  }
  console.log(`Rules: ${values.rules}, version ${String(version.number)} here`);
}

interface Seen {
  submittedAt: string;
  review: { status: string; finishedAt?: string | null; reason?: string | null } | null;
  decision?: { id: string; status: string } | null;
}
const tom = await as("project-team");
const { teams } = await tom<{ teams: { id: string }[] }>("GET", "/me");
const team = teams[0]?.id ?? "claims";
const began = Date.now();
const sent = await Promise.all(
  positionals.map(async (each) => {
    const [name = "", file = ""] = each.split("=");
    const form = new FormData();
    form.set("name", name);
    form.set("team", team);
    form.set("aiSystem", "true");
    form.append("files", new Blob([readFileSync(file)], { type: "text/markdown" }), basename(file));
    const made = await tom<{ id: string; missing: string[]; waiting?: string | null }>(
      "POST",
      "/designs",
      form,
    );
    if (made.missing.length || made.waiting) {
      console.log(`${name}: ${made.waiting ?? `missing ${made.missing.join(", ")}`}`);
    }
    return { name, id: made.id, minutes: null as number | null, status: "" };
  }),
);
const until = began + Number(values.minutes) * 60_000;
let most = 0;
while (sent.some((each) => each.minutes === null) && Date.now() < until) {
  await new Promise((r) => setTimeout(r, 3000));
  let running = 0;
  for (const each of sent.filter((one) => one.minutes === null)) {
    const { review } = await tom<Seen>("GET", `/designs/${each.id}`);
    each.status = review?.status ?? "not started";
    if (each.status === "running" || each.status === "reviewing") running++;
    if (["drafted", "failed", "stopped"].includes(each.status)) {
      each.minutes = (Date.now() - began) / 60_000;
      console.log(`${each.name} (${each.id}): ${each.status}, ${each.minutes.toFixed(1)} minutes`);
    }
  }
  most = Math.max(most, running);
}
console.log(`Most running at once: ${String(most)} of ${String(sent.length)}`);
if (values.out) {
  mkdirSync(values.out, { recursive: true });
  const alex = await as("named-architect");
  for (const { name, id } of sent) {
    const design = await alex<Seen>("GET", `/designs/${id}`);
    const decision = design.decision && (await alex("GET", `/decisions/${design.decision.id}`));
    const file = join(values.out, `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`);
    writeFileSync(file, `${JSON.stringify({ design, decision }, null, 2)}\n`);
  }
}
process.exit(sent.every((each) => each.status === "drafted") ? 0 : 1);
