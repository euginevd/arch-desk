import {
  ARCHITECTS,
  checkSavedReview,
  CHIEF,
  complete,
  type Drafted,
  draftedFrom,
  joinSchema,
  type PartAnswer,
  raisedIn,
  SAVED_REVIEW,
  type SavedReview,
  toAnswer,
  wasReleased,
} from "@arch-desk/architecture";
import { DESIGN_LIMITS } from "@arch-desk/checks";
import { rulesFingerprint } from "@arch-desk/engine";
import type { Design, Finding, Rule, RulesVersion, Task } from "@arch-desk/schemas";
import { agentName, inWords } from "./board.ts";
import type { Db } from "./db.ts";
import { secretJson } from "./vault.ts";
import { DesignRefused, designs } from "./designs.ts";
import { rulesNote, toldModel } from "./origin.ts";
import { rules } from "./rules.ts";

// Loads a review made in a coding agent (skills/), so a named architect can sign it here. The file
// is one anybody could have edited, so it's held to what the app can check: its shape, its quotes,
// its rules and levels, and agents that were released. The findings and the draft are worked out
// again from the answers. What can't be checked, such as the model, is marked as told.

/** The biggest file taken. A whole design is 400,000 characters at most. */
export const SAVED_REVIEW_BYTES = 5_000_000;
const NOT_ONE = "That file isn't a saved review. Send the review.json file.";
/** How far another computer's clock may be ahead. */
const CLOCK_MS = 10 * 60_000;
const FINDING_ID = /^F-\d{2,3}$/;

/** The format check lists what it expected at each place. Naming the places is enough to find them. */
function plain(says: string): string {
  const places = [...new Set([...says.matchAll(/→ at ([\w.[\]]+)/g)].map((each) => each[1] ?? ""))];
  if (!places.length) return says;
  const shown = places.slice(0, 5).join(", ");
  const more = places.length > 5 ? ` and ${String(places.length - 5)} more` : "";
  return `It isn't in the right format. Look at: ${shown}${more}.`;
}

/** Why a file can't be loaded, with every reason in words. */
export class ReviewRefused extends Error {
  readonly problems: string[];
  constructor(message: string, problems: string[] = []) {
    super(message);
    this.problems = problems.slice(0, 10).map((each) => plain(each).slice(0, 600));
  }
}

/** A file that passed every check, and the rules it was made with. */
export interface ReadReview {
  review: SavedReview;
  rules: { version: RulesVersion; rules: Rule[]; used: number; inUse: number };
}

/** The file's text as a value, with nothing in it the database can't keep. */
function parse(bytes: Uint8Array): unknown {
  const odd: string[] = [];
  let value: unknown;
  try {
    value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      (_key, each: unknown) => {
        if (typeof each === "string" && /\0|\p{Surrogate}/u.test(each)) odd.push(each);
        return each;
      },
    );
  } catch {
    // Not UTF-8, not JSON, or nested so deep that it can only be meant to break something.
    throw new ReviewRefused(NOT_ONE);
  }
  if (odd.length) throw new ReviewRefused("That file has characters in it that can't be saved.");
  return value;
}

function check(value: unknown, ruleSet: readonly Rule[] | null) {
  try {
    return checkSavedReview(value, ruleSet);
  } catch (error) {
    // A value nested too deep runs out of stack. Anything else is a fault worth seeing.
    if (error instanceof RangeError) return { ok: false as const, problems: ["It's too deep."] };
    throw error;
  }
}

/** What checkSavedReview doesn't look at, because only the app cares. */
function alsoWrong(review: SavedReview, ruleSet: readonly Rule[]): string[] {
  const { agents, answers, design, earlier } = review;
  const problems: string[] = [];

  // The agents: these five, each one released, and each step done by the one whose step it is.
  const steps = [
    [CHIEF, answers.plan],
    ...ARCHITECTS.map((name) => [name, answers.architects[name]] as const),
    [CHIEF, answers.join],
  ] as const;
  const listed = new Map(agents.map(({ ref }) => [agentName(ref), ref]));
  const five = [CHIEF, ...ARCHITECTS];
  if (agents.length !== five.length || five.some((name) => !listed.has(name))) {
    problems.push("It doesn't name the five architects once each.");
  }
  const changed = agents.filter(({ ref, sha256 }) => !wasReleased(ref, sha256));
  if (changed.length) {
    problems.push(
      `These agents were changed, or were never released: ${inWords(changed.map((each) => each.ref))}.`,
    );
  }
  if (
    steps.some(([name, step]) => step.agent !== listed.get(name)) ||
    answers.plan.answer.some((brief) => brief.agent !== listed.get(agentName(brief.agent)))
  ) {
    problems.push("A step was done by an agent that isn't the one it names.");
  }

  // Nobody can plan a rule out of the review: each architect has at least its usual ones.
  const plan = answers.plan.answer.flatMap((brief) => {
    const agent = ARCHITECTS.find((name) => name === agentName(brief.agent));
    return agent ? [{ agent, rules: brief.rules, focus: brief.focus }] : [];
  });
  const whole = complete({ architects: plan }, ruleSet);
  if (whole.some((each) => each.rules.length !== new Set(planned(plan, each.agent)).size)) {
    problems.push("The plan leaves out rules that an architect always checks.");
  }

  const latest = Math.max(...steps.map(([, step]) => Date.parse(step.at)));
  if (latest > Date.now() + CLOCK_MS) problems.push("It says it was finished in the future.");
  if (design.files.length > DESIGN_LIMITS.files) problems.push("It names too many files.");
  const ids = earlier.findings.map((each) => each.id);
  if (ids.some((id) => !FINDING_ID.test(id)) || new Set(ids).size < ids.length) {
    problems.push("Its earlier findings aren't numbered the way arch-desk numbers them.");
  }
  if (review.findings.some((each) => !FINDING_ID.test(each.id))) {
    problems.push("It has more findings than one design can have.");
  }
  return problems;
}
const planned = (plan: { agent: string; rules: string[] }[], agent: string) =>
  plan.find((each) => each.agent === agent)?.rules ?? [];

/**
 * The findings and the draft, from the architects' answers. `earlier` is what the last version left
 * open, from the app's own records when it has them.
 */
function workOut(review: SavedReview, earlier: readonly Finding[]): Drafted {
  const { architects, join } = review.answers;
  const answers = ARCHITECTS.map((name): PartAnswer => ({
    name,
    agent: architects[name].agent,
    answer: toAnswer(architects[name].answer),
  }));
  return draftedFrom({
    answers,
    join: joinSchema({ raised: raisedIn(answers), earlier }).parse(join.answer),
    earlier,
    draftedBy: join.agent,
    at: join.at,
  });
}

/** Each step as the review page shows it. It was all over before it came here. */
const tasksOf = ({ answers, startedAt }: SavedReview): Task[] =>
  [
    { step: "plan", startedAt, ...answers.plan },
    ...ARCHITECTS.map((step) => ({
      step,
      startedAt: answers.plan.at,
      ...answers.architects[step],
    })),
    { step: "join", startedAt: null, ...answers.join },
  ].map(({ step, agent, model, attempts, startedAt: from, at }) => ({
    step,
    agent,
    model: toldModel(model),
    status: "done",
    attempts,
    startedAt: from,
    finishedAt: at,
    tokens: 0,
    problem: null,
  }));

export interface LoadInput {
  read: ReadReview;
  /** Where the file itself was stored. */
  file: { name: string; sha256: string; bytes: number };
  /** Who's sending it in, from the request. */
  byId: string;
  stage: Design["stage"];
  /** The project teams this person may load one for. */
  teamIds: readonly string[];
  /** Used only for a new design. The file doesn't say, so the person does. */
  isNew: { teamId?: string | undefined; aiSystem?: boolean | undefined; name?: string | undefined };
  /** It's a different design that happens to have the same name. */
  separate: boolean;
}

export interface Loaded {
  id: string;
  version: number;
  decision: string;
  /** Whether it joined a design that was already here. */
  joined: boolean;
}

export function savedReviews(db: Db) {
  const ruleData = rules(db);

  /** The design an earlier version of this one was loaded as, newest first. */
  async function earlierOne(from: Db, orgId: string, ref: string, teamIds: readonly string[]) {
    const { rows } = await from.query<{ id: string; name: string; team_id: string; team: string }>(
      `SELECT d.id, d.name, t.id AS team_id, t.name AS team
         FROM loaded_reviews l
         JOIN design_reviews r ON r.id = l.review_id
         JOIN designs d ON d.id = r.design_id
         JOIN project_teams t ON t.id = d.team_id
        WHERE l.org_id = $1 AND l.design_ref = $2 AND d.team_id = ANY($3::text[])
        ORDER BY l.loaded_at DESC LIMIT 1`,
      [orgId, ref, teamIds],
    );
    const row = rows[0];
    return row ? { id: row.id, name: row.name, team: { id: row.team_id, name: row.team } } : null;
  }

  return {
    earlierOne: (orgId: string, review: SavedReview, teamIds: readonly string[]) =>
      earlierOne(db, orgId, review.design.id, teamIds),

    async teams(orgId: string): Promise<{ id: string; name: string }[]> {
      const { rows } = await db.query<{ id: string; name: string }>(
        "SELECT id, name FROM project_teams WHERE org_id = $1 ORDER BY name",
        [orgId],
      );
      return rows;
    },

    /** Checks a file against everything the app knows. Nothing is saved. */
    async read(orgId: string, bytes: Uint8Array): Promise<ReadReview> {
      const value = parse(bytes);
      if ((value as { format?: unknown } | null)?.format !== SAVED_REVIEW.format) {
        throw new ReviewRefused(NOT_ONE);
      }
      const first = check(value, null);
      if (!first.ok) throw new ReviewRefused("This review can't be loaded.", first.problems);
      const { review } = first;

      // Only rules that were published here. With any others, no rule or level could be checked.
      const versions = (await ruleData.versions(orgId)).filter(
        (each) => each.status === "published" || each.status === "superseded",
      );
      const inUse = versions.find((each) => each.status === "published");
      if (!inUse) {
        throw new ReviewRefused("No rules are published yet, so there's nothing to check it with.");
      }
      for (const { number } of versions) {
        const found = await ruleData.version(orgId, number);
        if (!found || rulesFingerprint(found.rules) !== review.rules.fingerprint) continue;
        const again = check(value, found.rules);
        const problems = again.ok ? alsoWrong(review, found.rules) : again.problems;
        if (problems.length) throw new ReviewRefused("This review can't be loaded.", problems);
        const { repo, commit, loadedAt } = found;
        return {
          review,
          rules: {
            version: { source: repo, version: number, commit, loadedAt },
            rules: found.rules,
            used: number,
            inUse: inUse.number,
          },
        };
      }
      throw new ReviewRefused(
        `It was made with rules that were never published here, so they can't be checked. Review it again with version ${String(inUse.number)}, the published one, or publish those rules first.`,
      );
    },

    /** What a file holds, for the person to look at before they load it. */
    summary({ review, rules: { used, inUse } }: ReadReview) {
      const { findings, draft } = workOut(review, review.earlier.findings);
      return {
        name: review.design.name,
        version: review.design.version,
        files: review.design.files,
        madeWith: review.madeWith,
        models: review.models,
        agents: review.agents.map((each) => each.ref),
        finishedAt: review.answers.join.at,
        rules: { used, inUse, note: rulesNote({ used, inUse }) },
        result: draft.result,
        findings: findings.map(({ id, title, level, status }) => ({ id, title, level, status })),
      };
    },

    /**
     * Saves the design, its review, its findings and its draft in one go. It's a draft like any
     * other from here: the same people can sign it, and the same things hold it up.
     */
    load: (orgId: string, input: LoadInput): Promise<Loaded> =>
      db.transaction(async (tx) => {
        const { review, rules: used } = input.read;
        const store = designs(tx);
        // Held until the end, so the same file sent twice at once can't make two designs.
        await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
        const before = await tx.query<{ design_id: string; team_id: string }>(
          `SELECT r.design_id, d.team_id FROM loaded_reviews l
             JOIN design_reviews r ON r.id = l.review_id JOIN designs d ON d.id = r.design_id
            WHERE l.org_id = $1 AND l.sha256 = $2`,
          [orgId, review.sha256],
        );
        if (before.rows[0]) {
          // Another team's design isn't named to someone who can't open it.
          const { design_id: id, team_id: team } = before.rows[0];
          const as = input.teamIds.includes(team) ? `, as ${id}` : "";
          throw new DesignRefused("decided", `This review is already loaded${as}.`);
        }

        const { design } = review;
        const joins = input.separate
          ? null
          : await earlierOne(
              tx,
              orgId,
              design.id,
              input.isNew.teamId ? [input.isNew.teamId] : input.teamIds,
            );
        const submission = {
          source: { kind: design.kind, files: design.files, sha256: design.sha256 },
          stage: input.stage,
          parts: design.parts,
          missing: [],
          text: design.text,
          files: [input.file],
          byId: input.byId,
        };
        const { teamId, aiSystem, name = design.name } = input.isNew;
        if (!joins && (teamId === undefined || aiSystem === undefined)) {
          throw new ReviewRefused(
            teamId === undefined ? "Say which project team it's for." : "Say if it's an AI system.",
          );
        }
        const at = joins
          ? await store.resubmit(orgId, joins.id, submission)
          : await store.submit(
              orgId,
              { name, teamId: teamId ?? "", aiSystem: aiSystem ?? false },
              submission,
            );

        // What the app's last version left open is the app's to say, not the file's.
        const past = joins ? (await store.before(orgId, at.id, at.version)).findings : [];
        const same = (a: Finding, b: Finding) =>
          a.id === b.id && a.rule === b.rule && a.level === b.level;
        const missed = past.filter((was) => !review.earlier.findings.some((f) => same(f, was)));
        if (missed.length) {
          throw new ReviewRefused(
            `It doesn't say what happened to ${inWords(missed.map((each) => each.id))} from the last version here. Load the versions in order, or review it again.`,
          );
        }
        const { findings, draft } = workOut(
          review,
          review.earlier.findings.map((each) => past.find((was) => same(each, was)) ?? each),
        );

        const { architects, plan } = review.answers;
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO design_reviews
             (org_id, design_id, design_version, rules_version, rules, status, briefs, tasks, answers)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'running', $6::jsonb, $7::jsonb, $8::jsonb)
           RETURNING id`,
          [
            orgId,
            at.id,
            at.version,
            used.used,
            JSON.stringify(used.version),
            secretJson(
              plan.answer.map((brief) => ({ ...brief, design: at })),
              ["rules"],
            ),
            secretJson(tasksOf(review)),
            secretJson(
              ARCHITECTS.map((name) => {
                const { agent, at: when, answer } = architects[name];
                const { checked, findings: found } = toAnswer(answer);
                return {
                  architect: name,
                  agent,
                  at: when,
                  checked,
                  findings: [],
                  found: found.length,
                };
              }),
            ),
          ],
        );
        const reviewId = rows[0]?.id;
        const saved = reviewId && (await store.review(orgId, reviewId));
        if (!saved) throw new Error("The review wasn't saved");
        await tx.query(
          `INSERT INTO loaded_reviews
             (review_id, org_id, design_ref, design_version, tool, tool_version, models,
              rules_in_use, sha256, loaded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
          [
            saved.id,
            orgId,
            design.id,
            design.version,
            review.madeWith.tool,
            review.madeWith.version,
            JSON.stringify(review.models),
            used.inUse,
            review.sha256,
            input.byId,
          ],
        );
        const decision = await store.draft(saved, findings, {
          ...draft,
          agents: review.agents.map((each) => each.ref),
          models: review.models.map(toldModel),
        });
        // Ids and numbers only. The file's own words stay out of the log.
        await tx.query(
          "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'review.load', $3::jsonb)",
          [
            input.byId,
            orgId,
            JSON.stringify({
              design: at.id,
              version: at.version,
              review: saved.id,
              decision,
              sha256: review.sha256,
              rules: used.used,
              rulesInUse: used.inUse,
            }),
          ],
        );
        return { ...at, decision, joined: joins !== null };
      }),
  };
}
