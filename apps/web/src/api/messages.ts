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
    "message",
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
  /** This person hasn't read it, here or on the design. */
  unread: z.boolean(),
});
export type Message = z.infer<typeof MessageSchema>;

export const createMessages = (call: Call) => ({
  list: async () => z.array(MessageSchema).parse(await call("/messages")),
  /** How many they haven't read. */
  unread: async () => z.object({ unread: z.number() }).parse(await call("/messages/unread")).unread,
  read: async (ids: readonly string[]) => {
    await call("/messages/read", { method: "POST", json: { ids } });
  },
});
