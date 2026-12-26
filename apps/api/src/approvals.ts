import { z } from "zod";
import { Words } from "./work.ts";

// The two approvals a signed business case still needs. They're given outside arch-desk, by the board
// and by whoever approves the money, so someone writes down who agreed and when. Nothing is paid,
// bought or approved here (docs/requests.md).

export const APPROVALS = ["board", "money"] as const;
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
  who: Words(120),
  note: z.string().trim().max(500),
});
