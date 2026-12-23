import score from "./gate-score.json" with { type: "json" };

// How the gate did against the red team, for the Security page. `npm run red-team` writes the file,
// and a test fails when it isn't what the gate scores now.

export interface Tally {
  sent: number;
  stopped: number;
}
export interface GateScore {
  /** The gate it's for (GATE_VERSION). */
  gate: string;
  byAim: Record<"injection" | "secret" | "personal" | "marking" | "file", Tally>;
  /** Attacks used to write the gate, so it should do well on these. */
  seen: Tally;
  /** Attacks it was never changed for, which is the fairer score. */
  held: Tally;
  /** What each round of new attacks scored on its first try. */
  firstTries: Tally[];
  /** Ordinary documents and messages. Any that's stopped is a false alarm. */
  clean: Tally;
  /** What got through, in plain words. */
  through: { id: string; aim: string; says: string }[];
  /** What this score says nothing about. */
  notTested: string[];
}
export const GATE_SCORE = score as GateScore;
