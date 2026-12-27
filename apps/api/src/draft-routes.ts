import {
  DESIGN_LIMITS,
  gate as stopsIn,
  whyNot,
  type DesignFile,
  intake,
  joined,
  lineUp,
  referenceIn,
  tooLong,
  SECTION_IDS,
  wordFile,
} from "@arch-desk/checks";
import { z } from "zod";
import { readFiles } from "./design-routes.ts";
import { DesignRefused, designs, sha256 } from "./designs.ts";
import { drawnIn } from "./drawn.ts";
import { draftHelpRoutes } from "./draft-help.ts";
import { drafts, type Returned, startedFrom } from "./drafts.ts";
import { draftPictures, type Taken } from "./draft-pictures.ts";
import { inputGate } from "./gate.ts";
import { openPictures, pictureRoutes } from "./picture-routes.ts";
import { spend } from "./limits.ts";
import { rewrittenByCode } from "./rewrite.ts";
import type { Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { brandOf } from "./brand.ts";
import { WORD_TYPE } from "./template-routes.ts";
import {
  BadBody,
  check,
  json,
  type On,
  opensDesign,
  param,
  SIGNED,
  Words,
  type WorkContext,
} from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";

// Solution designs that aren't sent yet: start one from files or from nothing, fill its gaps, sort
// out what shouldn't be in it, take a copy, and send it for review.

const Flag = z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]);
const StartSchema = z.object({
  name: z.string().trim().max(300).default(""),
  team: z.string().optional(),
  aiSystem: Flag.default(false),
  /** The design it's the next version of. */
  design: z.string().max(64).optional(),
  /** Starts from what that design says now, with no new file. */
  fromDesign: Flag.default(false),
  /** The first thing they typed, when it starts as a chat. */
  said: z.string().trim().max(4000).optional(),
});
const DetailsSchema = z.strictObject({ name: Words(300), team: z.string(), aiSystem: z.boolean() });
const SectionSchema = z
  .enum(SECTION_IDS as [string, ...string[]])
  .transform((id) => id as (typeof SECTION_IDS)[number]);
/** What the section said when they opened it, or null for nothing. */
const Was = z.string().max(DESIGN_LIMITS.text).nullable().optional();
const WriteSchema = z.union([
  z.strictObject({
    text: Words(60_000),
    /** The note or the quotes it was written from. "desk" is when the desk wrote it. */
    from: Words(4000).optional(),
    by: z.literal("desk").optional(),
    /** Saved as they type, so they haven't said it's right yet. */
    checked: z.literal(false).optional(),
    was: Was,
  }),
  z.strictObject({ right: z.literal(true), was: Was }),
  z.strictObject({ again: z.literal(true), was: Was }),
  z.strictObject({ notKnown: z.literal(true), note: Words(1000).optional(), was: Was }),
  z.strictObject({ picture: z.literal(true), was: Was }),
]);
const AskSchema = z.strictObject({
  section: SectionSchema.nullable().default(null),
  said: Words(4000).nullable().default(null),
});
const FoundSchema = z.strictObject({
  ids: z.array(z.string().max(64)).min(1).max(200),
  how: z.enum(["remove", "fine"]),
});

const ItemSchema = z.union([
  z.strictObject({ accept: Words(4000).nullable() }),
  z.strictObject({ undo: z.literal(true) }),
  z.strictObject({ todo: z.literal(true) }),
  z.strictObject({ reopen: z.literal(true) }),
  z.strictObject({ notKnown: Words(1000).nullable() }),
]);
const FixSchema = z.strictObject({ said: Words(4000).nullable().default(null) });
const PassSchema = z.strictObject({ to: z.string().min(1).max(64), question: Words(1000) });
const ChooseSchema = z.strictObject({ heading: Words(5000), use: z.enum(["mine", "theirs"]) });
const PieceNumber = z.coerce.number().int().min(0).max(1_000_000);
const FindingId = z.string().regex(/^F-\d{2,3}$/, "Give a finding's id.");

/** Words that say a design uses AI. It's only a first guess: the person is asked when they submit. */
const USES_AI =
  /\b(AI|artificial intelligence|LLMs?|language models?|machine learning|generative|agents|chatbots?)\b/i;

interface Sending {
  countReview: (c: WorkContext, missing: readonly unknown[]) => Promise<void>;
  received: (c: WorkContext, saved: { id: string; version: number }) => Promise<Response>;
}

export function draftRoutes(on: On, deps: WorkDeps, { countReview, received }: Sending) {
  const store = drafts(deps.db, deps.terms, deps.writingHelp);
  const sent = designs(deps.db);
  const gate = inputGate(deps.db);
  const pictures = draftPictures(deps.db, store);
  pictureRoutes(on, deps, store);
  draftHelpRoutes(on, deps, store);

  const teamOf = (worker: Worker, team: string | undefined) => {
    const own = team ? worker.teams.find((each) => each.id === team) : worker.teams[0];
    if (!own) throw new BadBody(team ? "You're not on that team." : "You're not on a team yet.");
    return own.id;
  };

  /**
   * Gets a document that was sent in into the template. One that follows it already goes in as it is,
   * with no AI. For any other, Desk is asked, and when it can't the document stays as it was sent.
   */
  async function intoTemplate(c: WorkContext, id: string) {
    const worker = c.get("worker");
    const now = await store.view(worker, id);
    const words = await store.words(worker, id);
    // Once they've put a finding right in it, it stays as they have it.
    const started = now.resolve.some((each) => each.is === "done");
    if (now.found.length || now.rewrite || now.returned || started || !words.trim()) return now;
    // It asks before it cuts up something that may be the wrong file.
    if (now.doubt) return now;
    const kept = rewrittenByCode(words);
    if (kept) return store.keep(worker, id, kept);
    if (!now.asking.open) return now;
    await spend(deps.db, "drafts", worker.id);
    return store.restyle(worker, id);
  }

  /**
   * The design a file says it's a copy of, when the person can send its next version. What a file
   * says is only a hint, so one that names a design they can't change is a new design like any other.
   */
  async function copyIn(worker: Worker, read: readonly DesignFile[], design: string | undefined) {
    for (const file of read) {
      const names = referenceIn(file.text);
      if (!names || (design && names.design !== design)) continue;
      const team = await sent.teamOf(worker.orgId, names.design);
      if (!team || !worker.teams.some((own) => own.id === team)) continue;
      const [base, latest] = await Promise.all([
        sent.version(worker.orgId, names.design, names.version),
        sent.version(worker.orgId, names.design),
      ]);
      if (base?.text && latest?.text) return { ...names, file, base, latest };
    }
    return null;
  }

  /** Asks Desk for the gaps when it can, and says nothing when it can't: the person writes them. */
  async function fill(c: WorkContext, id: string, said: string | null = null) {
    const worker = c.get("worker");
    const now = await store.view(worker, id);
    const wants = said ?? (now.sections.some((each) => each.state === "empty") ? "" : null);
    if (said && !now.asking.open) {
      return store.write(worker, id, "summary", { text: said });
    }
    if (wants === null || now.found.length || !now.asking.open) return now;
    if (!said && !now.sections.some((each) => each.state === "in-document")) return now;
    await spend(deps.db, "drafts", worker.id);
    return store.ask(worker, id, { section: null, said });
  }

  on("GET", "/drafts", "designs.submit", async (c) => c.json(await store.list(c.get("worker"))));

  on("POST", "/drafts", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const form = c.req.header("Content-Type")?.startsWith("multipart/form-data")
      ? await c.req.parseBody({ all: true })
      : null;
    const input = check(StartSchema, form ?? (await json(c)));
    let design = input.design;
    let { name, aiSystem } = input;
    let teamId = teamOf(worker, input.team);
    /** The next version of a design keeps its name and its team. Only its own team sends one. */
    const nextOf = async (id: string) => {
      const team = await sent.teamOf(worker.orgId, id);
      const [found] = await sent.list(worker.orgId, undefined, id);
      if (!found || !team || !worker.teams.some((own) => own.id === team)) return false;
      ({ name, aiSystem } = found);
      teamId = team;
      return true;
    };
    if (design && !(await nextOf(design))) return c.json({ error: "No such design." }, 404);
    // A name isn't sealed, and it goes to the agents.
    await gate.words(worker, "draft", name, input.said);
    let from = {
      body: "",
      files: [],
      pictures: false,
      unseen: [],
      buried: [],
      marking: null,
    } as Parameters<typeof store.start>[2];
    if (input.design && input.fromDesign && !form) {
      // One each: opening it again carries on where they were.
      const open = await store.openFor(worker, input.design);
      if (open) return c.json(await store.view(worker, open));
      const now = await sent.version(worker.orgId, input.design);
      if (!now || !now.text) throw new BadBody("That version's words have been deleted.");
      from = {
        body: now.text,
        files: await store.filesOf(input.design, now.version),
        pictures: false,
        unseen: [],
        buried: [],
        marking: null,
      };
    }
    let taken: Taken[] = [];
    if (form) {
      await spend(deps.db, "uploads", worker.id);
      const { read, keep, sent } = await gate.reading(worker, () =>
        readFiles(form, deps.files, worker.orgId),
      );
      const marking = await gate.marking(worker, read);
      const copy = await copyIn(worker, read, design);
      let returned: Returned | undefined;
      const start = startedFrom(read);
      if (copy && (await nextOf(copy.design))) {
        design = copy.design;
        const { text, changes } = lineUp(copy.base.text, copy.file.text, copy.latest.text);
        returned = {
          from: copy.version,
          latest: copy.latest.version,
          changes: changes.map((each) => ({ ...each, use: each.clash ? null : "mine" })),
        };
        start.body = joined(read.map((each) => (each === copy.file ? { ...each, text } : each)));
      }
      if (start.body.length > DESIGN_LIMITS.text) {
        throw new BadBody(tooLong("That", start.body.length));
      }
      if (!design && USES_AI.test(start.body)) aiSystem = true;
      taken = await openPictures(sent);
      if (!start.body && !taken.length) throw new BadBody("There's nothing in there to read.");
      from = { ...start, marking, files: await keep(), ...(returned && { returned }) };
    }
    const id = await store.start(
      worker,
      { name, teamId, aiSystem, designId: design ?? null },
      from,
    );
    if (taken.length) await pictures.add(worker, id, taken);
    // Working through findings starts with the findings. Desk writes when it's asked to.
    if (input.fromDesign) return c.json(await store.view(worker, id), 201);
    if (form) return c.json(await intoTemplate(c, id), 201);
    return c.json(await fill(c, id, input.said || null), 201);
  });

  on("GET", "/drafts/:id", "designs.submit", async (c) =>
    c.json(await store.view(c.get("worker"), param(c, "id"))),
  );

  on("PUT", "/drafts/:id", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const { name, team, aiSystem } = check(DetailsSchema, await json(c));
    await gate.words(worker, "draft", name);
    const to = { name, teamId: teamOf(worker, team), aiSystem };
    return c.json(await store.rename(worker, param(c, "id"), to));
  });

  on("DELETE", "/drafts/:id", "designs.submit", async (c) => {
    await store.remove(c.get("worker"), param(c, "id"));
    return c.body(null, 204);
  });

  // Supporting documents, once the draft is open. Nothing's read again: the design stays as it is.
  on("POST", "/drafts/:id/files", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    // Theirs before anything is read or written to the disk.
    const now = await store.view(worker, id);
    if (now.found.length) throw new BadBody("Sort out what was found in your design first.");
    await spend(deps.db, "uploads", worker.id);
    const form = await c.req.parseBody({ all: true });
    const { read, keep, sent } = await gate.reading(worker, () =>
      readFiles(form, deps.files, worker.orgId),
    );
    const marking = await gate.marking(worker, read);
    for (const file of read) {
      const stops = stopsIn(file.text, file.unseen ?? [], file.buried ?? []);
      const [first] = stops;
      if (!first || whyNot(first) === null) continue;
      await gate.record(worker, "upload", stops);
      throw new BadBody(
        `${first.says} (${first.shown}) looks to be in ${file.name}, so it wasn't added. Take it out and add it again.`,
      );
    }
    const taken = await openPictures(sent);
    let added = await store.support(worker, id, read, await keep(), marking);
    // A diagram's own file fills the Diagram section when there's nothing in it.
    const drawing = read.find((each) => each.diagram);
    if (drawing && added.sections.some((each) => each.id === "diagram" && each.state === "empty")) {
      const text = joined([drawing]).replace(/^## Diagram\s+/, "");
      added = await store.write(worker, id, "diagram", { text });
    }
    if (!taken.length) return c.json(added, 201);
    await pictures.add(worker, id, taken);
    return c.json(await store.view(worker, id), 201);
  });
  on("DELETE", "/drafts/:id/files/:name", "designs.submit", async (c) =>
    c.json(await store.unsupport(c.get("worker"), param(c, "id"), param(c, "name"))),
  );

  // Someone on the draft's team, added or taken off by the person who started it.
  for (const method of ["PUT", "DELETE"] as const) {
    on(method, "/drafts/:id/people/:person", "designs.submit", async (c) => {
      const on = method === "PUT";
      return c.json(await store.share(c.get("worker"), param(c, "id"), param(c, "person"), on));
    });
  }

  on("PUT", "/drafts/:id/sections/:section", "designs.submit", async (c) => {
    const section = check(SectionSchema, param(c, "section"));
    const what = check(WriteSchema, await json(c));
    return c.json(await store.write(c.get("worker"), param(c, "id"), section, what, what.was));
  });

  on("POST", "/drafts/:id/ask", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const input = check(AskSchema, await json(c));
    await gate.words(worker, "draft", input.said);
    await spend(deps.db, "drafts", worker.id);
    return c.json(await store.ask(worker, param(c, "id"), input), 202);
  });

  on("POST", "/drafts/:id/found", "designs.submit", async (c) => {
    const { ids, how } = check(FoundSchema, await json(c));
    const id = param(c, "id");
    const now = await store.settle(c.get("worker"), id, ids, how);
    // With nothing left to sort out, Desk can read it.
    return c.json(now.found.length || now.turns.length ? now : await intoTemplate(c, id));
  });

  on("POST", "/drafts/:id/rewrite", "designs.submit", async (c) => {
    const worker = c.get("worker");
    await spend(deps.db, "drafts", worker.id);
    return c.json(await store.restyle(worker, param(c, "id")), 202);
  });
  // Starts from a design that's been signed, one the person can already open.
  on("POST", "/drafts/:id/reuse", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const { design } = check(z.strictObject({ design: z.string().max(64) }), await json(c));
    const opens = await opensDesign(sent, worker, design);
    const signed = opens
      ? (await sent.versions(worker.orgId, design)).find(
          (each) => each.decision && SIGNED.includes(each.decision.status),
        )
      : undefined;
    const from = signed && (await sent.version(worker.orgId, design, signed.version));
    if (!from?.text) return c.json({ error: "No such signed design." }, 404);
    const { version, text } = from;
    return c.json(await store.reuse(worker, param(c, "id"), { id: design, version, text }));
  });
  // For their eyes only: nobody else is told it was asked for, or what it said.
  on("POST", "/drafts/:id/check", "designs.submit", async (c) => {
    const worker = c.get("worker");
    await spend(deps.db, "drafts", worker.id);
    return c.json(await store.check(worker, param(c, "id")), 202);
  });
  // What they changed in a copy they took away: theirs, or what the latest version says.
  on("PUT", "/drafts/:id/changes", "designs.submit", async (c) => {
    const { heading, use } = check(ChooseSchema, await json(c));
    return c.json(await store.choose(c.get("worker"), param(c, "id"), heading, use));
  });
  // Their own words, to read beside Desk's.
  on("GET", "/drafts/:id/original/:section", "designs.submit", async (c) => {
    const section = check(SectionSchema, param(c, "section"));
    return c.json(await store.original(c.get("worker"), param(c, "id"), { section }));
  });
  on("GET", "/drafts/:id/left/:at", "designs.submit", async (c) => {
    const left = check(PieceNumber, param(c, "at"));
    return c.json(await store.original(c.get("worker"), param(c, "id"), { left }));
  });
  on("PUT", "/drafts/:id/left/:at", "designs.submit", async (c) => {
    const at = check(PieceNumber, param(c, "at"));
    const { section } = check(z.strictObject({ section: SectionSchema }), await json(c));
    return c.json(await store.putBack(c.get("worker"), param(c, "id"), at, section));
  });

  on("PUT", "/drafts/:id/findings/:finding", "designs.submit", async (c) => {
    const finding = check(FindingId, param(c, "finding"));
    const what = check(ItemSchema, await json(c));
    return c.json(await store.settleItem(c.get("worker"), param(c, "id"), finding, what));
  });

  // Desk writes the change, from the standard and what the person says.
  on("POST", "/drafts/:id/findings/:finding/fix", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const finding = check(FindingId, param(c, "finding"));
    const { said } = check(FixSchema, await json(c));
    await gate.words(worker, "draft", said);
    await spend(deps.db, "drafts", worker.id);
    return c.json(await store.ask(worker, param(c, "id"), { section: null, said, finding }), 202);
  });

  on("POST", "/drafts/:id/findings/:finding/pass", "designs.submit", async (c) => {
    const finding = check(FindingId, param(c, "finding"));
    const { to, question } = check(PassSchema, await json(c));
    await gate.words(c.get("worker"), "note", question);
    return c.json(await store.pass(c.get("worker"), param(c, "id"), finding, to, question));
  });

  on("GET", "/asks", "designs.submit", async (c) => c.json(await store.asks(c.get("worker"))));
  on("PUT", "/asks/:id", "designs.submit", async (c) => {
    const { answer } = check(z.strictObject({ answer: Words(2000) }), await json(c));
    await gate.words(c.get("worker"), "note", answer);
    await store.answer(c.get("worker"), param(c, "id"), answer);
    return c.body(null, 204);
  });

  for (const type of ["markdown", "word"] as const) {
    on("GET", `/drafts/:id/document/${type}`, "designs.submit", async (c) => {
      const { name, text } = await store.document(c.get("worker"), param(c, "id"));
      const word = type === "word";
      const file = `SD ${name.replace(/[^\p{L}\p{N} ._-]/gu, " ").trim()}.${word ? "docx" : "md"}`;
      const plain = file.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
      c.header(
        "Content-Disposition",
        `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(file)}`,
      );
      c.header("Content-Type", word ? WORD_TYPE : "text/markdown; charset=utf-8");
      if (!word) return c.body(text);
      const brand = await brandOf(deps.db, c.get("worker").orgId);
      return c.body(wordFile(text, await drawnIn(text), brand));
    });
  }

  on("POST", "/drafts/:id/send", "designs.submit", async (c) => {
    const worker = c.get("worker");
    // Nothing goes without their word that it's right. The audit log keeps it, with what they read.
    const { read, follows } = check(
      z.strictObject({
        correct: z.literal(true),
        read: z.string().max(40).optional(),
        /** The approved pattern a low-risk design follows. */
        follows: z.string().max(100).nullish(),
      }),
      await json(c),
    );
    const { draft, text, template, steering } = await store.submission(
      worker,
      param(c, "id"),
      read,
    );
    const found = intake([{ name: "design.md", text }]);
    if (found.missing.length) {
      throw new DesignRefused(
        "not-ready",
        "It still needs a summary, a diagram, data and systems.",
      );
    }
    if (found.text.length > DESIGN_LIMITS.text) {
      throw new BadBody(tooLong("It", found.text.length));
    }
    if (follows) {
      const inUse = await rules(deps.db).inUse(worker.orgId);
      const pattern = inUse?.rules.find((each) => each.id === follows && each.type === "pattern");
      if (!pattern) throw new BadBody("That isn't one of your approved patterns.");
      if (draft.ai_system) throw new BadBody("A design with AI in it always gets the full review.");
    }
    await countReview(c, []);
    await store.claimFixes(worker, draft);
    const submission = {
      ...found,
      source: {
        kind: "document" as const,
        files: draft.files.length ? draft.files.map((file) => file.name) : [`SD ${draft.name}.md`],
        sha256: sha256(found.text),
        confirmed: true as const,
        ...(draft.rewrite && { rewritten: true as const }),
        ...(template && { template }),
      },
      files: draft.files,
      stage: "design" as const,
      byId: worker.id,
      steering,
      follows,
      draftId: draft.id,
    };
    return received(
      c,
      draft.design_id
        ? await sent.resubmit(worker.orgId, draft.design_id, submission)
        : await sent.submit(
            worker.orgId,
            { name: draft.name, teamId: draft.team_id, aiSystem: draft.ai_system },
            submission,
          ),
    );
  });
}
