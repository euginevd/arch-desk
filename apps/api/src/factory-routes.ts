import { z } from "zod";
import { factory } from "./factory.ts";
import { inputGate } from "./gate.ts";
import { spend } from "./limits.ts";
import { requests } from "./requests.ts";
import { check, fresh, json, type On, param, stale, type WorkContext, Words } from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";

// Software Factory. With its feature off, none of these answers.

const Commit = z.string().regex(/^[0-9a-f]{40}$/, "Name the commit you read.");
const ApproveSchema = z.strictObject({ commit: Commit });
const BackSchema = z.strictObject({ commit: Commit, said: Words(2000) });
const StopAllSchema = z.strictObject({ why: Words(500) });

export function factoryRoutes(on: On, deps: WorkDeps): void {
  const store = factory(deps.db, deps.terms);
  const gate = inputGate(deps.db);
  const none = (c: WorkContext) => c.json({ error: "No such build." }, 404);
  const show = async (c: WorkContext, id: string) => {
    const found = await store.one(c.get("worker"), id);
    return found ? c.json(found) : none(c);
  };

  on("GET", "/factory/builds", "factory.read", async (c) =>
    c.json(await store.list(c.get("worker"))),
  );
  on("GET", "/factory/builds/:id", "factory.read", (c) => show(c, param(c, "id")));
  /** Whoever can open the request sees its build. */
  on("GET", "/factory/requests/:id", "requests.read", async (c) => {
    const id = param(c, "id");
    return (await requests(deps.db).open(c.get("worker"), id))
      ? c.json(await store.forRequest(c.get("worker"), id))
      : c.json({ error: "No such request." }, 404);
  });
  on("POST", "/factory/requests/:id", "factory.run", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    // Counted with the reviews, because it costs money the same way.
    await spend(deps.db, "reviews", worker.id);
    await store.start(worker, id);
    return c.json(await store.forRequest(worker, id), 202);
  });
  on("POST", "/factory/builds/:id/stop", "factory.run", async (c) => {
    await store.stop(c.get("worker"), param(c, "id"));
    return show(c, param(c, "id"));
  });
  on("POST", "/factory/builds/:id/again", "factory.run", async (c) => {
    await spend(deps.db, "reviews", c.get("worker").id);
    await store.again(c.get("worker"), param(c, "id"));
    return show(c, param(c, "id"));
  });
  on("POST", "/factory/builds/:id/approve", "factory.approve", async (c) => {
    const { commit } = check(ApproveSchema, await json(c));
    if (!fresh(c)) return stale(c);
    await store.approve(c.get("worker"), param(c, "id"), commit);
    return show(c, param(c, "id"));
  });
  on("POST", "/factory/builds/:id/send-back", "factory.approve", async (c) => {
    const { commit, said } = check(BackSchema, await json(c));
    await gate.words(c.get("worker"), "note", said);
    await store.sendBack(c.get("worker"), param(c, "id"), commit, said);
    return show(c, param(c, "id"));
  });
  on("POST", "/factory/stop-all", "factory.stop-all", async (c) => {
    const { why } = check(StopAllSchema, await json(c));
    await gate.words(c.get("worker"), "note", why);
    await store.stopAll(c.get("worker"), why);
    return c.json(await store.list(c.get("worker")));
  });
  on("POST", "/factory/lift", "factory.approve", async (c) => {
    if (!fresh(c)) return stale(c);
    await store.lift(c.get("worker"));
    return c.json(await store.list(c.get("worker")));
  });
  /** As a document, or the list of parts for a tool to read. Each opens with the build it's for. */
  on("GET", "/factory/builds/:id/evidence", "requests.read", async (c) => {
    const { orgId } = c.get("worker");
    const id = param(c, "id");
    const row = await store.one(c.get("worker"), id);
    const sees = row && (await requests(deps.db).open(c.get("worker"), row.request));
    const pack = sees ? await store.evidence(orgId, id) : null;
    const parts = c.req.query("part") === "sbom";
    const body = parts ? pack?.parts : pack?.text;
    if (!body) return none(c);
    c.header("Content-Type", parts ? "application/json" : "text/markdown; charset=utf-8");
    c.header(
      "Content-Disposition",
      `attachment; filename="${id}-${parts ? "sbom.json" : "evidence.md"}"`,
    );
    return c.body(body);
  });
}
