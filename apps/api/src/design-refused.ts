/** Why something can't be done, in words for the person. */
export class DesignRefused extends Error {
  readonly reason:
    | "missing"
    | "own-design"
    /** Another reviewer has it. */
    | "not-yours"
    | "high-open"
    | "gap"
    | "decided"
    | "not-ready"
    | "wrong"
    /** Someone else changed it first. */
    | "changed"
    /** No engine with a model is running. */
    | "no-engine"
    /** A limit was reached. */
    | "too-many";
  constructor(reason: DesignRefused["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}
