import { z } from "zod";
import { ApprovalSchema } from "./approvals.ts";
import { brandOf } from "./brand.ts";
import { budgetOf } from "./budget.ts";
import { CaseSchema, wordsIn } from "./business-case.ts";
import { AnswerChangeSchema, ChangeSchema, LinkSchema } from "./delivery.ts";
import { DesignRefused } from "./designs.ts";
import { ANSWERS } from "./early-check.ts";
import { inputGate } from "./gate.ts";
import { engineStatus } from "./jobs.ts";
import { spend } from "./limits.ts";
import { pdfFile } from "./pdf-file.ts";
import { REQUEST_RESULTS, requests } from "./requests.ts";
import { RequirementsSchema } from "./requirements.ts";
import { STAGE_NAMES, STAGE_PAGES, stagePage } from "./stage-page.ts";
import { check, fresh, json, type On, param, stale, type WorkContext, Words } from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";

// The early architecture check, from typing a request to its sponsor backing it (docs/requests.md). With the
// feature off, or its phase, nothing here answers.

const SaySchema = z.strictObject({ words: Words(2000) });
const AnswerSchema = z.strictObject({
  cost: z.enum(ANSWERS.cost).optional(),
  data: z.enum(ANSWERS.data).optional(),
  reliedOnBy: z.enum(ANSWERS.reliedOnBy).optional(),
  change: z.enum(ANSWERS.change).optional(),
  vendor: z.enum(ANSWERS.vendor).optional(),
});
const SendSchema = z.strictObject({ sponsor: z.string().min(1).max(200) });
const JoinSchema = z.strictObject({ request: z.string().min(1).max(40) });
const DecideSchema = z.strictObject({ result: z.enum(REQUEST_RESULTS), reasons: Words(2000) });

export function requestRoutes(on: On, deps: WorkDeps): void {
  const { db } = deps;
  const store = requests(db);
  const gate = inputGate(db);
  /** Whether the desk can talk it through now. Without it, they pick their answers. */
  const talks = async (c: WorkContext): Promise<boolean> => {
    const worker = c.get("worker");
    if (!deps.writingHelp(worker)) return false;
    const [{ running, hasModel }, stop, budget] = await Promise.all([
      engineStatus(db),
      deps.terms.stop(worker.orgId),
      budgetOf(db, worker.orgId),
    ]);
    return running && hasModel && !stop && budget.state !== "reached";
  };
  const show = async (c: WorkContext, id: string) => {
    const request = await store.open(c.get("worker"), id);
    return request
      ? c.json({ ...request, talks: request.own && request.status === "open" && (await talks(c)) })
      : c.json({ error: "No such request." }, 404);
  };

  on("GET", "/requests", "requests.read", async (c) => c.json(await store.list(c.get("worker"))));
  on("GET", "/requests/sponsors", "requests.check", async (c) =>
    c.json(await store.sponsors(c.get("worker"))),
  );
  on("GET", "/requests/:id", "requests.read", (c) => show(c, param(c, "id")));

  on("POST", "/requests", "requests.check", async (c) => {
    const worker = c.get("worker");
    const { words } = check(SaySchema, await json(c));
    await gate.words(worker, "note", words);
    const talking = await talks(c);
    if (talking) await spend(db, "drafts", worker.id);
    return c.json({ id: await store.start(worker, words, talking) }, 201);
  });

  on("POST", "/requests/:id/say", "requests.check", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    const { words } = check(SaySchema, await json(c));
    await gate.words(worker, "note", words);
    if (!(await talks(c))) {
      throw new DesignRefused("no-engine", "The desk can't answer now, so pick the answers below.");
    }
    await spend(db, "drafts", worker.id);
    await store.say(worker, id, words);
    return show(c, id);
  });

  on("PUT", "/requests/:id/answers", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.answer(c.get("worker"), id, check(AnswerSchema, await json(c)));
    return show(c, id);
  });

  on("POST", "/requests/:id/send", "requests.check", async (c) => {
    const id = param(c, "id");
    const { sponsor } = check(SendSchema, await json(c));
    await store.send(c.get("worker"), id, sponsor, await talks(c));
    return show(c, id);
  });

  on("POST", "/requests/:id/reuse", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.reuse(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/join", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.join(c.get("worker"), id, check(JoinSchema, await json(c)).request);
    return show(c, id);
  });

  on("POST", "/requests/:id/withdraw", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.withdraw(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/notes", "requests.message", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    const { words } = check(SaySchema, await json(c));
    await gate.words(worker, "note", words);
    await store.note(worker, id, words, await talks(c));
    return show(c, id);
  });

  on("POST", "/requests/:id/decide", "requests.back", async (c) => {
    if (!fresh(c)) return stale(c);
    const id = param(c, "id");
    const by = check(DecideSchema, await json(c));
    await gate.words(c.get("worker"), "note", by.reasons);
    await store.decide(c.get("worker"), id, by, by.result === "go-ahead" && (await talks(c)));
    return show(c, id);
  });

  // The business case, once it's backed (cases.ts).
  on("POST", "/requests/:id/case/take", "cases.write", async (c) => {
    const id = param(c, "id");
    await store.takeCase(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/case/release", "cases.write", async (c) => {
    const id = param(c, "id");
    await store.releaseCase(c.get("worker"), id);
    // It may not be theirs to see any more.
    return c.json({ ok: true });
  });

  on("POST", "/requests/:id/case/draft", "cases.write", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    if (!(await talks(c))) {
      throw new DesignRefused("no-engine", "The desk can't draft it now, so write it below.");
    }
    await spend(db, "drafts", worker.id);
    await store.draftCase(worker, id);
    return show(c, id);
  });

  on("PUT", "/requests/:id/case", "cases.write", async (c) => {
    const id = param(c, "id");
    const page = check(CaseSchema, await json(c));
    await gate.words(c.get("worker"), "note", wordsIn(page));
    await store.saveCase(c.get("worker"), id, page);
    return show(c, id);
  });

  on("POST", "/requests/:id/case/send", "cases.write", async (c) => {
    const id = param(c, "id");
    await store.sendCase(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/case/return", "cases.sign", async (c) => {
    const id = param(c, "id");
    const { words } = check(SaySchema, await json(c));
    await gate.words(c.get("worker"), "note", words);
    await store.returnCase(c.get("worker"), id, words);
    return show(c, id);
  });

  on("POST", "/requests/:id/case/sign", "cases.sign", async (c) => {
    if (!fresh(c)) return stale(c);
    const id = param(c, "id");
    await store.signCase(c.get("worker"), id);
    return show(c, id);
  });

  // What comes after it: the approvals, the requirements and the design (request-design.ts).
  on("POST", "/requests/:id/approvals", "approvals.record", async (c) => {
    const id = param(c, "id");
    const said = check(ApprovalSchema, await json(c));
    await gate.words(c.get("worker"), "note", said.who ?? "", said.note);
    await store.recordApproval(c.get("worker"), id, said);
    return show(c, id);
  });

  on("PUT", "/requests/:id/requirements", "requirements.write", async (c) => {
    const id = param(c, "id");
    const some = check(RequirementsSchema.partial(), await json(c));
    await gate.words(c.get("worker"), "note", ...Object.values(some).filter(Boolean));
    await store.saveRequirements(c.get("worker"), id, some);
    return show(c, id);
  });

  on("POST", "/requests/:id/requirements/finish", "requirements.write", async (c) => {
    const id = param(c, "id");
    await store.finishRequirements(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/design/take", "designs.submit", async (c) => {
    const id = param(c, "id");
    await store.pickUp(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/design", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    const draft = await store.startDesign(worker, id, (tx) => requests(tx).open(worker, id));
    return c.json({ draft }, 201);
  });

  // Running it, building it and showing it works (delivery.ts).
  on("POST", "/requests/:id/project/take", "projects.run", async (c) => {
    const id = param(c, "id");
    await store.takeProject(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/build/take", "builds.run", async (c) => {
    const id = param(c, "id");
    await store.takeBuild(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/changes", "builds.run", async (c) => {
    const id = param(c, "id");
    const { words } = check(ChangeSchema, await json(c));
    await gate.words(c.get("worker"), "note", words);
    await store.raiseChange(c.get("worker"), id, words);
    return show(c, id);
  });

  on("POST", "/requests/:id/changes/:change/answer", "builds.answer", async (c) => {
    const id = param(c, "id");
    const said = check(AnswerChangeSchema, await json(c));
    await gate.words(c.get("worker"), "note", said.answer);
    await store.answerChange(c.get("worker"), id, param(c, "change"), said);
    return show(c, id);
  });

  on("PUT", "/requests/:id/musts/:n", "builds.link", async (c) => {
    const id = param(c, "id");
    const link = check(LinkSchema, await json(c));
    await gate.words(c.get("worker"), "note", "section" in link ? link.section : link.test);
    await store.link(c.get("worker"), id, Number(param(c, "n")), link);
    return show(c, id);
  });

  on("GET", "/requests/:id/pages/:page", "requests.read", async (c) => {
    const worker = c.get("worker");
    const request = await store.open(worker, param(c, "id"));
    const which = STAGE_PAGES.find((each) => each === param(c, "page"));
    // Only the build pack needs the design's words, and whoever can open the request can build from it.
    const design = which === "build" ? request?.delivery?.design : null;
    const signed = design ? await store.signedWords(worker.orgId, design.id) : null;
    const text = request && which ? stagePage(request, which, signed) : null;
    if (!request || !which || !text) return c.json({ error: "No such page." }, 404);
    const file = await pdfFile(text, {
      title: STAGE_NAMES[which],
      brand: await brandOf(db, worker.orgId),
      edge: `${STAGE_NAMES[which]} for ${request.id}. Uncontrolled copy: the current one is in arch-desk.`,
    });
    c.header("Content-Type", "application/pdf");
    c.header(
      "Content-Disposition",
      `attachment; filename="${request.id} ${STAGE_NAMES[which]}.pdf"`,
    );
    return c.body(file);
  });
}
