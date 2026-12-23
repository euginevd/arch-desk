import { createHash } from "node:crypto";
import type { Rule } from "@arch-desk/schemas";

/**
 * One fingerprint for a whole set of rules. The same rules give the same one wherever they were
 * read from, so a draft made in a coding agent can be matched to a published version.
 */
export function rulesFingerprint(rules: readonly Rule[]): string {
  // Named one by one, because a database can hand the fields back in another order.
  const lines = rules.map((r) =>
    JSON.stringify([
      r.id,
      r.name,
      r.owner,
      r.type,
      r.strength,
      r.text,
      r.why,
      r.passes,
      r.fails,
      r.forProject,
    ]),
  );
  return createHash("sha256").update(lines.sort().join("\n")).digest("hex");
}
