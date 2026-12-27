import {
  AgentRefSchema,
  ConditionSchema,
  DESIGN_RESULTS,
  Line,
  NewFindingSchema,
  Paragraph,
  RECORD_STATUSES,
} from "@arch-desk/schemas";
import type { RecordStatus } from "@arch-desk/schemas";
import { z } from "zod";
import { type DecisionFilter, designs } from "./designs.ts";
import { auditorPack, MOST_DECISIONS } from "./auditor-pack.ts";
import { accountable } from "./accountable.ts";
import { buildFrom, conditionMet, designSigned } from "./delivery.ts";
import { checkups, CheckupSchema } from "./checkups.ts";
import { aiSystemsCsv, liveSystems } from "./live-systems.ts";
import { followUp } from "./follow-up.ts";
import { inputGate } from "./gate.ts";
import { decisionsCsv, register } from "./register.ts";
import type { Worker } from "./roles.ts";
import {
  check,
  decisionsSeen,
  fresh,
  json,
  opensDesign,
  param,
  SIGNED,
  stale,
  Words,
} from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";
import type { On, WorkContext } from "./work.ts";

// Decisions: the register, editing a draft, signing it or sending it back, and exceptions.

/** The draft's revision as the person read it. When it's given, a newer one is refused. */
const Revision = z.number().int().positive().optional();
const AcceptSchema = z.strictObject({ reason: Words(4000), endsOn: z.iso.date() });
const ExtendSchema = z.strictObject({ reason: Words(4000) });
const DecideSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("send-back"), reasons: Words(4000), revision: Revision }),
  z.strictObject({ result: z.literal("reject"), reasons: Words(4000), revision: Revision }),
  z.strictObject({
    result: z.enum(["approve", "approve-with-conditions"]),
    reasons: Words(4000),
    conditions: z.array(ConditionSchema).max(40).default([]),
    revision: Revision,
  }),
]);

const ProofSchema = z.strictObject({ proof: Words(1000) });
const OwnerSchema = z.strictObject({ person: z.string().min(1).max(100) });
const EvidenceSchema = z.strictObject({
  note: Words(2000),
  /** A link, or a ticket's number. */
  reference: Words(500).optional(),
});
const MoreSchema = z.strictObject({ note: Words(1000) });
const CloseSchema = z.strictObject({ reason: Words(2000) });
const AskFixSchema = z.strictObject({ note: Words(1000).optional() });
const EditSchema = z.strictObject({
  revision: z.number().int().positive(),
  summary: Paragraph.optional(),
  conditions: z.array(ConditionSchema).max(40).optional(),
  /** The words of every open point, in the order the draft shows them. */
  openPoints: z.array(Paragraph).max(200).optional(),
  tradeOffs: z
    .array(z.strictObject({ option: Line, chosen: z.boolean(), why: Paragraph }))
    .max(48)
    .optional(),
});
const Few = z.string().trim().min(1).max(100).optional();
const FilterSchema = z.object({
  /** One or more, with commas between them. */
  status: z
    .string()
    .transform((value) => value.split(","))
    .pipe(z.array(z.enum(RECORD_STATUSES)))
    .optional(),
  /** A design's id. */
  system: Few,
  /** The team of agents: architecture or assurance. */
  team: z.enum(["architecture", "assurance"]).optional(),
  projectTeam: Few,
  /** A person's id. */
  signedBy: Few,
  /** What was decided. A draft has no outcome yet. */
  outcome: z.enum(DESIGN_RESULTS).optional(),
  /** Words in the design's name, or an id. */
  q: Few,
  /** An agent that worked on it, at one version. */
  agent: AgentRefSchema.optional(),
});
const PeriodSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, "The first day has to come before the last.");

export function decisionRoutes(on: On, deps: WorkDeps) {
  const store = designs(deps.db);
  const book = register(deps.db);
  const after = followUp(deps.db);
  const owed = accountable(deps.db);
  const gate = inputGate(deps.db);
  /** With the last condition confirmed, the sponsor of what's being built has the next step. */
  const tellSponsor = async (worker: Worker, decision: string) => {
    const found = await store.decision(worker.orgId, decision);
    if (found) await conditionMet(deps.db, worker, found.record.designId);
  };
  const again = checkups(deps.db);
  on("GET", "/checkups", "checkups.read", async (c) =>
    c.json(await again.list(c.get("worker").orgId)),
  );
  on("POST", "/decisions/:id/checkup", "checkups.say", async (c) => {
    const worker = c.get("worker");
    const said = check(CheckupSchema, await json(c));
    await gate.words(worker, "note", said.note);
    await again.say(worker, param(c, "id"), said);
    return c.body(null, 204);
  });

  // Every system, for a reviewer (live-systems.ts).
  on("GET", "/systems", "systems.read", async (c) =>
    c.json(await liveSystems(deps.db, c.get("worker").orgId)),
  );
  on("GET", "/systems/ai-inventory", "systems.read", async (c) => {
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="ai-systems.csv"');
    return c.body(await aiSystemsCsv(deps.db, c.get("worker").orgId));
  });
  const noDecision = (c: WorkContext) => c.json({ error: "No such decision." }, 404);

  // Drafts are the reviewers'.
  const visible = (c: WorkContext): readonly RecordStatus[] | undefined =>
    decisionsSeen(c.get("worker"));
  /** The filters in the address, held to what the person may see. */
  const filterOf = (c: WorkContext): DecisionFilter | null => {
    const asked = check(FilterSchema, c.req.query());
    // Only one team of agents drafts design decisions so far.
    if (asked.team && asked.team !== "architecture") return null;
    const may = visible(c);
    return {
      statuses:
        asked.status && may ? asked.status.filter((s) => may.includes(s)) : (asked.status ?? may),
      system: asked.system,
      projectTeam: asked.projectTeam,
      signedBy: asked.signedBy,
      outcome: asked.outcome,
      words: asked.q,
      agent: asked.agent,
    };
  };

  on("GET", "/decisions", "decisions.read", async (c) => {
    const filter = filterOf(c);
    return c.json(filter ? await store.decisions(c.get("worker").orgId, filter) : []);
  });

  on("GET", "/decisions/filters", "decisions.read", async (c) =>
    c.json(await book.filters(c.get("worker").orgId, visible(c))),
  );

  // Signed decisions only, whoever asks. It takes the same filters as the register.
  on("GET", "/decisions/export", "decisions.read", async (c) => {
    const filter = filterOf(c);
    const statuses = SIGNED.filter((status) => filter?.statuses?.includes(status) ?? true);
    const found = filter
      ? await store.decisions(c.get("worker").orgId, { ...filter, statuses })
      : [];
    const { orgId, id } = c.get("worker");
    // Which filters were on, not what was typed: the words could be a design's.
    const filters = Object.keys(FilterSchema.shape).filter((name) => c.req.query(name));
    await deps.db.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'decision.export', $3::jsonb)",
      [
        id,
        orgId,
        JSON.stringify({ count: found.filter(({ record }) => record.signature).length, filters }),
      ],
    );
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="signed-decisions.csv"');
    const [conditions, exceptions] = await Promise.all([
      after.conditions(orgId),
      store.exceptions(orgId),
    ]);
    const packs = await store.packPrints(
      orgId,
      found.map(({ record }) => record.id),
    );
    return c.body(decisionsCsv(found, { conditions, exceptions, packs }));
  });

  // Everything an auditor asks for on a period, in one file. A decision that was superseded since
  // was still signed then, so it's in.
  on("GET", "/decisions/auditor-pack", "decisions.read", async (c) => {
    const { orgId, orgName, id, name } = c.get("worker");
    const period = check(PeriodSchema, c.req.query());
    const found = await store.decisions(orgId, { ...period, statuses: SIGNED });
    if (!found.length) return c.json({ error: "No decision was signed in that period." }, 404);
    if (found.length > MOST_DECISIONS) {
      return c.json({ error: "That's too many for one file. Pick a shorter period." }, 413);
    }
    const [conditions, exceptions, packs] = await Promise.all([
      after.conditions(orgId),
      store.exceptions(orgId),
      store.packs(
        orgId,
        found.map(({ record }) => record.id),
      ),
    ]);
    const asked = { ...period, company: orgName, madeBy: name, madeAt: new Date().toISOString() };
    const file = auditorPack(asked, found, packs, { conditions, exceptions });
    await deps.db.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'decision.auditor-pack', $3::jsonb)",
      [id, orgId, JSON.stringify({ ...period, count: found.length })],
    );
    c.header("Content-Type", "application/zip");
    c.header(
      "Content-Disposition",
      `attachment; filename="auditor-pack-${period.from}-to-${period.to}.zip"`,
    );
    return c.body(file);
  });

  on("GET", "/decisions/:id", "decisions.read", async (c) => {
    const found = await store.decision(c.get("worker").orgId, param(c, "id"));
    const may = visible(c);
    return found && (!may || may.includes(found.record.status)) ? c.json(found) : noDecision(c);
  });

  on("GET", "/decisions/:id/trail", "decisions.read", async (c) => {
    const trail = await book.trail(c.get("worker").orgId, param(c, "id"), visible(c));
    return trail ? c.json(trail) : noDecision(c);
  });

  on("GET", "/decisions/:id/pack", "decisions.read", async (c) => {
    const id = param(c, "id");
    const pack = await store.pack(c.get("worker").orgId, id);
    if (!pack) return c.json({ error: "This decision isn't signed, so it has no pack." }, 404);
    c.header("Content-Type", "text/html; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="${id}-evidence-pack.html"`);
    c.header("X-Pack-SHA256", pack.sha256);
    return c.body(pack.html);
  });

  /** Ask the desk can read a decision, so what the reviewer changed in it is checked first. */
  const checkWording = async (c: WorkContext, now: unknown) => {
    const worker = c.get("worker");
    const was = await store.decision(worker.orgId, param(c, "id"));
    await gate.changed(worker, "note", was?.record, now);
  };

  on("PUT", "/decisions/:id/draft", "decisions.edit", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const edit = check(EditSchema, await json(c));
    await checkWording(c, edit);
    return c.json(await store.editDraft(orgId, param(c, "id"), edit, byId));
  });

  // A finding no agent raised. The person's words are checked for passwords like any others.
  on("POST", "/decisions/:id/findings", "findings.add", async (c) => {
    const worker = c.get("worker");
    const { orgId, id, name } = worker;
    const given = check(NewFindingSchema, await json(c));
    const { title, why, fix, evidence } = given;
    const seen = evidence.kind === "worked-out" ? evidence.reasoning : "";
    await gate.words(worker, "note", [title, why, fix, seen].join("\n"));
    const finding = await store.addFinding(orgId, param(c, "id"), given, { id, name });
    return c.json({ finding }, 201);
  });

  on("POST", "/decisions/:id/findings/:finding/accept", "findings.accept", async (c) => {
    const { orgId, id } = c.get("worker");
    if (!fresh(c)) return stale(c);
    const body = check(AcceptSchema, await json(c));
    await gate.words(c.get("worker"), "note", body.reason);
    const exception = await store.acceptFinding(orgId, param(c, "id"), param(c, "finding"), {
      ...body,
      byId: id,
    });
    return c.json({ exception }, 201);
  });

  on("POST", "/decisions/:id/decide", "decisions.decide", async (c) => {
    const { orgId, id: byId, name: byName } = c.get("worker");
    const id = param(c, "id");
    const body = check(DecideSchema, await json(c));
    if (body.result !== "send-back" && !fresh(c)) return stale(c);
    await checkWording(c, body);
    if (body.result === "send-back") {
      await store.sendBack(orgId, id, { reasons: body.reasons, byId, revision: body.revision });
      return c.json(await store.decision(orgId, id));
    }
    const { result, reasons, revision } = body;
    const conditions = body.result === "reject" ? [] : body.conditions;
    const signed = await store.sign(orgId, id, {
      result,
      reasons,
      revision,
      conditions,
      byId,
      byName,
    });
    // The signature stands even if this fails. The owner can still be picked under Decisions.
    await owed.ownNamed(orgId, id, byId).catch(() => undefined);
    if (result !== "reject" && c.get("worker").features.includes("delivery-lead")) {
      await designSigned(deps.db, orgId, signed.record.designId, byId).catch(() => undefined);
    }
    return c.json(signed);
  });

  on("GET", "/conditions", "conditions.read", async (c) =>
    c.json(await after.conditions(c.get("worker").orgId)),
  );

  on("POST", "/decisions/:id/conditions/:n/done", "conditions.close", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const { proof } = check(ProofSchema, await json(c));
    await after.meet(orgId, param(c, "id"), Number(param(c, "n")), proof, byId);
    await tellSponsor(c.get("worker"), param(c, "id"));
    return c.body(null, 204);
  });

  // The project team sees its own design's conditions, and gives the evidence for them.
  on("GET", "/designs/:id/conditions", "designs.read", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    if (!(await opensDesign(store, worker, id))) return c.json({ error: "No such design." }, 404);
    return c.json(await after.conditions(worker.orgId, id));
  });

  on("POST", "/decisions/:id/conditions/:n/evidence", "conditions.evidence", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    const { note, reference = null } = check(EvidenceSchema, await json(c));
    const decision = await store.decision(worker.orgId, id);
    const about = decision?.record.designId;
    // The project team, or whoever is building it.
    if (
      !about ||
      !((await opensDesign(store, worker, about)) || (await buildFrom(deps.db, worker, about)))
    ) {
      return noDecision(c);
    }
    await gate.words(worker, "note", [note, reference ?? ""].join("\n"));
    const n = Number(param(c, "n"));
    await owed.addEvidence(worker.orgId, id, n, { note, reference, byId: worker.id });
    return c.body(null, 204);
  });

  on("POST", "/decisions/:id/conditions/:n/ask-more", "conditions.close", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const { note } = check(MoreSchema, await json(c));
    await owed.askForMore(orgId, param(c, "id"), Number(param(c, "n")), note, byId);
    return c.body(null, 204);
  });

  on("PUT", "/decisions/:id/conditions/:n/owner", "conditions.close", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const { person } = check(OwnerSchema, await json(c));
    await owed.ownCondition(orgId, param(c, "id"), Number(param(c, "n")), person, byId);
    return c.body(null, 204);
  });

  // Who can be named as an owner: names and teams only, for whoever names them.
  on("GET", "/owners", "conditions.close", async (c) =>
    c.json(await owed.candidates(c.get("worker").orgId)),
  );

  // What the review page shows beside a design: what changed, and how the same gaps were decided.
  on("GET", "/designs/:id/versions/:version/brief", "briefs.read", async (c) => {
    const { orgId } = c.get("worker");
    const brief = await after.brief(orgId, param(c, "id"), Number(param(c, "version")));
    return brief ? c.json(brief) : c.json({ error: "No such design." }, 404);
  });

  on("GET", "/exceptions", "exceptions.read", async (c) =>
    c.json(await store.exceptions(c.get("worker").orgId)),
  );

  on("POST", "/exceptions/:id/ask-fix", "exceptions.ask-fix", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const { note } = check(AskFixSchema, (await json(c)) ?? {});
    await store.askForFix(orgId, param(c, "id"), { note: note ?? null, byId });
    return c.body(null, 204);
  });

  on("PUT", "/exceptions/:id/owner", "exceptions.close", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const { person } = check(OwnerSchema, await json(c));
    await owed.ownException(orgId, param(c, "id"), person, byId);
    return c.body(null, 204);
  });

  on("POST", "/exceptions/:id/close", "exceptions.close", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    if (!fresh(c)) return stale(c);
    const { reason } = check(CloseSchema, await json(c));
    await store.closeException(orgId, param(c, "id"), { reason, byId });
    return c.body(null, 204);
  });

  on("POST", "/exceptions/:id/extend", "findings.accept", async (c) => {
    const { orgId, id } = c.get("worker");
    if (!fresh(c)) return stale(c);
    const { reason } = check(ExtendSchema, await json(c));
    await gate.words(c.get("worker"), "note", reason);
    return c.json(await store.extendException(orgId, param(c, "id"), { reason, byId: id }), 201);
  });
}
