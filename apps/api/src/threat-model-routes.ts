import { z } from "zod";
import { DesignRefused, designs } from "./designs.ts";
import { inputGate } from "./gate.ts";
import { spend } from "./limits.ts";
import { threatModelJobs } from "./threat-model-jobs.ts";
import {
  AddThreatSchema,
  EditThreatSchema,
  securityRisks,
  threatModelEdits,
} from "./threat-model-edits.ts";
import { threatModels } from "./threat-models.ts";
import { check, decisionsSeen, fresh, json, opensDesign, param, stale } from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";
import type { On, WorkContext } from "./work.ts";

// Threat models: a reviewer asks for one on a reviewed version, and anyone who can open the
// design, or the decision it's kept with, can download it. The review page shows it (design-view.ts).

const VersionSchema = z.strictObject({ version: z.number().int().min(1).max(999_999) });
const VersionNumber = z
  .string()
  .regex(/^[1-9]\d{0,5}$/, "Give a version's number.")
  .transform(Number);

export function threatModelRoutes(on: On, deps: WorkDeps) {
  const store = designs(deps.db);
  const kept = threatModels(deps.db);
  const jobs = threatModelJobs(deps.db, deps.terms);

  const none = (c: WorkContext) => c.json({ error: "There's no threat model here." }, 404);

  /** The file of the one that counts for this version, exactly as it was made. */
  async function file(c: WorkContext, designId: string, version: number) {
    const { orgId } = c.get("worker");
    const found = await kept.current(orgId, designId, version);
    const page = found && (await kept.page(orgId, found.id));
    if (!found || !page) return none(c);
    c.header("Content-Type", "text/html; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="${found.id}-threat-model.html"`);
    c.header("X-Threat-Model-SHA256", found.sha256);
    return c.body(page);
  }

  on("POST", "/designs/:id/threat-model", "threat-models.ask", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const id = param(c, "id");
    const { version } = check(VersionSchema, await json(c));
    // Counted with the reviews, because it costs money the same way.
    await spend(deps.db, "reviews", byId);
    return c.json(await jobs.ask(orgId, id, version, byId), 202);
  });

  /** Only a reviewer who specialises in security changes or signs one. */
  const security = (c: WorkContext) => {
    const worker = c.get("worker");
    if (worker.specialties.includes("security")) return worker;
    throw new DesignRefused("not-yours", "A security reviewer does this.");
  };
  const edits = threatModelEdits(deps.db);
  const gate = inputGate(deps.db);

  on(
    "PUT",
    "/designs/:id/threat-models/:model/threats/:threat",
    "threat-models.edit",
    async (c) => {
      const worker = security(c);
      const said = check(EditThreatSchema, await json(c));
      await gate.words(worker, "note", said.how, said.missing ?? "", said.test);
      await edits.edit(worker, param(c, "id"), param(c, "model"), param(c, "threat"), said);
      return c.body(null, 204);
    },
  );

  on("POST", "/designs/:id/threat-models/:model/threats", "threat-models.edit", async (c) => {
    const worker = security(c);
    const said = check(AddThreatSchema, await json(c));
    await gate.words(worker, "note", said.title, said.how, said.missing ?? "", said.test);
    await edits.add(worker, param(c, "id"), param(c, "model"), said);
    return c.body(null, 204);
  });

  on("POST", "/designs/:id/threat-models/:model/sign", "threat-models.edit", async (c) => {
    const worker = security(c);
    if (!fresh(c)) return stale(c);
    await edits.sign(worker, param(c, "id"), param(c, "model"));
    return c.body(null, 204);
  });

  on("GET", "/security-risks", "security-risks.read", async (c) =>
    c.json(await securityRisks(deps.db, c.get("worker").orgId)),
  );

  on("GET", "/designs/:id/versions/:number/threat-model", "designs.read", async (c) => {
    const id = param(c, "id");
    if (!(await opensDesign(store, c.get("worker"), id))) return none(c);
    return file(c, id, check(VersionNumber, param(c, "number")));
  });

  on("GET", "/decisions/:id/threat-model", "decisions.read", async (c) => {
    const found = await store.decision(c.get("worker").orgId, param(c, "id"));
    const may = decisionsSeen(c.get("worker"));
    if (!found || (may && !may.includes(found.record.status))) return none(c);
    return file(c, found.record.designId, found.record.versions.design);
  });
}
