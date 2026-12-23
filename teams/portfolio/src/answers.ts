import { quoteIsIn } from "@arch-desk/checks";
import { ruleText } from "@arch-desk/engine";
import {
  DateSchema,
  Line,
  NewPlanFindingSchema,
  Paragraph,
  PLAN_CHANGES,
  PLAN_RESULTS,
  type PlanFinding,
  RuleIdSchema,
  type System,
  SystemCodeSchema,
} from "@arch-desk/schemas";
import { z } from "zod";
import { strangeFigures } from "./figures.ts";
import { endingSoon, entry, running } from "./list.ts";
import { type Checker, CHECKERS, type PlanInput, RAISES } from "./team.ts";

// The shape of each handoff, with the checks code makes before the next step sees it. Every system
// named has to be in the list, every quote has to be in that system's own entry, and every figure
// and date has to be one the planner was given. A planner that gets one wrong is told what's wrong,
// and can fix it inside its own limits.

const Codes = z.array(SystemCodeSchema);
const list = (items: readonly string[]) => items.join(", ");
const repeated = (items: readonly string[]) => items.filter((each, i) => items.indexOf(each) !== i);
const without = (items: readonly string[], others: readonly string[]) =>
  items.filter((each) => !others.includes(each));
/** The two lists as one string each, to see if they name the same systems. */
const same = (a: readonly string[], b: readonly string[]) =>
  [...a].sort().join() === [...b].sort().join();

type Say = (path: PropertyKey[], message: string) => void;
const saying =
  (c: z.RefinementCtx): Say =>
  (path, message) => {
    c.addIssue({ code: "custom", path, message });
  };

/** The checks every handoff shares, for one list and one set of rules. */
function checks(input: PlanInput, also = "") {
  const byCode = new Map(input.systems.map((each) => [each.code, each]));
  const live = running(input.systems).map((each) => each.code);
  const rules = `${ruleText(input.rules)}\n${input.today}\n${also}`;
  const names = (system: System, text: string) =>
    text.includes(system.name) || new RegExp(`(?<![\\w-])${system.code}(?![\\w-])`, "i").test(text);

  return {
    byCode,
    live,
    /** Systems that aren't in the list, or are named twice. */
    systems: (say: Say, path: PropertyKey[], codes: readonly string[]) => {
      const unknown = without(codes, [...byCode.keys()]);
      if (unknown.length) say(path, `There's no such system in the list: ${list(unknown)}.`);
      const twice = repeated(codes);
      if (twice.length) say(path, `These are named twice: ${list(twice)}.`);
    },
    /**
     * Every figure and date has to come from the systems the words are about: one system's cost
     * can't be given to another. Rules and earlier findings count as given too.
     */
    figures: (say: Say, path: PropertyKey[], text: string, codes: readonly string[]) => {
      const about = input.systems.filter((each) => codes.includes(each.code) || names(each, text));
      const strange = strangeFigures(text, `${about.map(entry).join("\n")}\n${rules}`);
      if (strange.length) {
        say(
          path,
          `You weren't given this for the systems you name here: ${list(strange)}. Use only the figures and dates in the list, exactly as they are. If one is missing, say it's missing.`,
        );
      }
    },
  };
}

// ---------- Hand out ----------

/** What the lead planner hands out: the rules each one needs, and where to look first. */
export type Scope = { agent: Checker; rules: string[]; focus: string }[];

export function scopeSchema(input: PlanInput) {
  const known = input.rules.map((rule) => rule.id);
  const { figures } = checks(input);
  return z
    .strictObject({
      planners: z
        .array(
          z.strictObject({
            agent: z.enum(CHECKERS),
            rules: z.array(RuleIdSchema),
            focus: Paragraph,
          }),
        )
        .length(CHECKERS.length),
    })
    .superRefine(({ planners }, c) => {
      const say = saying(c);
      const missing = without(
        CHECKERS,
        planners.map((each) => each.agent),
      );
      if (missing.length)
        say(["planners"], `Brief each of the three once. Missing: ${list(missing)}.`);
      planners.forEach((each, i) => {
        const unknown = without(each.rules, known);
        if (unknown.length)
          say(["planners", i, "rules"], `There's no such rule: ${list(unknown)}.`);
        figures(say, ["planners", i, "focus"], each.focus, []);
      });
    });
}

// ---------- Check ----------

const Checked = Paragraph.describe("What you checked, in a sentence or two.");

/** What the application and technology planners hand in. */
export const FindingsSchema = z.strictObject({
  gaps: Codes.describe(
    "The code of every system where your field is blank. Leave out retired ones.",
  ),
  findings: z.array(NewPlanFindingSchema).max(60),
  checked: Checked,
});
export type Findings = z.infer<typeof FindingsSchema>;

export function findingsSchema(
  name: keyof typeof RAISES,
  input: PlanInput,
  also = "",
): z.ZodType<Findings> {
  const { byCode, live, systems, figures } = checks(input, also);
  const field = name === "application-planner" ? "owner" : "endOfLife";
  const blank = live.filter((code) => byCode.get(code)?.[field] === null);
  const rules = new Set(input.rules.map((rule) => rule.id));
  return FindingsSchema.superRefine((answer, c) => {
    const say = saying(c);
    if (!same(answer.gaps, blank)) {
      const [left, extra] = [without(blank, answer.gaps), without(answer.gaps, blank)];
      say(
        ["gaps"],
        `${left.length ? `These are blank in the list too: ${list(left)}. ` : ""}${extra.length ? `These aren't blank: ${list(extra)}. ` : ""}Name each blank one once.`,
      );
    }
    answer.findings.forEach((finding, i) => {
      const at = (key: string) => ["findings", i, key];
      systems(say, at("systems"), finding.systems);
      if (!RAISES[name].includes(finding.kind)) {
        say(at("kind"), `You only raise ${RAISES[name].join(" and ")}. Leave this one out.`);
      }
      if (finding.rule !== null && !rules.has(finding.rule)) {
        say(
          at("rule"),
          `${finding.rule} isn't one of the rules you were given. Say null for none.`,
        );
      }
      const retired = without(finding.systems, live).filter((code) => byCode.has(code));
      if (retired.length) say(at("systems"), `These are retired already: ${list(retired)}.`);
      for (const { system, quote } of finding.evidence) {
        const own = byCode.get(system);
        if (!own || !finding.systems.includes(system)) {
          say(at("evidence"), `${system} isn't one of this finding's systems.`);
        } else if (!quoteIsIn(entry(own), quote)) {
          say(at("evidence"), `These words aren't in ${system}'s entry. Copy one line exactly.`);
        }
      }
      if (finding.kind === "double-up") {
        if (finding.systems.length < 2)
          say(at("systems"), "A double-up needs two or more systems.");
        const quoted = finding.evidence.map((each) => each.system);
        const unshown = without(finding.systems, quoted);
        if (unshown.length) say(at("evidence"), `Quote a line for ${list(unshown)} as well.`);
      }
      if (finding.kind === "end-of-life") {
        const none = finding.systems.filter((code) => byCode.get(code)?.endOfLife === null);
        if (none.length) {
          say(
            at("systems"),
            `The list gives no end-of-life date for ${list(none)}, so it's a gap.`,
          );
        }
      }
      for (const key of ["title", "why", "fix"] as const) {
        figures(say, at(key), finding[key], finding.systems);
      }
    });
    const pairs = answer.findings
      .filter((each) => each.kind === "double-up")
      .map((each) => [...each.systems].sort().join(" and "));
    if (repeated(pairs).length) say(["findings"], `Raised twice: ${list(repeated(pairs))}.`);
    if (name === "technology-planner") {
      const raised = answer.findings
        .filter((each) => each.kind === "end-of-life")
        .flatMap((each) => each.systems);
      const missed = without(
        endingSoon(input.systems, input.today).map((each) => each.code),
        raised,
      );
      if (missed.length) {
        say(
          ["findings"],
          `Support for these has ended, or ends within 12 months, so raise each one: ${list(missed)}.`,
        );
      }
    }
    figures(say, ["checked"], answer.checked, []);
  });
}

export const CostsSchema = z.strictObject({
  costs: z.array(
    z.strictObject({
      system: SystemCodeSchema,
      yearly: z.number().nullable().describe("The figure in the list, or null when it's blank."),
    }),
  ),
  /** Code adds up what each one saves, so there's no figure to give. */
  options: z
    .array(z.strictObject({ title: Line, stops: Codes.min(1).max(20), why: Paragraph }))
    .max(12),
  checked: Checked,
});
export type Costs = z.infer<typeof CostsSchema>;

export function costsSchema(input: PlanInput, totals: string): z.ZodType<Costs> {
  const { byCode, live, systems, figures } = checks(input, totals);
  return CostsSchema.superRefine((answer, c) => {
    const say = saying(c);
    const given = answer.costs.map((each) => each.system);
    if (!same(given, live)) {
      say(
        ["costs"],
        `Give every system that isn't retired once. Missing: ${list(without(live, given)) || "none"}. Not needed: ${list([...without(given, live), ...repeated(given)]) || "none"}.`,
      );
    }
    answer.costs.forEach(({ system, yearly }, i) => {
      const own = byCode.get(system);
      if (own && own.yearlyCost !== yearly) {
        say(
          ["costs", i, "yearly"],
          own.yearlyCost === null
            ? `The list has no cost for ${system}. Give null, not a guess.`
            : `The list says ${String(own.yearlyCost)} for ${system}. Give that.`,
        );
      }
    });
    answer.options.forEach((option, i) => {
      systems(say, ["options", i, "stops"], option.stops);
      const retired = without(option.stops, live).filter((code) => byCode.has(code));
      if (retired.length) say(["options", i, "stops"], `Already retired: ${list(retired)}.`);
      figures(say, ["options", i, "title"], option.title, option.stops);
      figures(say, ["options", i, "why"], option.why, option.stops);
    });
    figures(say, ["checked"], answer.checked, []);
  });
}

// ---------- Order ----------

const Step = z.number().int().positive();
export const RoadmapSchema = z.strictObject({
  /** In order, first one first. */
  steps: z
    .array(
      z.strictObject({
        title: Line,
        change: z.enum(PLAN_CHANGES),
        systems: Codes.min(1).max(20),
        by: DateSchema.nullable().describe(
          "The end-of-life date of one of these systems, or null when the list gives none.",
        ),
        waitsFor: z.array(Step).describe("The places of earlier steps, counting from 1."),
        why: Paragraph,
      }),
    )
    .max(60),
  clashes: z.array(z.strictObject({ steps: z.array(Step).min(2), text: Paragraph })).max(20),
});
export type Roadmap = z.infer<typeof RoadmapSchema>;

export function roadmapSchema(
  input: PlanInput,
  findings: readonly PlanFinding[],
  also: string,
): z.ZodType<Roadmap> {
  const { byCode, live, systems, figures } = checks(input, also);
  return RoadmapSchema.superRefine((answer, c) => {
    const say = saying(c);
    answer.steps.forEach((step, i) => {
      const at = (key: string) => ["steps", i, key];
      systems(say, at("systems"), step.systems);
      const retired = without(step.systems, live).filter((code) => byCode.has(code));
      if (retired.length) say(at("systems"), `Already retired: ${list(retired)}.`);
      const dates = step.systems.flatMap((code) => byCode.get(code)?.endOfLife ?? []);
      if (step.by !== null && !dates.includes(step.by)) {
        say(
          at("by"),
          `${step.by} isn't an end-of-life date of these systems. ${dates.length ? `Give ${dates.join(" or ")}` : "The list gives none, so say null"}.`,
        );
      }
      // Only on what's before it, so the order can always be followed.
      const later = step.waitsFor.filter((each) => each > i);
      if (later.length) {
        say(at("waitsFor"), `Step ${String(i + 1)} can only wait for a step before it.`);
      }
      figures(say, at("title"), step.title, step.systems);
      figures(say, at("why"), step.why, step.systems);
    });
    const done = answer.steps.map((each) => `${each.change} ${[...each.systems].sort().join()}`);
    if (repeated(done).length) say(["steps"], "Two steps make the same change. Keep one.");
    const changed = answer.steps.flatMap((each) => each.systems);
    const open = findings.filter(
      (each) => each.level === "high" && !each.systems.some((code) => changed.includes(code)),
    );
    if (open.length) {
      say(["steps"], `These are high, so each needs a step: ${list(open.map((each) => each.id))}.`);
    }
    answer.clashes.forEach((clash, i) => {
      const wrong = clash.steps.filter((each) => each > answer.steps.length);
      if (wrong.length) say(["clashes", i, "steps"], `There's no step ${wrong.join(" or ")}.`);
      const about = clash.steps.flatMap((each) => answer.steps[each - 1]?.systems ?? []);
      figures(say, ["clashes", i, "text"], clash.text, about);
    });
  });
}

// ---------- Draft ----------

export const JoinSchema = z.strictObject({
  summary: Paragraph,
  results: z.array(
    z.strictObject({
      system: SystemCodeSchema,
      result: z.enum(PLAN_RESULTS),
      replacedBy: SystemCodeSchema.nullable().describe(
        "The system in the list that takes over, or null when none does.",
      ),
      why: Paragraph,
    }),
  ),
  disagreements: z.array(z.strictObject({ systems: Codes.min(1), text: Paragraph })).max(20),
});
export type Join = z.infer<typeof JoinSchema>;

export function joinSchema(input: PlanInput, roadmap: Roadmap, also: string): z.ZodType<Join> {
  const { byCode, live, systems, figures } = checks(input, also);
  return JoinSchema.superRefine((answer, c) => {
    const say = saying(c);
    const given = answer.results.map((each) => each.system);
    if (!same(given, live)) {
      say(
        ["results"],
        `Give every system that isn't retired one result. Missing: ${list(without(live, given)) || "none"}. Not needed: ${list([...without(given, live), ...repeated(given)]) || "none"}.`,
      );
    }
    const results = new Map(answer.results.map((each) => [each.system, each.result]));
    answer.results.forEach(({ system, result, replacedBy, why }, i) => {
      const at = (key: string) => ["results", i, key];
      const changes = roadmap.steps
        .filter((step) => step.systems.includes(system))
        .map((step) => step.change);
      if (result === "keep" ? changes.length > 0 : !changes.includes(result)) {
        say(
          at("result"),
          changes.length
            ? `The roadmap has a step to ${changes.join(" and ")} ${system}, so its result has to say so.`
            : `The roadmap has no step for ${system}, so its result is keep.`,
        );
      }
      if (replacedBy !== null) {
        const next = byCode.get(replacedBy);
        if (!next) say(at("replacedBy"), `There's no such system in the list: ${replacedBy}.`);
        else if (result === "keep" || result === "improve") {
          say(at("replacedBy"), `${system} stays, so nothing takes over from it. Say null.`);
        } else if (
          replacedBy === system ||
          !["keep", "improve"].includes(results.get(replacedBy) ?? "")
        ) {
          say(
            at("replacedBy"),
            `${replacedBy} doesn't stay, so it can't take over from ${system}.`,
          );
        }
      }
      figures(say, at("why"), why, replacedBy ? [system, replacedBy] : [system]);
    });
    answer.disagreements.forEach((each, i) => {
      systems(say, ["disagreements", i, "systems"], each.systems);
      figures(say, ["disagreements", i, "text"], each.text, each.systems);
    });
    figures(say, ["summary"], answer.summary, []);
  });
}
