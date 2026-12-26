import { z } from "zod";
import { Words } from "./work.ts";

// What people write down after a business case is signed. The board, the money, the plan and its release
// are decided outside arch-desk, so someone writes down who agreed and when. Nothing is paid, bought or
// approved here (docs/requests.md). The last three are each person's own word, so theirs is the name.

export const APPROVALS = [
  ...(["board", "money", "team", "plan", "release"] as const),
  ...(["results", "live", "benefits"] as const),
] as const;
export const OWN_WORD: ReadonlySet<ApprovalStep> = new Set(["results", "live", "benefits"]);
export type ApprovalStep = (typeof APPROVALS)[number];
export interface Approval {
  step: ApprovalStep;
  agreed: boolean;
  /** Who approved it, as it was typed. */
  who: string;
  note: string | null;
  /** Who wrote it down. */
  by: string;
  at: string;
}
export const ApprovalSchema = z.strictObject({
  step: z.enum(APPROVALS),
  agreed: z.boolean(),
  /** Left out when it's their own word. */
  who: Words(120).optional(),
  note: z.string().trim().max(1000),
});
