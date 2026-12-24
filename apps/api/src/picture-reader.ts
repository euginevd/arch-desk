import { flowchart } from "@arch-desk/diagrams";
import { lighterCopy } from "@arch-desk/diagrams/picture";
import {
  type Agent,
  type LanguageModel,
  loadTeam,
  ModelRefused,
  resolveAgent,
  runAgent,
  type Team,
  withPicks,
} from "@arch-desk/engine";
import { z } from "zod";
import type { Db } from "./db.ts";
import { APP_AGENTS } from "./desk-agent.ts";
import type { PictureStatus } from "./draft-pictures.ts";
import type { JobHandler } from "./loop.ts";
import { secretJson } from "./vault.ts";

// Redraws a picture as a diagram kept as text, in the engine. The agent has no tools: it looks, and
// hands back text that code checks can be drawn. Nothing it draws is used until the person says so.

export const DIAGRAM_READER = "diagram-reader";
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

let agents: Team | null = null;
const reader = () => resolveAgent((agents ??= withPicks(loadTeam(APP_AGENTS))), DIAGRAM_READER);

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
      let bytes: Uint8Array = Buffer.from(picture.png, "base64");
      if (bytes.length > MOST_BYTES) bytes = (await lighterCopy("Picture.png", bytes, 1100)).png;
      const agent = reader();
      let run;
      try {
        run = await runAgent({
          agent,
          model: context.meter(opts.modelFor(agent), agent.name),
          signal: context.signal,
          input: { picture: { name: picture.name, under: picture.under ?? "Not in a document." } },
          files: [{ name: "Picture.png", bytes, type: "image/png" }],
          output: DrawnSchema,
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
