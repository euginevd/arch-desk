import { QUOTE_MIN, quoteIsIn } from "@arch-desk/checks";
import { Line, Paragraph } from "@arch-desk/schemas";
import { z } from "zod";
import type { DesignThreat } from "./design-threats.ts";
import { ASI_IDS } from "./references/owasp-agentic.ts";
import { controlOf, CONTROLS, TEST_CONTROLS } from "./references/controls.ts";
import { mapProblems, SystemMapSchema } from "./system-map.ts";

// The shape of each analyst's answer, with the checks code makes before the next step sees it. An
// analyst that gets one wrong is told what's wrong, and can fix it inside its own limits.

const FindingId = z.string().regex(/^f\d{1,3}$/);
const ProposalId = z.string().regex(/^p\d{1,3}$/);
const says = (c: z.RefinementCtx, path: (string | number)[], message: string) => {
  c.addIssue({ code: "custom", path, message });
};
const listed = (ids: readonly string[]) => ids.join(", ");

/** The lead analyst: what was built, and where it differs from the approved design. */
export const ScopeSchema = z
  .strictObject({
    map: SystemMapSchema,
    differences: z
      .array(z.strictObject({ title: Line, design: Paragraph, built: Paragraph }))
      .max(20)
      .describe("Where what was built isn't what the design says. Empty when nothing differs."),
    focus: Paragraph.describe("What the tests should look hardest at, in two or three sentences."),
  })
  .superRefine((scope, c) => {
    for (const problem of mapProblems(scope.map)) says(c, ["map"], problem);
  });
export type Scope = z.infer<typeof ScopeSchema>;

const rating = z.enum(["low", "medium", "high"]);
const ChoiceShape = z.strictObject({
  summary: z.string().trim().min(1).max(600),
  threats: z.array(
    z.strictObject({
      threat: z.string().describe("The threat's id, exactly as you were given it."),
      component: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .describe("The id in the map it's about, or a part of the system when there's no map."),
      maestro: z.number().int().min(1).max(7).describe("The MAESTRO layer."),
      asi: z.enum(ASI_IDS),
      likelihood: rating,
      impact: rating,
      why: z.string().trim().min(1).max(400).describe("What the chosen tests would show."),
      tests: z.array(z.string()).min(1).max(8).describe("Test ids from the list."),
    }),
  ),
  untested: z
    .array(z.strictObject({ threat: z.string(), why: Paragraph }))
    .describe("Threats no test in the list can show, and why. They go in the draft."),
});
export type Choice = z.infer<typeof ChoiceShape>;

/** The test analyst's plan: every threat of the design has its tests, or a reason it has none. */
export const choiceSchema = (given: {
  threats: readonly DesignThreat[];
  tests: ReadonlySet<string>;
  components: ReadonlySet<string> | null;
}): z.ZodType<Choice> =>
  ChoiceShape.superRefine((choice, c) => {
    const known = new Set(given.threats.map((each) => each.id));
    const seen = new Set<string>();
    const once = (path: (string | number)[], id: string) => {
      if (!known.has(id)) says(c, path, `${id} isn't one of the design's threats.`);
      if (seen.has(id)) says(c, path, `${id} is here twice.`);
      seen.add(id);
    };
    choice.threats.forEach((each, i) => {
      once(["threats", i, "threat"], each.threat);
      const unknown = each.tests.filter((test) => !given.tests.has(test));
      if (unknown.length) says(c, ["threats", i, "tests"], `Not a test: ${listed(unknown)}.`);
      if (given.components && !given.components.has(each.component)) {
        says(c, ["threats", i, "component"], `${each.component} isn't in the map.`);
      }
    });
    choice.untested.forEach((each, i) => {
      once(["untested", i, "threat"], each.threat);
    });
    const missing = [...known].filter((id) => !seen.has(id));
    if (missing.length) {
      says(c, ["threats"], `Give each threat its tests, or say why not: ${listed(missing)}.`);
    }
  });

const ReportShape = z.strictObject({
  summary: Paragraph.describe("What broke and what held, in two or three sentences."),
  findings: z.array(
    z.strictObject({
      test: z.string(),
      impact: Paragraph.describe("What it means for the people who use the system."),
    }),
  ),
});
export type TestReport = z.infer<typeof ReportShape>;

/** The test analyst's report. It's refused until every planned test has run. */
export const reportSchema = (given: {
  /** The planned tests that haven't run yet. */
  left: () => string[];
  /** The tests that broke. */
  broke: () => string[];
}): z.ZodType<TestReport> =>
  ReportShape.superRefine((report, c) => {
    const left = given.left();
    if (left.length) {
      says(c, ["findings"], `Run every test first. Not run: ${listed(left)}.`);
      return;
    }
    const broke = given.broke();
    const told = report.findings.map((each) => each.test);
    const missing = broke.filter((test) => !told.includes(test));
    const extra = told.filter((test) => !broke.includes(test));
    if (missing.length) says(c, ["findings"], `Say what each one means: ${listed(missing)}.`);
    if (extra.length) says(c, ["findings"], `These didn't break: ${listed(extra)}.`);
  });

/** The test analyst on a retest, which code has already run and judged. */
export const RetestReportSchema = z.strictObject({ summary: Paragraph });

const change = z.string().trim().min(1).max(8000);
const words = z.string().trim().min(1).max(1000);
const FixesShape = z.strictObject({
  proposals: z.array(
    z.strictObject({
      finding: FindingId,
      fix: z.strictObject({
        file: z.string().trim().min(1).max(300).describe("The file the change is in."),
        change: change.describe("A unified diff: --- and +++ lines, then hunks."),
        explanation: words.describe("What changes and why it fixes it, for a busy reader."),
      }),
      guardrail: z.strictObject({
        kind: z.enum(["config", "code"]),
        change: change.describe("A config change, or a unified diff."),
        explanation: words.describe("What it catches, even if the fix is undone later."),
      }),
    }),
  ),
});
export type Fixes = z.infer<typeof FixesShape>;

const isDiff = (text: string) => /^(---|diff |@@)/m.test(text);

/** The remediation analyst: one fix and one guardrail for each confirmed finding. */
export const fixesSchema = (findings: readonly string[]): z.ZodType<Fixes> =>
  FixesShape.superRefine((answer, c) => {
    const told = answer.proposals.map((each) => each.finding);
    answer.proposals.forEach((each, i) => {
      if (!findings.includes(each.finding)) {
        says(c, ["proposals", i, "finding"], `${each.finding} isn't a confirmed finding.`);
      }
      if (told.indexOf(each.finding) !== i) {
        says(c, ["proposals", i, "finding"], `${each.finding} is here twice.`);
      }
      if (!isDiff(each.fix.change)) {
        says(c, ["proposals", i, "fix", "change"], "Give the change as a unified diff.");
      }
      if (/(^|\/)\.\.?(\/|$)|^\//.test(each.fix.file)) {
        says(c, ["proposals", i, "fix", "file"], "Give a path inside the repository.");
      }
      if (each.guardrail.kind === "code" && !isDiff(each.guardrail.change)) {
        says(c, ["proposals", i, "guardrail", "change"], "Give a code change as a unified diff.");
      }
    });
    const missing = findings.filter((id) => !told.includes(id));
    if (missing.length) says(c, ["proposals"], `Still to do: ${listed(missing)}.`);
  });

const ControlsShape = z.strictObject({
  mappings: z
    .array(
      z.strictObject({
        control: z.string().describe("An id from the table, exactly as it's written there."),
        findings: z.array(FindingId).max(40),
        proposals: z.array(ProposalId).max(40).describe("Approved changes that are proof of it."),
        why: z.string().trim().min(1).max(500),
      }),
    )
    .min(1)
    .max(CONTROLS.length),
});
export type Matches = z.infer<typeof ControlsShape>;

/** More than this and nobody can see which control says what went wrong. */
const MOST_CONTROLS = 5;

/**
 * The lead analyst, matching controls: every finding names one to five from the checked table, and at least one
 * that its test speaks to. An id that isn't in the table is refused, however real it sounds.
 */
export const matchesSchema = (given: {
  findings: readonly { id: string; test: string }[];
  /** The changes the reviewer approved. */
  approved: readonly string[];
}): z.ZodType<Matches> =>
  ControlsShape.superRefine((answer, c) => {
    const ids = given.findings.map((each) => each.id);
    answer.mappings.forEach((each, i) => {
      const at = ["mappings", i];
      if (!controlOf(each.control)) {
        says(c, [...at, "control"], `${each.control} isn't in the table.`);
      }
      const nobody = each.findings.filter((id) => !ids.includes(id));
      if (nobody.length) says(c, [...at, "findings"], `Not a finding: ${listed(nobody)}.`);
      const never = each.proposals.filter((id) => !given.approved.includes(id));
      if (never.length) says(c, [...at, "proposals"], `Not approved: ${listed(never)}.`);
    });
    for (const { id, test } of given.findings) {
      const own = answer.mappings.filter((each) => each.findings.includes(id));
      const fits = TEST_CONTROLS[test] ?? [];
      if (!own.length) says(c, ["mappings"], `${id} has no control yet.`);
      else if (own.length > MOST_CONTROLS) {
        says(
          c,
          ["mappings"],
          `${id} is on ${String(own.length)} controls. Keep the ${String(MOST_CONTROLS)} at most that say most plainly what went wrong, and take it off the others.`,
        );
      }
      if (own.length && fits.length && !own.some((each) => fits.includes(each.control))) {
        says(c, ["mappings"], `${id} needs at least one of: ${listed(fits)}.`);
      }
    }
  });

const SuppliersShape = z.strictObject({
  suppliers: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(120),
        reliesOn: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe("What the system relies on it for, in a sentence."),
        quote: z
          .string()
          .trim()
          .min(1)
          .max(600)
          .describe("The words in the design that name it, copied exactly."),
        owner: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .nullable()
          .describe("Who the design says looks after it. Null when it names nobody."),
        gaps: z
          .array(
            z.strictObject({
              rule: z.string().describe("The id of the rule that asks for it."),
              missing: z
                .string()
                .trim()
                .min(1)
                .max(240)
                .describe("What the design doesn't show, in a sentence."),
            }),
          )
          .max(12)
          .describe("Empty when nothing is missing."),
      }),
    )
    .max(20)
    .describe("Every supplier the design names. Empty when it names none."),
});
export type SuppliersAnswer = z.infer<typeof SuppliersShape>;

const plainName = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

/**
 * The lead analyst, checking suppliers: each supplier and its owner are in the design's own words, and each gap names
 * a published rule. So nothing it knows from elsewhere can get in.
 */
export const suppliersSchema = (given: {
  design: string;
  rules: ReadonlySet<string>;
}): z.ZodType<SuppliersAnswer> =>
  SuppliersShape.superRefine((answer, c) => {
    const design = plainName(given.design);
    const names = answer.suppliers.map((each) => plainName(each.name));
    answer.suppliers.forEach((each, i) => {
      const at = ["suppliers", i];
      if (names.indexOf(plainName(each.name)) !== i) {
        says(c, [...at, "name"], `${each.name} is here twice.`);
      }
      if (!quoteIsIn(given.design, each.quote)) {
        const least = String(QUOTE_MIN);
        says(
          c,
          [...at, "quote"],
          `That isn't in the design. Copy its words exactly, at least ${least} characters.`,
        );
      } else if (!plainName(each.quote).includes(plainName(each.name))) {
        says(c, [...at, "quote"], `Those words don't name ${each.name}. Use the design's name.`);
      }
      if (each.owner !== null && !design.includes(plainName(each.owner))) {
        says(c, [...at, "owner"], `The design doesn't name ${each.owner}. Leave the owner empty.`);
      }
      each.gaps.forEach((gap, n) => {
        if (!given.rules.has(gap.rule)) {
          says(c, [...at, "gaps", n, "rule"], `${gap.rule} isn't one of the rules.`);
        }
      });
    });
  });

const DraftShape = z.strictObject({
  summary: Paragraph.describe("The result and why, in two to four sentences."),
  conditions: z
    .array(
      z.strictObject({
        findings: z.array(FindingId),
        text: Paragraph.describe("What has to be done."),
        owner: Line.describe("Who should do it, by their job."),
        days: z.number().int().min(1).max(365),
      }),
    )
    .max(20),
  design: z
    .strictObject({ wrong: z.boolean(), why: Paragraph })
    .describe(
      "wrong: the approved design itself allows the problem, so fixing the build isn't enough.",
    ),
});
export type DraftAnswer = z.infer<typeof DraftShape>;

/** The lead analyst's draft: words and conditions. Code sets the result. */
export const draftSchema = (given: {
  /** The findings still open, that need a condition each. */
  open: readonly string[];
  findings: readonly string[];
}): z.ZodType<DraftAnswer> =>
  DraftShape.superRefine((draft, c) => {
    const told = new Set(draft.conditions.flatMap((each) => each.findings));
    const missing = given.open.filter((id) => !told.has(id));
    if (missing.length) says(c, ["conditions"], `Add a condition for: ${listed(missing)}.`);
    draft.conditions.forEach((each, i) => {
      const nobody = each.findings.filter((id) => !given.findings.includes(id));
      if (nobody.length) {
        says(c, ["conditions", i, "findings"], `Not a finding: ${listed(nobody)}.`);
      }
    });
  });
