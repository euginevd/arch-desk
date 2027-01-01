import type { Approval } from "./approvals.ts";
import { agreedOn, benefitsAreDue, benefitsOn, buildTurn } from "./delivery.ts";
import type { Row } from "./requests.ts";

// Where a request is, for everyone who can open it: each step in order, who has it, and since when.
// It's worked out from what's saved, so nobody has to keep it up to date.

export interface TrailStep {
  /** The phase it's in, counting from 0: Initiate, Business case, Mobilise, Design, Build and test,
   * Transition, Operate, Retire. */
  phase: number;
  name: string;
  /** Whoever did it, has it, or will. */
  who: string;
  state: "done" | "now" | "next" | "stopped";
  /** When it was done, since when they've had it, or the day it's due. */
  at: string | null;
  /** It's the person who's reading it. */
  you: boolean;
}

/** What the trail needs to know beyond the request itself. */
export interface TrailFacts {
  approvals: readonly Approval[];
  /** Someone has the Analyst role on offer. Else the sponsor writes the case. */
  analysts: boolean;
  /** Designs are done here. Else the trail ends once the money is approved. */
  designs: boolean;
  /** A project manager gets it ready first. */
  projects: boolean;
  /** A delivery lead builds it. Else the trail ends with the design. */
  builds: boolean;
}

/** Who has a design and what they do with it, by how its latest review stands. */
const CHECKING = { who: "The AI reviewers", name: "Check the design" };
const DECIDING = { who: "A reviewer", name: "Decide on the design" };
const HAS_DESIGN: Record<string, { who: string; name: string }> = {
  queued: CHECKING,
  running: CHECKING,
  stopped: { who: "A reviewer", name: "Restart the design's review" },
  drafted: DECIDING,
  "sent-back": { who: "", name: "Change the design and send it again" },
};

/** An analyst had it when analysts were switched off, so it's back with its sponsor. */
export const caseLeft = (row: Row, analysts: boolean): boolean =>
  !analysts &&
  row.case_status === "open" &&
  row.writer_id !== null &&
  row.writer_id !== row.sponsor_id;

/** Null once it closed without being backed. */
export function trailOf(row: Row, facts: TrailFacts, reader: string): TrailStep[] {
  const { approvals, analysts, designs, projects, builds } = facts;
  const iso = (at: Date | null) => at && new Date(at).toISOString();
  const agreed = (step: Approval["step"]) => approvals.find((each) => each.step === step);
  /** A step someone writes down, with who said it or whoever will. */
  const said = (step: Approval["step"], phase: number, name: string, who: string) => {
    const it = agreed(step);
    return {
      ...{ phase, name, who: it?.who ?? who, at: it?.at ?? null },
      ...{ done: it?.agreed === true, stopped: it?.agreed === false },
    };
  };
  const turn = buildTurn(row);
  const design = agreedOn(row, "live") ? undefined : HAS_DESIGN[row.design_status ?? ""];
  const lead = row.lead_name ?? "A delivery lead";
  const isLive = agreedOn(row, "live") !== null;
  const checked = agreed("benefits");
  const sponsor = row.sponsor_name ?? "A sponsor";
  const signed = row.case_status === "signed";
  const retires = row.kind === "retire";
  const shut = !["open", "sent", "decided"].includes(row.status);
  const steps: (Omit<TrailStep, "state" | "you"> & { done: boolean; stopped?: boolean })[] = [
    {
      ...{ phase: 0, name: "Raise the request", who: row.asked_by_name },
      ...{ done: row.status !== "open" && !shut, stopped: shut, at: iso(row.asked_at) },
    },
    {
      ...{ phase: 0, name: "Decide whether to back it", who: sponsor, at: iso(row.decided_at) },
      ...{ done: row.result === "go-ahead" },
      stopped: row.status === "decided" && row.result !== "go-ahead",
    },
    {
      ...{ phase: 1, name: "Write the business case" },
      who:
        (caseLeft(row, analysts) ? null : row.writer_name) ?? (analysts ? "An analyst" : sponsor),
      ...{ done: signed || row.case_status === "sent", at: iso(row.case_signed_at) },
    },
    { phase: 1, name: "Sign it", who: sponsor, done: signed, at: iso(row.case_signed_at) },
    said(
      "board",
      1,
      retires ? "Agree how to retire it" : "Agree to buy or build",
      "The review board",
    ),
    said("money", 1, "Approve the money", "Whoever holds the budget"),
    ...(projects
      ? [
          said("team", 2, "Name the team", row.manager_name ?? "A project manager"),
          said("plan", 2, "Sign the plan", sponsor),
          said("release", 2, "Release the money", "The head of finance"),
        ]
      : []),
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
            ...{ phase: 3, name: design?.name ?? "Design it and get it approved" },
            who: design?.who || (row.architect_name ?? "A solution architect"),
            done: isLive || row.design_status === "signed" || row.design_status === "superseded",
            ...{ stopped: row.design_status === "rejected", at: iso(row.design_at) },
          },
        ]
      : []),
    ...(designs && builds
      ? [
          {
            phase: 4,
            name:
              turn === "change"
                ? "Answer what changed"
                : retires
                  ? "Get it ready and show it works"
                  : "Build it and show it works",
            at: iso(row.lead_at),
            // A change waits for whoever answers it, and the build goes on after that.
            who:
              turn === "change" ? `${row.architect_name ?? "The architect"} or a reviewer` : lead,
            done: isLive || turn === "confirm" || turn === "results" || turn === "live",
          },
          {
            ...{ phase: 4, name: "Confirm the conditions", who: "A reviewer", at: null },
            done: isLive || turn === "results" || turn === "live",
          },
          // A no goes back to the build, so it never stops here.
          {
            ...said("results", 5, "Accept the test results", sponsor),
            ...{ done: isLive || turn === "live", stopped: false },
          },
          ...(retires
            ? [said("live", 7, "Switch it off", lead)]
            : [
                said("live", 5, "Put it live", lead),
                {
                  ...{ phase: 6, name: "Check it delivered", who: checked?.who ?? sponsor },
                  ...{ done: checked !== undefined, at: checked?.at ?? benefitsOn(row) },
                },
              ]),
        ]
      : []),
  ];
  const at = steps.findIndex(({ done }) => !done);
  // The last step waits for its day, so until then nobody has it.
  const early = isLive && !benefitsAreDue(row);
  return steps.map(({ done, stopped, ...each }, n) => {
    const now = n === at && !early;
    return {
      ...{ ...each, you: each.who === reader },
      state: done && (at < 0 || n < at) ? "done" : now ? (stopped ? "stopped" : "now") : "next",
      // Whoever has it now has had it since the last thing that happened.
      at:
        now && !stopped
          ? iso(row.moved_at ?? row.asked_at)
          : done || stopped || (early && n === at)
            ? each.at
            : null,
    };
  });
}
