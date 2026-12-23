/* The pictures in a draft, and Desk's drawings of them. */
import { z } from "zod";
import { at, type Call } from "./client";

const PictureSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The heading it was under in the document. */
  under: z.string().nullable(),
  status: z.enum(["new", "cannot", "reading", "drawn", "used", "kept", "failed"]),
  /** Desk's drawing as Mermaid text, and what it couldn't be sure of. */
  drawn: z.object({ code: z.string(), unsure: z.array(z.string()) }).nullable(),
  problem: z.string().nullable(),
});
export type DraftPicture = z.infer<typeof PictureSchema>;
const Pictures = z.array(PictureSchema);

const base = (draft: string) => at("/drafts", draft, "pictures");
/** The PNG the server made of it. The file itself is never shown. */
export const pictureUrl = (draft: string, id: string) =>
  `/api/work${at("/drafts", draft, "pictures", id)}`;

export function createPictures(call: Call) {
  return {
    list: async (draft: string) => Pictures.parse(await call(base(draft))),
    add: async (draft: string, file: File) => {
      const form = new FormData();
      form.set("file", file);
      return Pictures.parse(await call(base(draft), { method: "POST", body: form }));
    },
    settle: async (
      draft: string,
      id: string,
      how: { redraw: true } | { keep: true } | { use: string },
    ) =>
      Pictures.parse(
        await call(at("/drafts", draft, "pictures", id), { method: "PUT", json: how }),
      ),
  };
}
export type PicturesApi = ReturnType<typeof createPictures>;
