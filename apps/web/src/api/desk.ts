/*
 * Ask the desk: the person's own questions, and what the assistant answered from what they may
 * open. A card in an answer is only ready to go. `confirm` sends it through the same route its page
 * uses, with the same checks.
 */
import { z } from "zod";
import { at, type Call } from "./client";

const BASE = "/desk";

const SystemSchema = z.object({ id: z.string(), name: z.string() });
const ConditionSchema = z.object({ text: z.string(), owner: z.string(), dueOn: z.string() });
const ActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("sign"),
    decision: z.string(),
    design: SystemSchema,
    result: z.enum(["approve", "approve-with-conditions"]),
    conditions: z.array(ConditionSchema),
    revision: z.number(),
    words: z.string(),
  }),
  z.object({
    kind: z.literal("send-back"),
    decision: z.string(),
    design: SystemSchema,
    revision: z.number(),
    words: z.string(),
  }),
  z.object({
    kind: z.literal("ask-fix"),
    exception: z.string(),
    finding: z.string(),
    design: SystemSchema,
    team: z.string(),
    words: z.string(),
  }),
]);
export type DeskAction = z.infer<typeof ActionSchema>;

/** Only a page of this app. An answer can't send anyone anywhere else. */
const HrefSchema = z.string().regex(/^#\//);
const AnswerSchema = z.object({
  headline: z.string(),
  points: z.array(z.object({ text: z.string(), source: z.number().int() })),
  sources: z.array(z.object({ label: z.string(), href: HrefSchema })),
  next: z.string().nullable(),
  action: ActionSchema.nullable(),
});
export type DeskAnswer = z.infer<typeof AnswerSchema>;

const TurnSchema = z.object({
  id: z.string(),
  question: z.string(),
  status: z.enum(["waiting", "answered", "failed", "stopped"]),
  steps: z.array(z.object({ title: z.string(), detail: z.string() })),
  answer: AnswerSchema.nullable(),
  problem: z.string().nullable(),
  action: z.enum(["waiting", "done", "cancelled"]).nullable(),
  askedAt: z.string(),
  seconds: z.number().nullable(),
});
export type DeskTurn = z.infer<typeof TurnSchema>;

const ConversationSchema = z.object({ id: z.string(), turns: z.array(TurnSchema) });
export type DeskConversation = z.infer<typeof ConversationSchema>;

const StartSchema = z.object({
  asking: z.object({ open: z.boolean(), says: z.string().nullable() }),
  past: z.array(z.object({ id: z.string(), title: z.string(), at: z.string() })),
});
export type DeskStart = z.infer<typeof StartSchema>;

export interface Question {
  question: string;
  /** To carry on a conversation. */
  conversation?: string;
  /** The page they're on, such as designs/D-1001. */
  page?: string;
}

export function createDesk(call: Call) {
  const post = async (path: string, json?: unknown) =>
    ConversationSchema.parse(await call(path, { method: "POST", json }));
  return {
    /** Whether it can answer now, and the person's last conversations. */
    start: async () => StartSchema.parse(await call(BASE)),
    open: async (id: string) =>
      ConversationSchema.parse(await call(at(`${BASE}/conversations`, id))),
    ask: (question: Question) => post(`${BASE}/questions`, question),
    stop: (id: string) => post(at(`${BASE}/questions`, id, "stop")),
    /** Notes what came of a card, in the person's own history. */
    settle: (id: string, outcome: "done" | "cancelled") =>
      post(at(`${BASE}/questions`, id, "settle"), { outcome }),
    /** Does what a card says, once the person has pressed its button. Signing needs a recent sign-in. */
    confirm: async (action: DeskAction, words: string) => {
      if (action.kind === "ask-fix") {
        await call(at("/exceptions", action.exception, "ask-fix"), {
          method: "POST",
          json: { note: words },
        });
        return;
      }
      const { revision } = action;
      await call(at("/decisions", action.decision, "decide"), {
        method: "POST",
        json:
          action.kind === "sign"
            ? { result: action.result, reasons: words, conditions: action.conditions, revision }
            : { result: "send-back", reasons: words, revision },
      });
    },
  };
}
export type DeskApi = ReturnType<typeof createDesk>;
