import { type Score, ScoreSchema } from "@arch-desk/architecture";
import { z } from "zod";
import recorded from "../scores.json" with { type: "json" };

/**
 * The planners' accuracy scores, in the same shape as the architects'. It's empty until someone runs
 * `npm run evals:plans -- --final` with a key, and the Agents page says "Not scored" until then.
 */
export const PLANNER_SCORES: readonly Score[] = z.array(ScoreSchema).parse(recorded);
