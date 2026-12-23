import { STAGES } from "@arch-desk/schemas";
import { z } from "zod";
import { spend } from "./limits.ts";
import type { Worker } from "./roles.ts";
import { ReviewRefused, savedReviews } from "./saved-reviews.ts";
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

  /** A project team loads its own. A named architect loads for any of them. */
  const teamsFor = async (worker: Worker) =>
    worker.roles.includes("named_architect") ? store.teams(worker.orgId) : [...worker.teams];

  async function sent(c: WorkContext) {
    await spend(deps.db, "uploads", c.get("worker").id);
    const form = await c.req.parseBody().catch(() => ({ file: "" }));
    if (!(form.file instanceof File)) throw new BadBody("Add the review.json file.");
    return { form, bytes: new Uint8Array(await form.file.arrayBuffer()) };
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
