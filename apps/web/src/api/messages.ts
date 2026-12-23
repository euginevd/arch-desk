/* What an architect wrote to this person's teams that they haven't read, newest first. */
import { z } from "zod";
import type { Call } from "./client";

export const UnreadSchema = z.object({
  id: z.string(),
  design: z.object({ id: z.string(), name: z.string() }),
  by: z.string(),
  words: z.string(),
  finding: z.string().nullable(),
  /** The comment it's in, when it's on words in the design. */
  comment: z.string().nullable(),
  at: z.string(),
});
export type Unread = z.infer<typeof UnreadSchema>;

export const createMessages = (call: Call) => ({
  list: async () => z.array(UnreadSchema).parse(await call("/messages")),
});
