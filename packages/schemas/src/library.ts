import { z } from "zod";

/** A page to read in the Architecture library, from the same repo as the rules. */
export const LibraryPageSchema = z.strictObject({
  /** From its file's name, such as blueprint-web-app. */
  id: z.string().min(1).max(300),
  kind: z.enum(["blueprint", "roadmap", "capabilities"]),
  name: z.string().min(1).max(120),
  /** The first thing it says. */
  about: z.string().max(300),
  /** The rest of it, in Markdown. */
  text: z.string(),
  path: z.string().min(1),
});
export type LibraryPage = z.infer<typeof LibraryPageSchema>;
