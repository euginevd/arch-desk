import { SEARCH_LIMITS } from "@arch-desk/checks";
import { type AgentTool, agentTool } from "@arch-desk/engine";
import { DESIGN_RESULT_LABEL } from "@arch-desk/schemas";
import { z } from "zod";
import { auditPage } from "./audit-words.ts";
import type { Db } from "./db.ts";
import { designSearch } from "./design-search.ts";
import { type DesignPage, designView } from "./design-view.ts";
import type { Seen } from "./desk-answer.ts";
import { type Decision, designs, TEXT_GONE } from "./designs.ts";
import { type ConditionView, followUp } from "./follow-up.ts";
import { goLivePages } from "./go-live-pages.ts";
import { home } from "./home.ts";
import { type Action, can, type Worker } from "./roles.ts";
import { ruleUse } from "./rule-use.ts";
import { rules } from "./rules.ts";
import { decisionsSeen, opensDesign, teamsSeen } from "./work.ts";

// What the assistant can look up. Each tool names the same action as the page it stands for, goes
// through the same stores and is held to the same checks. The person comes from the question's own
// row, which their session wrote. Nothing the model says can change who's asking, and there's no
// tool here that changes anything.

/** One thing it looked up, in words for the panel. */
export interface DeskStep {
  title: string;
  detail: string;
}

export interface DeskToolsOptions {
  db: Db;
  seen: Seen;
  /** The person as they are now. Read for every look-up, so a role taken away counts at once. */
  who: () => Promise<Worker>;
  /** Saves a step, so the panel can show it while the rest runs. */
  onStep: (step: DeskStep) => Promise<void>;
}

/** The most one look-up hands back, in characters of a design, and in rows of a list. */
const TEXT = 16_000;
const ROWS = 60;

/** Said the same way when it isn't there and when the person can't open it. */
const NOT_FOUND = { notFound: "There's nothing with that id that this person can open." };

const cut = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most)}\n(The rest is left out.)` : text;
/** A fact is a line. A cell can hold far more. */
const short = (words: string | null) => words && cut(words, 300);
const few = <T>(rows: readonly T[]) => ({
  rows: rows.slice(0, ROWS),
  ...(rows.length > ROWS && { leftOut: rows.length - ROWS }),
});
const page = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join("/")}`;
const Id = z.string().trim().min(1).max(100);

export function deskTools({ db, seen, who, onStep }: DeskToolsOptions): Record<string, AgentTool> {
  const store = designs(db);
  const search = designSearch(db);

  /** One look-up: checks the person may, says what it's doing, and only then reads. */
  function tool<I>(
    action: Action,
    description: string,
    input: z.ZodType<I>,
    looksUp: (input: I) => string,
    read: (input: I, worker: Worker) => Promise<unknown>,
  ): AgentTool {
    return agentTool<I>({
      description,
      input,
      run: async (given) => {
        const worker = await who();
        await onStep({ title: "Looked up", detail: looksUp(given) });
        if (!can(worker.roles, action))
          return { notAllowed: "This person's role can't open this." };
        return read(given, worker);
      },
    });
  }

  /** What this person could do with a draft, for canPrepare. The pages' own checks decide it. */
  function preparable(worker: Worker, decision: Decision, blocks: readonly { reason: string }[]) {
    const { record, revision } = decision;
    if (record.status !== "draft" || !can(worker.roles, "decisions.decide")) return [];
    if (blocks.some((each) => each.reason === "own-design")) return [];
    const design = { id: record.designId, name: record.designName };
    const base = { decision: record.id, design, revision };
    const { result, conditions } = record;
    return [
      ...(blocks.length === 0 && result !== "send-back" && result !== "reject"
        ? [seen.action({ ...base, kind: "sign", result, conditions })]
        : []),
      seen.action({ ...base, kind: "send-back" }),
    ];
  }

  const designName = (at: DesignPage) => `${at.name}, version ${String(at.shown)}`;

  async function openDesign(worker: Worker, id: string, version?: number) {
    if (!(await opensDesign(store, worker, id))) return null;
    return designView(db).open(worker, id, version);
  }

  /** The record never changes, so what has happened to each condition since is said beside it. */
  const withState = (record: Decision["record"], since: readonly ConditionView[]) =>
    record.conditions.map((each, at) => {
      const now = since.find(({ decisionId, n }) => decisionId === record.id && n === at + 1);
      return {
        ...each,
        state: now?.state ?? null,
        met: now?.done ?? null,
        waitingForReview: now?.done ? false : now?.evidence.at(-1)?.kind === "evidence",
      };
    });

  return {
    whats_waiting: tool(
      "home.read",
      "What needs this person now, by role: drafts to sign, exceptions ending, tasks for their team, new rules to publish, newly signed decisions, and what the agents just finished.",
      z.strictObject({}),
      () => "what's waiting on you",
      async (_input, worker) => {
        const found = await home(db)(worker);
        const { projectTeam, namedArchitect } = found;
        return {
          source: seen.source("What's waiting on you", page("home")),
          ...found,
          // The Overview works these out from the server's own settings, which nothing here reads.
          ...(found.administrator && {
            notReadHere:
              "Sign-in, https, how long designs are kept, and how many new attacks the first gate stopped. Overview lists what needs attention there, so say so and point to it. Never say nothing needs fixing.",
          }),
          projectTeam: projectTeam && { waiting: projectTeam.waiting },
          namedArchitect: namedArchitect && {
            figures: namedArchitect.figures,
            exceptions: namedArchitect.exceptions,
            toSign: namedArchitect.toSign.map(
              ({ id, name, team, days, decision, openFindings }) => ({
                ...{
                  design: id,
                  name,
                  team: team.name,
                  days,
                  decision: decision?.id,
                  openFindings,
                },
              }),
            ),
          },
        };
      },
    ),

    list_designs: tool(
      "designs.read",
      "Every design this person can open: where each is, who has it, why it's stuck, and how many findings are open. Newest first.",
      z.strictObject({}),
      () => "the designs you can open",
      async (_input, worker) => {
        const found = await store.list(worker.orgId, teamsSeen(worker));
        return {
          source: seen.source("Designs", page("designs")),
          ...few(
            found.map((each) => ({
              id: each.id,
              name: each.name,
              team: each.team.name,
              aiSystem: each.aiSystem,
              version: each.version,
              at: each.column,
              status: each.status.says,
              now: each.who.says,
              days: each.days,
              stuck: each.stuck?.reason ?? null,
              openFindings: each.openFindings,
              decision: each.decision,
            })),
          ),
        };
      },
    ),

    search_designs: tool(
      "designs.read",
      "Finds words inside every design this person can open, in the latest version of each. Give the few words that matter, and other ways to say them: for data kept overseas, also offshore and the names of countries. One match is enough, and the best come first. It matches words, not meaning, so read the section before you rely on it.",
      z.strictObject({
        words: z.array(z.string().trim().min(1).max(60)).min(1).max(SEARCH_LIMITS.terms),
      }),
      ({ words }) => `"${words.join('", "')}" in the designs`,
      async ({ words }, worker) => {
        // Each entry is looked for as it's given, so two words together stay together.
        const asked = words.map((each) =>
          /\s/.test(each) ? `"${each.replaceAll('"', "")}"` : each,
        );
        const answer = await search.find(
          worker,
          asked.join(" ").slice(0, SEARCH_LIMITS.words),
          "any",
        );
        return {
          ...answer,
          found: answer.found.map((each) => ({
            source: seen.source(
              `${each.name}, version ${String(each.version)}`,
              page("designs", each.id),
            ),
            ...each,
          })),
        };
      },
    ),

    list_key_facts: tool(
      "designs.read",
      "What every design this person can open says about itself, side by side: owner, where it runs, whether data goes overseas, how sensitive its data is, and the systems it touches. Use it for a question about which designs do something. null or an empty list means the design doesn't say in its tables, not that the answer is no, so count those apart and look inside them with search_designs.",
      z.strictObject({}),
      () => "the key facts of the designs you can open",
      async (_input, worker) => {
        const { designs: found, textGone } = await search.facts(worker);
        return {
          textGone,
          ...few(
            found.map((each) => ({
              source: seen.source(
                `${each.name}, version ${String(each.version)}`,
                page("designs", each.id),
              ),
              id: each.id,
              name: each.name,
              team: each.team,
              owner: short(each.owner),
              technicalOwner: short(each.technicalOwner),
              hosting: short(each.hosting),
              overseas: each.overseas && {
                answer: each.overseas.answer,
                says: short(each.overseas.says),
              },
              sensitivity: each.sensitivity.slice(0, 8).map(short),
              systems: each.systems.slice(0, 15).map(short),
            })),
          ),
        };
      },
    ),

    open_design: tool(
      "designs.read",
      "One design's review: its state, sections, findings and decision, with whether each condition has been met since it was signed. A condition with met filled in is done. Each finding has its own source. Use read_section for the design's own words. Leave version out for the latest.",
      z.strictObject({ design: Id, version: z.number().int().positive().optional() }),
      ({ design }) => `design ${design}`,
      async ({ design, version }, worker) => {
        const at = await openDesign(worker, design, version);
        if (!at) return NOT_FOUND;
        const link = page("designs", at.id);
        const { decision, review } = at;
        const full = decision && (await store.decision(worker.orgId, decision.id));
        return {
          source: seen.source(designName(at), link),
          id: at.id,
          name: at.name,
          team: at.team.name,
          aiSystem: at.aiSystem,
          version: at.shown,
          latestVersion: at.version,
          submittedBy: at.submittedBy.name,
          submittedAt: at.submittedAt,
          now: at.who.says,
          stuck: at.stuck?.reason ?? null,
          waiting: at.waiting,
          toAdd: at.add,
          textDeleted: at.textDeleted ? TEXT_GONE : null,
          sections: at.sections.map(({ id, heading }) => ({ id, heading: cut(heading, 200) })),
          review: review && {
            status: review.status,
            rulesVersion: review.rules.version,
            gaps: review.gaps,
            findings: few(
              review.findings.map((each) => ({
                source: seen.source(`Finding ${each.id} on ${at.name}`, link),
                id: each.id,
                title: each.title,
                rule: each.rule,
                ruleName: each.ruleIs?.name,
                level: each.level,
                status: each.status,
                where: each.where,
                evidence: each.evidence,
                why: each.why,
                fix: each.fix,
                raisedBy: each.addedBy ? [each.addedBy.name] : each.raisedBy,
                teamSaysFixed: each.claim?.note ?? null,
                exception: each.exception && {
                  id: each.exception.id,
                  endsOn: each.exception.endsOn,
                  by: each.exception.acceptedBy.name,
                },
              })),
            ),
          },
          decision: decision && {
            source: seen.source(
              `${decision.status === "draft" ? "Draft decision" : "Decision"} ${decision.id}, ${at.name}`,
              link,
            ),
            id: decision.id,
            status: decision.status,
            says: decision.says,
            ...(full?.record.signature && {
              conditions: withState(
                full.record,
                await followUp(db).conditions(worker.orgId, full.record.designId),
              ),
            }),
            decided: decision.decided,
            whyNotSigned: decision.blocks.map((each) => each.message),
            canPrepare: full ? preparable(worker, full, decision.blocks) : [],
          },
        };
      },
    ),

    read_section: tool(
      "designs.read",
      "The design's own words in one section, by the id open_design gives, such as s-3. They're the project team's claims, not facts someone checked.",
      z.strictObject({
        design: Id,
        section: z.string().regex(/^s-\d{1,4}$/),
        version: z.number().int().positive().optional(),
      }),
      ({ design, section }) => `section ${section.slice(2)} of design ${design}`,
      async ({ design, section, version }, worker) => {
        const at = await openDesign(worker, design, version);
        if (at?.textDeleted) return { note: TEXT_GONE };
        const found = at?.sections.find((each) => each.id === section);
        if (!at || !found) return NOT_FOUND;
        return {
          source: seen.source(
            `${designName(at)}: ${found.heading || "the start"}`,
            page("designs", at.id),
          ),
          heading: found.heading,
          text: cut(found.text, TEXT),
        };
      },
    ),

    find_decisions: tool(
      "decisions.read",
      "Decision records, newest first: signed, sent back, superseded and, for a named architect, drafts. Give words from a design's name or an id to narrow it, or an empty text for all.",
      z.strictObject({ words: z.string().trim().max(100) }),
      ({ words }) => (words ? `decisions about "${words}"` : "the decisions"),
      async ({ words }, worker) => {
        const found = await store.decisions(worker.orgId, {
          statuses: decisionsSeen(worker),
          words: words || undefined,
        });
        return {
          source: seen.source("Decisions", page("decisions")),
          ...few(
            found.map(({ record, team, sentBack }) => ({
              id: record.id,
              design: record.designName,
              team,
              status: record.status,
              result: DESIGN_RESULT_LABEL[record.result],
              by: record.signature?.by.name ?? sentBack?.by ?? null,
              at: record.signature?.at ?? sentBack?.at ?? record.draftedAt,
            })),
          ),
        };
      },
    ),

    open_decision: tool(
      "decisions.read",
      "One decision record: what it says, its conditions and whether each has been met since, open points, reasons and signature. A condition with met filled in is done, so don't call it open.",
      z.strictObject({ decision: Id }),
      ({ decision }) => `decision ${decision}`,
      async ({ decision: id }, worker) => {
        const found = await store.decision(worker.orgId, id);
        const may = decisionsSeen(worker);
        if (!found || (may && !may.includes(found.record.status))) return NOT_FOUND;
        const { record, sentBack } = found;
        const draft = record.status === "draft";
        // Whether it can be signed is the review page's call, so it's asked the same way.
        const at = draft ? await openDesign(worker, record.designId, record.versions.design) : null;
        const blocks = at?.decision?.blocks ?? [];
        const since = draft ? [] : await followUp(db).conditions(worker.orgId, record.designId);
        return {
          source: seen.source(
            `${draft ? "Draft decision" : "Decision"} ${record.id}, ${record.designName}`,
            draft ? page("designs", record.designId) : page("decisions", record.id),
          ),
          id: record.id,
          design: { id: record.designId, name: record.designName, version: record.versions.design },
          team: found.team,
          status: record.status,
          result: DESIGN_RESULT_LABEL[record.result],
          summary: record.summary,
          conditions: withState(record, since),
          openPoints: record.openPoints.map((each) => each.text),
          tradeOffs: record.tradeOffs,
          findings: record.findings.map(({ id: finding, title, rule, level, status }) => ({
            ...{ id: finding, title, rule, level, status },
          })),
          rulesVersion: record.versions.rules.version,
          signed: record.signature,
          sentBack,
          replaces: record.replaces,
          replacedBy: record.replacedBy,
          whyNotSigned: blocks.map((each) => each.message),
          canPrepare: at ? preparable(worker, found, blocks) : [],
        };
      },
    ),

    list_exceptions: tool(
      "exceptions.read",
      "Findings a named architect accepted until a date, the ones ending soonest first.",
      z.strictObject({}),
      () => "the exceptions",
      async (_input, worker) => {
        const found = await store.exceptions(worker.orgId);
        return {
          source: seen.source("Exceptions", page("decisions")),
          ...few(
            found.map((each) => {
              const design = { id: each.designId, name: each.designName };
              const asks =
                can(worker.roles, "exceptions.ask-fix") &&
                each.state !== "closed" &&
                !each.fixAsked;
              return {
                ...{ id: each.id, design, team: each.team.name, finding: each.findingId },
                ...{ title: each.title, rule: each.rule, level: each.level, reason: each.reason },
                ...{ acceptedBy: each.acceptedBy.name, endsOn: each.endsOn, state: each.state },
                ...{ daysLeft: each.daysLeft, fixAsked: each.fixAsked },
                canPrepare: asks
                  ? [
                      seen.action({
                        kind: "ask-fix",
                        exception: each.id,
                        finding: each.title,
                        design,
                        team: each.team.name,
                      }),
                    ]
                  : [],
              };
            }),
          ),
        };
      },
    ),

    list_rules: tool(
      "rules.read",
      "The principles, standards and patterns in use now: each one's id, name, type, and how many reviews used it and broke it this month. Open one with open_rule for its words.",
      z.strictObject({}),
      () => "the rules in use",
      async (_input, worker) => {
        const [inUse, counts] = await Promise.all([
          rules(db).inUse(worker.orgId),
          ruleUse(db).counts(worker.orgId),
        ]);
        if (!inUse) return { nothing: "No rules are published yet." };
        return {
          source: seen.source(
            `Standards, version ${String(inUse.version.version)}`,
            page("standards"),
          ),
          // A rule is short here, so the whole list fits.
          rules: inUse.rules.map(({ id, name, type, strength }) => ({
            ...{ id, name, type, strength },
            reviews: counts.get(id)?.reviews ?? 0,
            brokenThisMonth: counts.get(id)?.broken ?? 0,
          })),
        };
      },
    ),

    open_rule: tool(
      "rules.read",
      "One rule in use: its words, why it's there, what passes and fails, and which open reviews this person can see have broken it.",
      z.strictObject({ rule: Id }),
      ({ rule }) => `rule ${rule}`,
      async ({ rule: id }, worker) => {
        const inUse = await rules(db).inUse(worker.orgId);
        const rule = inUse?.rules.find((each) => each.id === id);
        if (!inUse || !rule) return NOT_FOUND;
        const { name, type, strength, owner, text, why, passes, fails, forProject } = rule;
        return {
          source: seen.source(`${rule.id}, ${name}`, page("standards", rule.id)),
          ...{ id, name, type, strength, owner, text, why, passes, fails, forProject },
          version: inUse.version.version,
          openReviews: can(worker.roles, "designs.read")
            ? (await ruleUse(db).open(worker.orgId, id, teamsSeen(worker))).map((each) => ({
                design: each.design,
                broken: each.broken,
              }))
            : null,
        };
      },
    ),

    go_live_reviews: tool(
      "testing.read",
      "Go-live: each system built from a signed design, and where it is on its way to going live. With a design's id, its latest review, its findings and their fixes.",
      z.strictObject({ design: Id.optional() }),
      ({ design }) => (design ? "one system's go-live review" : "the systems going live"),
      async ({ design: id }, worker) => {
        if (!worker.features.includes("assurance-team")) {
          return { nothing: "AI testing is switched off." };
        }
        // The same two reads as the pages, so it never tells anyone more than they'd see there.
        const pages = goLivePages(db);
        if (id === undefined) {
          const rows = await pages.rows(worker);
          return {
            source: seen.source("AI testing", page("go-live")),
            rows: rows.map(({ design, stage, decision, since }) => ({
              ...{ design: design.id, system: design.name, team: design.team },
              ...{ stage: stage.says, waitingOn: stage.waitingOn, since, decision },
            })),
          };
        }
        const found = await pages.page(worker, id, null);
        if (!found) return NOT_FOUND;
        const { review, design, stage } = found;
        return {
          source: seen.source(`Go-live review of ${design.name}`, page("go-live", design.id)),
          system: design.name,
          stage: stage.says,
          signed: review?.review.signoff && { result: review.review.signoff.result },
          findings: few(
            (review?.findings ?? []).map(
              ({ title, severity, status, why, fix, owner, retest }) => ({
                ...{ title, severity, status, why, fix, owner, retest: retest?.outcome ?? null },
              }),
            ),
          ),
        };
      },
    ),

    read_audit_log: tool(
      "audit.read",
      "The newest entries in the audit log: who changed what, and when.",
      z.strictObject({}),
      () => "the audit log",
      async (_input, worker) => {
        const { entries } = await auditPage(db, worker.orgId, null);
        return {
          source: seen.source("Audit log", page("audit")),
          rows: entries.map(({ at, by, what }) => ({ at, by, what })),
        };
      },
    ),
  };
}
