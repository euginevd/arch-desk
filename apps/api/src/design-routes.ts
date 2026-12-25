import { ARCHITECTS, ASK_ABOUT } from "@arch-desk/architecture";
import {
  DESIGN_LIMITS,
  SEARCH_LIMITS,
  type DesignFile,
  changesBetween,
  copyOf,
  intake,
  wordFile,
  readAnyFile,
  tooLong,
  gate as stopsIn,
  whyNot,
  WHAT_TO_ADD,
} from "@arch-desk/checks";
import { compareDiagrams } from "@arch-desk/diagrams";
import { readDesignRepo, type RepoReader } from "@arch-desk/engine";
import {
  LevelSchema,
  Line,
  Paragraph,
  RuleIdSchema,
  type RulesVersion,
  STAGES,
} from "@arch-desk/schemas";
import { z } from "zod";
import { waitingFor } from "./budget.ts";
import { designSearch, type SearchAnswer } from "./design-search.ts";
import { designView } from "./design-view.ts";
import { progressOf } from "./design-progress.ts";
import { DESIGN_REVIEW, DesignRefused, designs, type Submission, sha256 } from "./designs.ts";
import { handovers } from "./handovers.ts";
import { diagramIn, drawnIn } from "./drawn.ts";
import { inTodaysWords } from "./old-words.ts";
import { brandOf } from "./brand.ts";
import { pdfFile } from "./pdf-file.ts";
import { WORD_TYPE } from "./template-routes.ts";
import type { FileStore } from "./files.ts";
import { inputGate } from "./gate.ts";
import { feedback } from "./feedback.ts";
import { NotInstalled, REPO_REF } from "./github.ts";
import { engineStatus } from "./jobs.ts";
import { spend } from "./limits.ts";
import { failureOf, log } from "./log.ts";
import { MAX_QUESTIONS, NO_ENGINE, questions } from "./questions.ts";
import type { Worker } from "./roles.ts";
import { BadBody, check, json, opensDesign, param, SIGNED, teamsSeen, Words } from "./work.ts";
import type { RulesDeps } from "./rules.ts";
import { RepoNameSchema } from "./system-routes.ts";
import type { WorkDeps } from "./work-routes.ts";
import type { On, WorkContext } from "./work.ts";

// Designs: taking one in, the board, the review page, and what people say about its findings.

const NewDesignSchema = z.object({
  name: Words(300),
  /** Only needed by someone on more than one team. */
  team: z.string().optional(),
  aiSystem: z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]),
  stage: z.enum(STAGES).default("design"),
});
const SearchSchema = z.strictObject({ words: Words(SEARCH_LIMITS.words) });
const VersionSchema = NewDesignSchema.pick({ stage: true });
const RepoSchema = z.object({
  repo: RepoNameSchema,
  branch: z.string().trim().default("main").pipe(z.string().regex(REPO_REF, "Give a branch.")),
  path: z.string().trim().min(1).max(300).optional(),
});
const VersionNumber = z
  .string()
  .regex(/^[1-9]\d{0,5}$/, "Give a version's number.")
  .transform(Number);
const FixedSchema = z.discriminatedUnion("fixed", [
  z.strictObject({ fixed: z.literal(true), note: Words(1000) }),
  /** Takes it back. */
  z.strictObject({ fixed: z.literal(false) }),
]);
const AskSchema = z.strictObject({
  about: z.enum(ASK_ABOUT),
  /** In the person's own words. Without it, the agent answers "why" or "what would fix it". */
  question: Words(500).optional(),
  /** Needed only to pick one, when more than one raised it. */
  agent: z.enum(ARCHITECTS).optional(),
});
const MarkSchema = z
  .strictObject({ right: z.boolean(), note: Words(1000).optional() })
  .refine((mark) => mark.right || mark.note, {
    path: ["note"],
    message: "Say what's wrong with it",
  });
const MissSchema = z.strictObject({
  rule: RuleIdSchema.nullable(),
  level: LevelSchema,
  agent: z.enum(ARCHITECTS),
  title: Line,
  where: Line,
  quote: Paragraph,
  why: Paragraph,
  fix: Paragraph.nullable().default(null),
});

/** Stores the files of a design that's been checked. */
type Keep = () => Promise<Submission["files"]>;

/** The files in a form, read, and a way to keep them once the rest of it is right. */
export async function readFiles(form: { files?: unknown }, store: FileStore, orgId: string) {
  const sent = [form.files].flat().filter((each): each is File => each instanceof File);
  if (!sent.length) throw new BadBody("Add at least one file.");
  if (sent.length > DESIGN_LIMITS.files) {
    throw new BadBody(`Send ${DESIGN_LIMITS.files} files at most.`);
  }
  const names = sent.map((file) => file.name.replace(/^.*[\\/]/, "").slice(-200));
  if (new Set(names).size < names.length) throw new BadBody("Two files have the same name.");
  const read: DesignFile[] = [];
  const sizes: { name: string; bytes: Uint8Array }[] = [];
  for (const [i, file] of sent.entries()) {
    const name = names[i] ?? "design";
    const bytes = new Uint8Array(await file.arrayBuffer());
    read.push(await readAnyFile(name, bytes));
    sizes.push({ name, bytes });
  }
  const keep: Keep = () =>
    Promise.all(
      sizes.map(async ({ name, bytes }) => ({ name, ...(await store.put(orgId, bytes)) })),
    );
  return { names, read, keep, sent: sizes };
}

export function designRoutes(on: On, deps: WorkDeps) {
  const store = designs(deps.db);
  const view = designView(deps.db, deps.terms);
  const search = designSearch(deps.db);
  const said = feedback(deps.db);
  const asks = questions(deps.db, deps.terms);
  const gate = inputGate(deps.db);

  const opens = (worker: Worker, id: string) => opensDesign(store, worker, id);
  const noDesign = (c: WorkContext) => c.json({ error: "No such design." }, 404);

  /** Intake's answer, refused when there's more than the agents can be given, or the gate stops it. */
  async function whole<T extends { text: string }>(
    who: Worker,
    found: T,
    files: readonly DesignFile[],
  ): Promise<T> {
    if (found.text.length > DESIGN_LIMITS.text) {
      throw new BadBody(tooLong("That", found.text.length));
    }
    if (!found.text) throw new BadBody("There's nothing in there to read.");
    // Sent straight in, so nobody has said it's a false alarm. A draft is where they can.
    const unseen = files.flatMap((file) => file.unseen ?? []);
    const buried = files.flatMap((file) => file.buried ?? []);
    const stops = stopsIn(found.text, unseen, buried);
    if (whyNot(stops[0])) {
      await gate.record(who, "design", stops);
      const [{ says, shown } = { says: "", shown: "" }] = stops;
      throw new BadBody(
        `${says} (${shown}) looks to be in there, so nothing was saved. Take it out and send it again, or upload it from Home if it's a false alarm.`,
      );
    }
    return found;
  }

  /** Reads what was sent, and runs intake on it. No model is called. */
  async function read(
    c: WorkContext,
  ): Promise<{ fields: unknown; submission: Omit<Submission, "stage" | "byId">; keep: Keep }> {
    const worker = c.get("worker");
    const { orgId, id } = worker;
    await spend(deps.db, "uploads", id);
    if (c.req.header("Content-Type")?.startsWith("multipart/form-data")) {
      const form = await c.req.parseBody({ all: true });
      const { names, read, keep } = await gate.reading(worker, () =>
        readFiles(form, deps.files, orgId),
      );
      await gate.marking(worker, read);
      const found = await whole(worker, intake(read), read);
      const kind = read.every((file) => file.diagram)
        ? ("diagram" as const)
        : ("document" as const);
      return {
        fields: form,
        submission: {
          ...found,
          source: { kind, files: names, sha256: sha256(found.text) },
          files: [],
          steering: [],
        },
        // Kept only once the rest of what was sent is right, so a refused design leaves nothing.
        keep,
      };
    }
    const fields = await json(c);
    const { repo, branch, path } = check(RepoSchema, fields);
    const { commit, reader } = await openRepo(deps.rules, worker.orgId, repo, branch);
    const files = await gate.reading(worker, () => readDesignRepo(reader, path));
    await gate.marking(worker, files);
    const found = await whole(worker, intake(files), files);
    return {
      fields,
      submission: {
        ...found,
        steering: [],
        source: { kind: "repo", repo, commit, files: files.map((file) => file.name) },
        files: [],
      },
      keep: () => Promise.resolve([]),
    };
  }

  /** Why a whole design's review can't start yet, or the rules it would start with. */
  async function ready(
    orgId: string,
  ): Promise<{ waiting: string } | { waiting: null; rules: RulesVersion }> {
    const stop = await deps.terms.stop(orgId);
    if (stop) return { waiting: stop };
    const inUse = await deps.rules.rules.inUse(orgId);
    return inUse
      ? { waiting: null, rules: inUse.version }
      : { waiting: "No rules are published yet, so the review can't start." };
  }

  /**
   * Before anything is saved: refuses it while arch-desk is still being set up, then counts the
   * review it's about to start.
   */
  async function countReview(c: WorkContext, missing: readonly unknown[]) {
    const { orgId, id } = c.get("worker");
    if (!(await deps.rules.rules.published(orgId))) {
      throw new DesignRefused(
        "not-ready",
        "arch-desk is still being set up. You can send this in once an admin publishes your standards.",
      );
    }
    if (!missing.length && !(await ready(orgId)).waiting) await spend(deps.db, "reviews", id);
  }

  /**
   * Starts every complete design that was waiting for rules. They're published by now, so a design
   * that won't start is only logged: a reviewer can still start it from its page.
   */
  async function startWaiting(orgId: string) {
    try {
      const now = await ready(orgId);
      if (now.waiting !== null) return;
      for (const { id, version } of await store.unstarted(orgId)) {
        await store.startReview(orgId, id, version, now.rules).catch((error: unknown) => {
          log("waiting-design-not-started", { design: id, ...failureOf(error) });
        });
      }
    } catch (error) {
      log("waiting-designs-not-started", failureOf(error));
    }
  }

  /** What the person hears back: accepted, or what to add. */
  async function received(c: WorkContext, saved: { id: string; version: number }) {
    const { orgId } = c.get("worker");
    c.set("madeDesign", saved.id);
    const at = await store.version(orgId, saved.id, saved.version);
    if (!at) throw new Error("The design wasn't saved");
    if (at.missing.length) {
      return c.json(
        {
          ...saved,
          missing: at.missing,
          add: at.missing.map((part) => WHAT_TO_ADD[part]),
          review: null,
        },
        201,
      );
    }
    const now = await ready(orgId);
    if (now.waiting !== null) {
      const { waiting } = now;
      return c.json({ ...saved, missing: [], add: [], review: null, waiting }, 201);
    }
    const review = await store.startReview(orgId, saved.id, saved.version, now.rules);
    // Queued either way. Over the monthly budget it waits there, and the person hears why.
    const waiting = await waitingFor(deps.db, { kind: DESIGN_REVIEW, ref: review.id });
    return c.json(
      { ...saved, missing: [], add: [], review: { id: review.id, status: review.status }, waiting },
      201,
    );
  }

  on("GET", "/designs", "designs.read", async (c) => {
    const worker = c.get("worker");
    return c.json(await store.list(worker.orgId, teamsSeen(worker)));
  });

  // For oversight. It leaves out the document, the findings and the draft, which stay with the team
  // and its reviewers.
  on("GET", "/designs/progress", "designs.progress", async (c) =>
    c.json(await progressOf(store, c.get("worker").orgId)),
  );

  // Words inside the designs this person can open. It's a POST so they stay out of addresses, which
  // proxies and browsers keep.
  on("POST", "/designs/search", "designs.read", async (c) => {
    const worker = c.get("worker");
    const { words } = check(SearchSchema, await json(c));
    await spend(deps.db, "searches", worker.id);
    const answer: SearchAnswer = await search.find(worker, words);
    return c.json(answer);
  });

  on("POST", "/designs", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const { fields, submission, keep } = await read(c);
    const { name, team, aiSystem, stage } = check(NewDesignSchema, fields);
    const own = team ? worker.teams.find((each) => each.id === team) : worker.teams[0];
    if (!own || (!team && worker.teams.length > 1)) {
      return c.json({ error: team ? "You're not on that team." : "Say which team it's for." }, 400);
    }
    await gate.words(worker, "design", name);
    const design = { name, teamId: own.id, aiSystem };
    await countReview(c, submission.missing);
    const sent = { ...submission, files: await keep(), stage, byId: worker.id };
    return received(c, await store.submit(worker.orgId, design, sent));
  });

  // The review page. It's polled while the agents work, so it answers 304 from one small query when
  // nothing has changed. The web app sends back the ETag it was given, as If-None-Match.
  on("GET", "/designs/:id", "designs.read", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    if (!(await opens(worker, id))) return noDesign(c);
    const asked = c.req.query("version");
    const version = asked === undefined ? undefined : check(VersionNumber, asked);
    const tag = await view.tag(worker, id, version);
    c.header("ETag", tag);
    if (c.req.header("If-None-Match") === tag) return c.body(null, 304);
    const design = await view.open(worker, id, version);
    return design ? c.json(design) : noDesign(c);
  });

  // Giving a design to another reviewer.
  const handing = handovers(deps.db);
  on("GET", "/designs/:id/reviewers", "designs.hand-over", async (c) => {
    const { orgId } = c.get("worker");
    const id = param(c, "id");
    if (!(await opensDesign(store, c.get("worker"), id))) {
      return c.json({ error: "No such design." }, 404);
    }
    return c.json(await handing.choices(orgId, id));
  });
  on("POST", "/designs/:id/reviewer", "designs.hand-over", async (c) => {
    const { to } = check(z.strictObject({ to: Words(100) }), await json(c));
    return c.json(await handing.hand(c.get("worker"), param(c, "id"), to));
  });

  // What's different from the last version that was signed, or from the one before when none was, so
  // a reviewer who has read that one starts with what's new.
  on("GET", "/designs/:id/versions/:version/changes", "designs.read", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    if (!(await opens(worker, id))) return noDesign(c);
    const number = check(VersionNumber, param(c, "version"));
    const before = (await store.versions(worker.orgId, id)).filter((each) => each.version < number);
    const signed = before.find((each) => each.decision && SIGNED.includes(each.decision.status));
    const from = signed ?? before[0];
    const [was, is] = await Promise.all([
      from && store.version(worker.orgId, id, from.version),
      store.version(worker.orgId, id, number),
    ]);
    if (!is) return noDesign(c);
    // Nothing to compare with, or the words are gone.
    if (!was?.text || !is.text) return c.json({ since: null, changes: [] });
    return c.json({
      since: { version: was.version, signed: signed !== undefined },
      changes: changesBetween(was.text, is.text),
      // In words, box by box. Null when either has no diagram that can be read.
      diagram: compareDiagrams(diagramIn(was.text), diagramIn(is.text)),
    });
  });

  // A copy to share. It says which version it is and who approved it, so an old one can be spotted.
  for (const type of ["markdown", "word", "pdf"] as const) {
    on("GET", `/designs/:id/versions/:version/document/${type}`, "designs.read", async (c) => {
      const worker = c.get("worker");
      const id = param(c, "id");
      if (!(await opens(worker, id))) return noDesign(c);
      const number = check(VersionNumber, param(c, "version"));
      const page = await view.open(worker, id, number);
      const kept = await store.version(worker.orgId, id, number);
      if (!page || !kept) return noDesign(c);
      if (page.textDeleted) return c.json({ error: "That version's words were deleted." }, 404);
      const { decision } = page;
      const signed = decision?.status === "signed" || decision?.status === "superseded";
      const text = copyOf(inTodaysWords(kept.text), {
        ...{ design: id, name: page.name, version: number },
        status: !signed
          ? `${page.status.says}, not approved`
          : `Approved${decision.says?.conditions.length ? " with conditions" : ""}${decision.status === "superseded" ? ", since replaced" : ""}`,
        approvedBy:
          signed && decision.decided
            ? `${decision.decided.by}, ${longDate(decision.decided.at)}`
            : null,
        conditions: signed
          ? (decision.says?.conditions ?? []).map(
              (each, i) =>
                `${String(i + 1)}. ${each.text} (${each.owner}, by ${longDate(each.dueOn)})`,
            )
          : [],
      });
      const [end, mime] = {
        markdown: ["md", "text/markdown; charset=utf-8"] as const,
        word: ["docx", WORD_TYPE] as const,
        pdf: ["pdf", "application/pdf"] as const,
      }[type];
      c.header("Content-Type", mime);
      c.header(
        "Content-Disposition",
        `attachment; filename*=UTF-8''${encodeURIComponent(`SD ${page.name} v${String(number)}.${end}`).replace(/['()*]/g, "")}`,
      );
      if (type === "markdown") return c.body(text);
      const brand = await brandOf(deps.db, worker.orgId);
      if (type === "word") return c.body(wordFile(text, await drawnIn(text), brand));
      return c.body(
        await pdfFile(text, {
          title: `${page.name}, version ${String(number)}`,
          drawn: await drawnIn(text),
          brand,
          edge: `${id}, version ${String(number)}. Uncontrolled copy: the approved version is in arch-desk.`,
        }),
      );
    });
  }

  // A file as it was sent. It's only ever saved, never shown in the browser: anyone can send one.
  on("GET", "/designs/:id/versions/:version/files/:sha256", "designs.read", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    if (!(await opens(worker, id))) return noDesign(c);
    const all = await store.files(id, check(VersionNumber, param(c, "version")));
    const file = all.find((each) => each.sha256 === param(c, "sha256"));
    const bytes = file && (await deps.files.get(worker.orgId, file.sha256).catch(() => null));
    if (!bytes) return c.json({ error: "That file isn't kept any more." }, 404);
    c.header("Content-Type", "application/octet-stream");
    c.header("X-Content-Type-Options", "nosniff");
    c.header(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, "")}`,
    );
    return c.body(new Uint8Array(bytes));
  });

  on("POST", "/designs/:id/versions", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const id = c.req.param("id") ?? "";
    const team = await store.teamOf(worker.orgId, id);
    // Only its own team sends a new version, even when the person can see others.
    if (!worker.teams.some((own) => own.id === team)) return noDesign(c);
    const { fields, submission, keep } = await read(c);
    const { stage } = check(VersionSchema, fields);
    await countReview(c, submission.missing);
    const sent = { ...submission, files: await keep(), stage, byId: worker.id };
    return received(c, await store.resubmit(worker.orgId, id, sent));
  });

  // Carries on a stopped review, or starts one that was waiting for rules to be published.
  on("POST", "/designs/:id/carry-on", "reviews.carry-on", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const id = param(c, "id");
    const now = await ready(orgId);
    if (now.waiting !== null) throw new DesignRefused("not-ready", now.waiting);
    await spend(deps.db, "reviews", byId);
    const at = await store.version(orgId, id);
    const [design] = at ? await store.list(orgId, undefined, id) : [];
    if (at && design && !design.review && !at.missing.length) {
      await store.startReview(orgId, id, at.version, now.rules);
    } else {
      await store.carryOn(orgId, id, byId);
    }
    return c.json({ status: "queued" });
  });

  /** The review a finding or a missed problem is in, once the person may open its design. */
  async function reviewOf(c: WorkContext) {
    const worker = c.get("worker");
    const review = await store.review(worker.orgId, param(c, "review"));
    return review && (await opens(worker, review.designId)) ? review : null;
  }
  const noReview = (c: WorkContext) => c.json({ error: "No such review." }, 404);
  const findingAt = (c: WorkContext) => ({
    reviewId: param(c, "review"),
    findingId: param(c, "finding"),
  });

  // The project team says a finding is fixed. It's a claim: the finding stays open until the next
  // version's review has looked.
  on("PUT", "/reviews/:review/findings/:finding/fixed", "findings.claim-fixed", async (c) => {
    const { orgId, id: byId, teams } = c.get("worker");
    const review = await reviewOf(c);
    const team = review && (await store.teamOf(orgId, review.designId));
    // Only its own team can say so, even when the person can see others.
    if (!teams.some((own) => own.id === team)) return noReview(c);
    const body = check(FixedSchema, await json(c));
    if (body.fixed) await gate.words(c.get("worker"), "note", body.note);
    await said.claimFixed(orgId, findingAt(c), { note: body.fixed ? body.note : null, byId });
    return c.body(null, 204);
  });

  on("GET", "/reviews/:review/findings/:finding/questions", "findings.ask", async (c) => {
    const review = await reviewOf(c);
    if (!review) return noReview(c);
    const { running, hasModel } = await engineStatus(deps.db);
    const list = await asks.list(review.orgId, review.id, param(c, "finding"));
    const stop = await deps.terms.stop(review.orgId);
    const open = running && hasModel && !stop;
    return c.json({
      questions: list,
      left: Math.max(0, MAX_QUESTIONS - list.length),
      asking: { open, says: open ? null : (stop ?? NO_ENGINE) },
    });
  });

  on("POST", "/reviews/:review/findings/:finding/questions", "findings.ask", async (c) => {
    const review = await reviewOf(c);
    if (!review) return noReview(c);
    const { about, question, agent } = check(AskSchema, await json(c));
    await gate.words(c.get("worker"), "question", question);
    const asked = await asks.ask(review.orgId, findingAt(c), {
      about,
      question: question ?? null,
      agent,
      byId: c.get("worker").id,
    });
    return c.json(asked, 202);
  });

  // Feedback on the agents. It changes neither the finding nor the decision.
  on("PUT", "/reviews/:review/findings/:finding/mark", "findings.mark", async (c) => {
    if (!(await reviewOf(c))) return noReview(c);
    const { orgId, id: byId } = c.get("worker");
    const { right, note } = check(MarkSchema, await json(c));
    await said.mark(orgId, findingAt(c), { right, note: note ?? null, byId });
    return c.body(null, 204);
  });

  on("POST", "/reviews/:review/misses", "findings.mark", async (c) => {
    const review = await reviewOf(c);
    if (!review) return noReview(c);
    const miss = check(MissSchema, await json(c));
    return c.json(await said.recordMiss(review.orgId, review.id, miss, c.get("worker").id), 201);
  });

  on("GET", "/misses", "findings.mark", async (c) =>
    c.json(await said.misses(c.get("worker").orgId)),
  );

  // A draft test design for evals/, to rewrite as made-up first.
  on("GET", "/misses/:id/export", "findings.mark", async (c) => {
    const id = param(c, "id");
    const draft = await said.exportMiss(c.get("worker").orgId, id);
    if (!draft) return c.json({ error: "No such missed problem." }, 404);
    c.header("Content-Disposition", `attachment; filename="${draft.miss}-test-design.json"`);
    return c.json(draft);
  });

  return { countReview, received, startWaiting };
}

/** A design's repo at the commit the branch points at now, read only. */
async function openRepo(
  deps: RulesDeps,
  orgId: string,
  repo: string,
  branch: string,
): Promise<{ commit: string; reader: RepoReader }> {
  const github = await deps.github(orgId);
  if (!github) throw new NotInstalled("GitHub isn't connected yet.");
  const { commit, reader } = await github.rules(repo, branch, await github.installation(repo));
  return {
    commit,
    reader: {
      async list(path) {
        const found = await reader.list(path);
        // A link could point anywhere, so it's left out.
        return typeof found === "string"
          ? []
          : found.flatMap(({ name, type }) =>
              type === "file" || type === "folder"
                ? [{ name, type: type === "file" ? ("file" as const) : ("dir" as const) }]
                : [],
            );
      },
      read: (path) => reader.read(path),
    },
  };
}

const longDate = (at: string) =>
  new Date(at).toLocaleDateString("en-AU", { dateStyle: "long", timeZone: "Australia/Sydney" });
