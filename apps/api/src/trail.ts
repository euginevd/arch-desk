import type { Approval } from "./approvals.ts";
import type { Row } from "./requests.ts";

// Where a request is, for everyone who can open it: each step in order, who has it, and since when.
// It's worked out from what's saved, so nobody has to keep it up to date.

export interface TrailStep {
  /** The phase it's in, counting from 0: Initiate, Business case, Mobilise, Design. */
  phase: number;
  name: string;
  /** Whoever did it, has it, or will. */
  who: string;
  state: "done" | "now" | "next" | "stopped";
  /** When it was done, or since when they've had it. */
  at: string | null;
}

/** What the trail needs to know beyond the request itself. */
export interface TrailFacts {
  approvals: readonly Approval[];
  /** Someone has the Analyst role on offer. Else the sponsor writes the case. */
  analysts: boolean;
  /** Designs are done here. Else the trail ends once the money is approved. */
  designs: boolean;
}

/** Who has a design, by how its latest review stands. */
const HAS_DESIGN: Record<string, string> = {
  queued: "The AI reviewers",
  running: "The AI reviewers",
  stopped: "A reviewer",
  drafted: "A reviewer",
};

/** Null once it closed without being backed. */
export function trailOf(row: Row, { approvals, analysts, designs }: TrailFacts): TrailStep[] {
  const iso = (at: Date | null) => at && new Date(at).toISOString();
  const agreed = (step: Approval["step"]) => approvals.find((each) => each.step === step);
  const [board, money] = [agreed("board"), agreed("money")];
  const sponsor = row.sponsor_name ?? "A sponsor";
  const signed = row.case_status === "signed";
  const shut = !["open", "sent", "decided"].includes(row.status);
  const steps: (Omit<TrailStep, "state"> & { done: boolean; stopped?: boolean })[] = [
    {
      ...{ phase: 0, name: "Raise the request", who: row.asked_by_name },
      ...{ done: row.status !== "open" && !shut, stopped: shut, at: iso(row.asked_at) },
    },
    {
      ...{ phase: 0, name: "Back it", who: sponsor, at: iso(row.decided_at) },
      ...{ done: row.result === "go-ahead" },
      stopped: row.status === "decided" && row.result !== "go-ahead",
    },
    {
      ...{ phase: 1, name: "Write the business case" },
      who: row.writer_name ?? (analysts ? "An analyst" : sponsor),
      ...{ done: signed || row.case_status === "sent", at: iso(row.case_signed_at) },
    },
    { phase: 1, name: "Sign it", who: sponsor, done: signed, at: iso(row.case_signed_at) },
    {
      ...{ phase: 1, name: "Agree to buy or build", who: board?.who ?? "The review board" },
      ...{ done: board?.agreed === true, stopped: board?.agreed === false, at: board?.at ?? null },
    },
    {
      ...{ phase: 1, name: "Approve the money", who: money?.who ?? "Whoever holds the budget" },
      ...{ done: money?.agreed === true, stopped: money?.agreed === false, at: money?.at ?? null },
    },
    ...(designs
      ? [
          {
            ...{ phase: 2, name: "Pick it up to design" },
            who: row.architect_name ?? "A solution architect",
            ...{ done: row.architect_id !== null, at: iso(row.picked_at) },
          },
          {
            ...{ phase: 3, name: "Finish the requirements" },
            who: [row.writer_name, row.architect_name].filter(Boolean).join(" and "),
            ...{ done: row.finished_at !== null, at: iso(row.finished_at) },
          },
          {
            ...{ phase: 3, name: "Design it and get it approved" },
            who:
              HAS_DESIGN[row.design_status ?? ""] ?? row.architect_name ?? "A solution architect",
            done: row.design_status === "signed" || row.design_status === "superseded",
            ...{ stopped: row.design_status === "rejected", at: iso(row.design_at) },
          },
        ]
      : []),
  ];
  const at = steps.findIndex(({ done }) => !done);
  return steps.map(({ done, stopped, ...each }, n) => {
    const now = n === at;
    return {
      ...each,
      state: done && (at < 0 || n < at) ? "done" : now ? (stopped ? "stopped" : "now") : "next",
      // Whoever has it now has had it since the last thing that happened.
      at: now && !stopped ? iso(row.moved_at ?? row.asked_at) : done || stopped ? each.at : null,
    };
  });
}
