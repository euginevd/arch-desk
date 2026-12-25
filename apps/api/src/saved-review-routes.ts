import { STAGES } from "@arch-desk/schemas";
import { z } from "zod";
import { gate as stopsIn, whyNot } from "@arch-desk/checks";
import { inputGate, wordsIn } from "./gate.ts";
import { spend } from "./limits.ts";
import { signs, type Worker } from "./roles.ts";
import { type ReadReview, ReviewRefused, savedReviews } from "./saved-reviews.ts";
import { BadBody, check, Words } from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";
import type { On, WorkContext } from "./work.ts";

// Loading a review made in a coding agent. The first route only looks at the file, so the person
// sees what's in it. The second checks it all again, and saves it.

const YesNo = z.enum(["true", "false"]).transform((value) => value === "true");
const LoadSchema = z.object({
  stage: z.enum(STAGES),
  /** These three are only for a new design. */
  name: Words(300).optional(),
  team: z.string().max(100).optional(),
  aiSystem: YesNo.optional(),
  /** Keeps it apart from an earlier design with the same name. */
  separate: YesNo.default(false),
});

export function savedReviewRoutes(on: On, deps: WorkDeps) {
  const store = savedReviews(deps.db);
  const gate = inputGate(deps.db);

  /** A project team loads its own. A reviewer loads for any of them. */
  const teamsFor = async (worker: Worker) =>
    signs(worker) ? store.teams(worker.orgId) : [...worker.teams];

  async function sent(c: WorkContext) {
    await spend(deps.db, "uploads", c.get("worker").id);
    const form = await c.req.parseBody().catch(() => ({ file: "" }));
    if (!(form.file instanceof File)) throw new BadBody("Add the review.json file.");
    return { form, bytes: new Uint8Array(await form.file.arrayBuffer()) };
  }
  /** Nothing in the file has been through the gate, and Ask the desk can read it once it's loaded. */
  async function checkWords(worker: Worker, { review }: ReadReview) {
    const { design, answers, earlier } = review;
    await gate.marking(worker, [{ name: "review.json", text: design.text }]);
    const words = [design.name, design.text, ...wordsIn([answers, earlier.findings])];
    const stops = words.flatMap((each) => stopsIn(each));
    const [first] = stops;
    if (!first || whyNot(first) === null) return;
    await gate.record(worker, "upload", stops);
    throw new BadBody(
      `${first.says} (${first.shown}) looks to be in there, so nothing was saved. Take it out of the design, and review it again.`,
    );
  }

  /** Says everything that's wrong with a file, not only the first thing. */
  const saying = async (c: WorkContext, work: () => Promise<Response>) => {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof ReviewRefused)) throw error;
      return c.json({ error: error.message, problems: error.problems }, 400);
    }
  };

  on("POST", "/saved-reviews/check", "reviews.load", (c) =>
    saying(c, async () => {
      const worker = c.get("worker");
      const { bytes } = await sent(c);
      const read = await store.read(worker.orgId, bytes);
      await checkWords(worker, read);
      const teams = await teamsFor(worker);
      return c.json({
        ...store.summary(read),
        /** The design it would be the next version of. */
        joins: await store.earlierOne(
          worker.orgId,
          read.review,
          teams.map((team) => team.id),
        ),
        teams,
      });
    }),
  );

  on("POST", "/saved-reviews", "reviews.load", (c) =>
    saying(c, async () => {
      const worker = c.get("worker");
      const { form, bytes } = await sent(c);
      const { stage, team, name, aiSystem, separate } = check(LoadSchema, form);
      const teamIds = (await teamsFor(worker)).map((each) => each.id);
      if (team !== undefined && !teamIds.includes(team)) {
        throw new BadBody("You can't load a review for that team.");
      }
      const read = await store.read(worker.orgId, bytes);
      await checkWords(worker, read);
      await gate.words(worker, "design", name);
      const file = { name: "review.json", ...(await deps.files.put(worker.orgId, bytes)) };
      const loaded = await store.load(worker.orgId, {
        read,
        file,
        byId: worker.id,
        stage,
        teamIds,
        isNew: { teamId: team, aiSystem, name },
        separate,
      });
      c.set("madeDesign", loaded.id);
      return c.json(loaded, 201);
    }),
  );
}
