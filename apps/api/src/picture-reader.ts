import { flowchart } from "@arch-desk/diagrams";
import { lighterCopy } from "@arch-desk/diagrams/picture";
import { type Agent, type LanguageModel, ModelRefused, runAgent } from "@arch-desk/engine";
import { z } from "zod";
import type { Db } from "./db.ts";
import type { PictureStatus } from "./draft-pictures.ts";
import { writerCalled } from "./draft-writer.ts";
import type { JobHandler } from "./loop.ts";
import { secretJson } from "./vault.ts";

// Redraws a picture as a diagram kept as text, in the engine. It's a job of the design writer, which has no tools: it looks, and
// hands back text that code checks can be drawn. Nothing it draws is used until the person says so.

const COULD_NOT = "The desk couldn't redraw that. Try again, or keep it as a picture.";
const NOT_ONE = "That doesn't look like a diagram of boxes and arrows, so it's best kept as it is.";
/** The most a model takes in one picture, with room to spare. */
const MOST_BYTES = 3_500_000;

/** What the agent hands over: a diagram that can be drawn, or that it isn't one. */
export const DrawnSchema = z
  .strictObject({
    is: z.enum(["diagram", "something-else"]),
    code: z.string().trim().min(1).max(8000).nullable(),
    unsure: z.array(z.string().trim().min(1).max(200)).max(12),
  })
  .superRefine(({ is, code }, c) => {
    if (is === "something-else") {
      if (code) c.addIssue({ code: "custom", path: ["code"], message: "Leave it null" });
    } else if (!code || code.includes("```") || !flowchart(code)) {
      c.addIssue({
        code: "custom",
        path: ["code"],
        message:
          'It can\'t be drawn. Start with "flowchart LR", give each box a short id and a label such as api["Claims API"], join them with --> or -->|words|, and use 30 boxes at most',
      });
    }
  });

/** Asks the design writer to redraw one picture. The app and the attacks on it make this one call. */
export async function askToRedraw(given: {
  name: string;
  /** The heading it sat under, in a document. */
  under: string | null;
  /** Our own copy of it, never the file as it came. */
  png: Uint8Array;
  modelFor: (agent: Agent) => LanguageModel;
  signal?: AbortSignal;
}) {
  const { name, under, png, modelFor, signal } = given;
  const bytes = png.length > MOST_BYTES ? (await lighterCopy("Picture.png", png, 1100)).png : png;
  const agent = writerCalled("diagram-redrawer");
  return runAgent({
    ...{ agent, model: modelFor(agent), signal },
    input: { picture: { name, under: under ?? "Not in a document." } },
    files: [{ name: "Picture.png", bytes, type: "image/png" }],
    output: DrawnSchema,
  });
}

export function pictureReader(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const end = (tx: Db, id: string, status: PictureStatus, problem: string | null, tokens = 0) =>
    tx.query(
      `UPDATE draft_pictures SET status = $2, problem = $3, tokens = tokens + $4
        WHERE id = $1 AND status = 'reading'`,
      [id, status, problem, tokens],
    );
  return {
    async run(job, context) {
      const { rows } = await context.db.query<{
        id: string;
        name: string;
        under: string | null;
        png: string | null;
      }>(
        `SELECT id, name, under, png FROM draft_pictures
          WHERE id = $1 AND org_id = $2 AND status = 'reading'`,
        [job.ref, job.orgId],
      );
      const picture = rows[0];
      // The draft may have been sent, or thrown away.
      if (!picture?.png) return;
      const failed = (error: string, tokens = 0) =>
        context.finish({ status: "failed", error }, async (tx) => {
          await end(tx, picture.id, "failed", COULD_NOT, tokens);
        });
      let run;
      try {
        run = await askToRedraw({
          ...{ name: picture.name, under: picture.under, signal: context.signal },
          png: Buffer.from(picture.png, "base64"),
          modelFor: (agent) => context.meter(opts.modelFor(agent), agent.name),
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        await failed(error.message);
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        await failed(run.problem, run.tokens.total);
        return;
      }
      const { answer, agent: by, model, tokens } = run;
      await context.finish({ status: "done" }, async (tx) => {
        if (!answer.code) {
          await end(tx, picture.id, "failed", NOT_ONE, tokens.total);
          return;
        }
        await tx.query(
          `UPDATE draft_pictures SET status = 'drawn', drawn = $2::jsonb, problem = NULL, agent = $3,
                  model = $4, tokens = tokens + $5 WHERE id = $1 AND status = 'reading'`,
          [
            picture.id,
            secretJson({ code: answer.code, unsure: answer.unsure }),
            ...[by, model, tokens.total],
          ],
        );
      });
    },
    async failed(tx, job) {
      await end(tx, job.ref, "failed", COULD_NOT);
    },
  };
}
