import { checkFile } from "@arch-desk/checks";
import { BadPicture, isPicture } from "@arch-desk/diagrams/picture";
import { z } from "zod";
import { draftPictures, picturesIn, type Taken } from "./draft-pictures.ts";
import type { drafts } from "./drafts.ts";
import { inputGate } from "./gate.ts";
import { spend } from "./limits.ts";
import { BadBody, check, json, type On, param } from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";

const DoneSchema = z.union([
  z.strictObject({ redraw: z.literal(true) }),
  z.strictObject({ keep: z.literal(true) }),
  z.strictObject({ use: z.string().trim().min(1).max(8000) }),
]);

/** Opens every picture in some files, or says which one can't be. */
export async function openPictures(
  files: readonly { name: string; bytes: Uint8Array }[],
): Promise<Taken[]> {
  try {
    return await picturesIn(files);
  } catch (error) {
    if (error instanceof BadPicture) throw new BadBody(error.message);
    throw error;
  }
}

export function pictureRoutes(on: On, deps: WorkDeps, store: ReturnType<typeof drafts>) {
  const pictures = draftPictures(deps.db, store);
  const gate = inputGate(deps.db);

  on("GET", "/drafts/:id/pictures", "designs.submit", async (c) =>
    c.json(await pictures.list(c.get("worker"), param(c, "id"))),
  );
  on("POST", "/drafts/:id/pictures", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const draft = param(c, "id");
    const { file } = await c.req.parseBody();
    if (!(file instanceof File)) throw new BadBody("Add a picture.");
    const name = file.name.replace(/^.*[\\/]/, "").slice(-200);
    if (!isPicture(name)) throw new BadBody("Send a picture as PNG, JPEG or SVG.");
    await spend(deps.db, "uploads", worker.id);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const taken = await gate.reading(worker, () => {
      checkFile(name, bytes);
      return openPictures([{ name, bytes }]);
    });
    // Theirs before anything is written to the disk.
    await store.view(worker, draft);
    const saved = await deps.files.put(worker.orgId, bytes);
    await pictures.add(worker, draft, taken, [{ name, ...saved }]);
    return c.json(await pictures.list(worker, draft), 201);
  });
  on("GET", "/drafts/:id/pictures/:picture", "designs.submit", async (c) => {
    const png = await pictures.png(c.get("worker"), param(c, "id"), param(c, "picture"));
    c.header("Content-Type", "image/png");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(Uint8Array.from(png).buffer);
  });
  on("PUT", "/drafts/:id/pictures/:picture", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const at = [worker, param(c, "id"), param(c, "picture")] as const;
    const what = check(DoneSchema, await json(c));
    if ("redraw" in what) {
      await spend(deps.db, "drafts", worker.id);
      await pictures.redraw(...at);
    } else if ("keep" in what) await pictures.keep(...at);
    else await pictures.use(...at, what.use);
    return c.json(await pictures.list(worker, at[1]));
  });
}
