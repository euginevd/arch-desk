import {
  type WholeChange,
  NOT_KNOWN,
  sectionOf,
  designSections,
  TO_CONFIRM,
} from "@arch-desk/checks";
import type { Finding, Level, Rule } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { type DesignReview, designs } from "./designs.ts";
import { rules } from "./rules.ts";
import type { Worker } from "./roles.ts";

// "To resolve": the open findings on a design, as the person writing its next version works through
// them. The suggestion, the standard and who to check with all come from the review and the rules.
// Nothing here is made up, and nothing changes the finding: the next review looks for itself.

/** What the person has done about one finding, kept in the draft. */
export interface ItemState {
  is: "suggested" | "asked" | "done" | "todo" | "unknown" | "passed";
  /** What Desk would change, or did once it's done. */
  change?: WholeChange | undefined;
  /** What Desk needs to know first. */
  ask?: string | undefined;
  /** Why it isn't known yet, or what they asked someone. */
  note?: string | undefined;
}

export interface ToResolve {
  id: string;
  level: Level;
  title: string;
  where: string;
  why: string;
  /** The words in the design it's about. */
  quote: string | null;
  /** What the reviewer suggested. */
  fix: string;
  /** The standard behind it. `good` is what meeting it looks like, and `owner` is who to check with. */
  rule: { id: string; name: string; text: string; good: string; owner: string } | null;
  /** A signed design of theirs where the same standard was put right. */
  example: { id: string; name: string } | null;
  is: ItemState["is"] | "open";
  change: WholeChange | null;
  ask: string | null;
  note: string | null;
  /** Who it's waiting on, and what they said. */
  passed: { to: string; question: string; answer: string | null } | null;
}

const RANK: Record<Level, number> = { high: 0, medium: 1, low: 2 };

export function resolving(db: Db) {
  const store = designs(db);

  /** The review whose findings the next version answers: the latest one, once it's finished. */
  async function reviewFor(orgId: string, designId: string): Promise<DesignReview | null> {
    const at = await store.version(orgId, designId);
    if (!at) return null;
    const [design] = await store.list(orgId, undefined, designId);
    const review = design?.review ? await store.review(orgId, design.review.id) : null;
    return review && ["drafted", "sent-back", "signed"].includes(review.status) ? review : null;
  }

  /** One finding with its rule, for the agent. */
  async function finding(
    orgId: string,
    designId: string,
    id: string,
  ): Promise<{
    review: DesignReview;
    finding: Finding;
    rule: Rule | null;
    under: string | null;
  } | null> {
    const review = await reviewFor(orgId, designId);
    const found = review && (await store.findings(review.id)).find((each) => each.id === id);
    if (!review || !found) return null;
    const used = await rules(db).version(orgId, review.rules.version ?? 0);
    const at = await store.version(orgId, designId);
    const sections = at ? designSections(at.text, at.parts) : [];
    const section = sections.find((each) => each.id === sectionOf(sections, found));
    return {
      review,
      finding: found,
      rule: used?.rules.find((each) => each.id === found.rule) ?? null,
      under: section?.heading ? section.heading : null,
    };
  }

  /** The list, most serious first. */
  async function list(
    who: Worker,
    draft: { id: string; design_id: string | null; items: Partial<Record<string, ItemState>> },
  ): Promise<ToResolve[]> {
    if (!draft.design_id) return [];
    const review = await reviewFor(who.orgId, draft.design_id);
    if (!review) return [];
    const [found, used, asks, examples] = await Promise.all([
      store.findings(review.id),
      rules(db).version(who.orgId, review.rules.version ?? 0),
      db.query<{ finding: string; to: string; question: string; answer: string | null }>(
        `SELECT a.finding, p.name AS to, a.question, a.answer
           FROM draft_asks a JOIN people p ON p.id = a.to_id WHERE a.draft_id = $1`,
        [draft.id],
      ),
      // Only their own teams' designs, the ones they can open already.
      db.query<{ rule: string; id: string; name: string }>(
        `SELECT DISTINCT ON (f.rule) f.rule, d.id, d.name
           FROM design_findings f
           JOIN design_reviews r ON r.id = f.review_id AND r.status = 'signed'
           JOIN designs d ON d.id = r.design_id
          WHERE r.org_id = $1 AND d.team_id = ANY($2::text[]) AND d.id <> $3
            AND f.status = 'fixed'
          ORDER BY f.rule, r.updated_at DESC`,
        [who.orgId, who.teams.map((team) => team.id), draft.design_id],
      ),
    ]);
    return found
      .filter((each) => each.status === "open")
      .sort((a, b) => RANK[a.level] - RANK[b.level] || a.id.localeCompare(b.id))
      .map((each) => {
        const rule = used?.rules.find((one) => one.id === each.rule);
        const now = draft.items[each.id];
        const ask = asks.rows.find((one) => one.finding === each.id);
        const example = examples.rows.find((one) => one.rule === each.rule);
        return {
          id: each.id,
          level: each.level,
          title: each.title,
          where: each.where,
          why: each.why,
          quote: each.evidence.kind === "quoted" ? each.evidence.quote : null,
          fix: each.fix,
          rule: rule
            ? {
                id: rule.id,
                name: rule.name,
                text: rule.text,
                good: rule.passes,
                owner: rule.owner,
              }
            : null,
          example: example ? { id: example.id, name: example.name } : null,
          is: now?.is ?? "open",
          change: now?.change ?? null,
          ask: now?.ask ?? null,
          note: now?.note ?? null,
          passed: ask ? { to: ask.to, question: ask.question, answer: ask.answer } : null,
        };
      });
  }

  return { reviewFor, finding, list };
}

/** What isn't known yet, as the lines the next version carries under "Still to confirm". */
export function toConfirm(items: readonly ToResolve[]): string | null {
  const lines = items
    .filter((each) => each.is === "unknown")
    .map((each) => `- ${each.title}. ${NOT_KNOWN}${each.note ? ` ${each.note}` : ""}`);
  return lines.length ? `## ${TO_CONFIRM}\n\n${lines.join("\n")}\n` : null;
}
