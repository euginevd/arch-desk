/** Each kind of work that costs money, in words. One that's new here shows by its own name. */
export const WORK: Record<string, string> = {
  "design-review": "Design reviews",
  "threat-model": "Threat models",
  "go-live-review": "Go-live reviews",
  "portfolio-plan": "Portfolio plans",
  "model-test": "Model checks",
  "finding-question": "Questions about findings",
  "desk-question": "Ask the desk",
  "draft-turn": "Drafting solution designs",
  "draft-help": "Writing help on a draft",
  "request-turn": "Talking through a request",
  "request-advice": "Suggesting an answer to a sponsor",
  "business-case": "Drafting business cases",
};
/** How a budget's meter looks, from how much of it is gone. */
export const TONE = { none: "accent", ok: "accent", near: "warn", reached: "bad" } as const;
