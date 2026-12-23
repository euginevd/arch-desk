/* What the agents and the architects have written to this person's teams, newest first. */
import { z } from "zod";
import type { Call } from "./client";

export const MessageSchema = z.object({
  id: z.string(),
  kind: z.enum([
    "add-parts",
    "review-done",
    "finding",
    "sent-back",
    "signed",
    "accepted",
    "fix-asked",
    "answer",
    "go-live-fix",
    "go-live-signed",
  ]),
  /** `agent` is an agent's name, such as "security-architect", or null for a person. */
  from: z.object({ name: z.string(), agent: z.string().nullable() }),
  design: z.object({ id: z.string(), name: z.string() }),
  /** Null when it's about the latest version. */
  version: z.number().nullable(),
  finding: z.string().nullable(),
  title: z.string(),
  words: z.string(),
  at: z.string(),
});
export type Message = z.infer<typeof MessageSchema>;

export const createMessages = (call: Call) => ({
  list: async () => z.array(MessageSchema).parse(await call("/messages")),
});
