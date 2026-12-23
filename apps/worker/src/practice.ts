import { isThereOnce, type SectionId } from "@arch-desk/checks";
import { DESIGN_CHECKER, DESIGN_WRITER, FINDING_FIXER } from "@arch-desk/api/draft-writer";
import { DIAGRAM_READER } from "@arch-desk/api/picture-reader";
import { DESIGN_REWRITER, DESIGN_SORTER } from "@arch-desk/api/rewrite";
import { AML_AGENTS } from "@arch-desk/api/demo-data";
import type { Agent, LanguageModel } from "@arch-desk/engine";
import {
  type Given,
  handedIn,
  joinByRule,
  modelsThreats,
  type Play,
  playing,
  ruleIds,
  threatModelFor,
  type ToolCall,
  type ToolResult,
} from "@arch-desk/architecture/testing";
import type { NewFinding } from "@arch-desk/schemas";
import { standInPlanners } from "@arch-desk/portfolio/testing";

// Practice answers for the demo: the whole path works from a design to a signed decision, with no
// AI model, no key and no cost. Simple rules in code write each answer. Everything a person reads
// says so, and the record names this instead of a model. It never runs outside a demo.

/** What the record has where a model's name goes. */
export const PRACTICE = "Practice answers (no AI model)";
export const SAYS = "Practice review, with no AI model.";

/** One thing the practice review looks for in a design. */
interface Sign {
  by: string;
  /** Words that show the problem. The sentence they're in is the evidence. */
  bad: RegExp;
  /** Words anywhere in what the architect read that answer it. */
  answered?: RegExp;
  /** Which rule it breaks: the first whose name fits. */
  rule: RegExp;
  finding: Pick<NewFinding, "title" | "where" | "why" | "fix"> & { level: "medium" | "low" };
}

const SIGNS: readonly Sign[] = [
  {
    by: "domain-architect",
    bad: /\b(evidence|photo|record|data)s?\b[^.]*\b(stays?|kept|stored?|saved)\b[^.]*/i,
    answered: /\b(store|data|records?|evidence)\b[^.]*\b(owned by|owner is|owns)\b|\bowns the\b/i,
    rule: /\bdata\b.*\bowner\b|\bowns?\b.*\bdata\b/i,
    finding: {
      title: "Nobody owns the stored data",
      where: "Data",
      level: "medium",
      why: "With no owner, nobody decides who can open it, or when it's deleted.",
      fix: "Name who owns it, and say how long it's kept.",
    },
  },
  {
    by: "security-architect",
    bad: /\b(as (they were )?typed|free text|as written by)\b/i,
    answered: /\b(treated|marked|handled) as data\b/i,
    rule: /input is data|instruction|prompt injection/i,
    finding: {
      title: "Words from outside could steer the agents",
      where: "Data",
      level: "medium",
      why: "Anyone can type an instruction there, and an agent could follow it.",
      fix: "Mark those words as data, and flag any that read like an instruction.",
    },
  },
  {
    by: "solution-architect",
    bad: /\bevery (minute|few seconds|second|\d+ (seconds|minutes))\b/i,
    rule: /\bevents\b/i,
    finding: {
      title: "One system keeps asking another for news",
      where: "Systems",
      level: "low",
      why: "Most of those calls find nothing, and they load both systems.",
      fix: "Have the other system say when something changes, through an approved interface.",
    },
  },
  {
    by: "domain-architect",
    bad: /\b(overseas|another country|outside australia)\b/i,
    rule: /australia|home region/i,
    finding: {
      title: "Customer data leaves the country",
      where: "Data",
      level: "medium",
      why: "Another country's laws can apply to it.",
      fix: "Keep it in the home region.",
    },
  },
  {
    by: "security-architect",
    bad: /\b(shared|one) (login|password|account)\b/i,
    rule: /own login|own identity|sign-in|single sign/i,
    finding: {
      title: "People share one login",
      where: "Security",
      level: "medium",
      why: "Nobody can tell who did what.",
      fix: "Give each person their own sign-in.",
    },
  },
];

const PARTS = ["design", "summary", "diagram", "data", "systems"];
const sentences = (text: string) =>
  text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((each) => each.trim())
    .filter((each) => each.length >= 12 && !/^(#|```|\||<!--)/.test(each));

/** Each rule in a prompt: its id, its name, and whether breaking it is always high. */
function rulesGiven(given: Given) {
  const each = /^([A-Z]+-\d+): (.*) \(\w+, (\w+), owned by /gm;
  return [...given.part("rules").matchAll(each)].map(([, id = "", name = "", strength]) => ({
    id,
    name,
    must: strength === "must",
  }));
}

/** What one architect finds: each sign in the parts it reads, against the rules it was given. */
function reviewed(agent: string, given: Given): unknown {
  const text = PARTS.map(given.part).join("\n");
  const rules = rulesGiven(given);
  const findings = SIGNS.flatMap((sign): NewFinding[] => {
    const rule = rules.find((each) => sign.rule.test(each.name));
    const quote = sentences(text).find((each) => sign.bad.test(each));
    if (sign.by !== agent || !rule || !quote || sign.answered?.test(text)) return [];
    const { level, ...words } = sign.finding;
    return [
      {
        ...words,
        rule: rule.id,
        level: rule.must ? "high" : level,
        evidence: { kind: "quoted", quote },
      },
    ];
  });
  const answer = handedIn({ findings }, ruleIds(given)) as {
    rules: { verdict: string; words: string }[];
  };
  // It only looks for a few things, so it never says a rule is met.
  const checked = answer.rules.map((each) =>
    each.verdict === "met" ? { ...each, verdict: "not-said", words: "Nothing." } : each,
  );
  return { ...answer, rules: checked };
}

/** The demo's own threat model for the AML alert agents, and a short one for anything else. */
function threats(given: Given) {
  const text = PARTS.map(given.part).join("\n");
  const { threats: written } = AML_AGENTS;
  const quotes = [...JSON.stringify(written).matchAll(/"quote":"([^"]+)"/g)].map((each) => each[1]);
  const own = threatModelFor(given);
  if (!quotes.every((each) => text.includes(each ?? ""))) {
    return { ...own, summary: `${SAYS} ${own.summary}` };
  }
  // Each open finding has to sit under a threat.
  const covered = own.threats.flatMap((each) => each.findings);
  return {
    ...written,
    summary: `${SAYS} ${written.summary}`,
    threats: written.threats.map((each, i) => (i ? each : { ...each, findings: covered })),
  };
}

const chief = (given: Given) =>
  given.part("task").startsWith("Plan")
    ? {
        architects: ["enterprise", "domain", "solution", "security"].map((each) => ({
          agent: `${each}-architect`,
          rules: ruleIds(given),
          focus: "Look for the few problems the practice review knows.",
        })),
      }
    : (() => {
        const join = joinByRule(given);
        const n = join.groups.length;
        const found =
          n === 0
            ? "It found none of the few problems it looks for, which isn't the same as finding nothing wrong."
            : `It found ${n === 1 ? "one problem" : `${String(n)} problems`}: ${join.groups
                .map((each) => each.title.charAt(0).toLowerCase() + each.title.slice(1))
                .join("; ")}.`;
        return { ...join, summary: `${SAYS} ${found}` };
      })();

const json = (given: Given, part: string): unknown => JSON.parse(given.part(part));

/** Puts what the person said in the section they were asked about, then asks for the next one. */
function written(given: Given) {
  const wanted = json(given, "wanted") as { id: SectionId; heading: string; guide: string }[];
  const said = given.part("said");
  const now = said.startsWith("Nothing. Use the document") || said.length < 12 ? null : said;
  const [first, ...rest] = wanted;
  const next = now ? rest[0] : first;
  return {
    sections: now && first ? [{ id: first.id, text: now, from: now }] : [],
    ask: next ? `${next.heading}: ${next.guide}`.slice(0, 300) : null,
  };
}

/** Writes in what the person said: in place of words that are the problem, or after words that only
 * leave something out. Asks for it when they haven't said it yet. */
function fixed(given: Given) {
  const { evidence, suggested } = json(given, "finding") as {
    evidence: { kind: string; quote?: string };
    suggested: string;
  };
  const said = given.part("said");
  if (said === "Nothing yet.") {
    return { before: null, after: null, ask: `${suggested} What should it say?`.slice(0, 400) };
  }
  const quote = evidence.quote ?? "";
  const there = isThereOnce(given.part("document"), quote);
  const wrong = SIGNS.some((each) => !each.answered && each.bad.test(quote));
  return {
    before: there ? quote : null,
    after: there && !wrong ? `${quote} ${said}` : said,
    ask: null,
  };
}

/** Which section a heading of someone's own most likely means. The first that fits wins. */
const MEANS: readonly (readonly [SectionId, RegExp])[] = [
  ["diagram", /diagram|architecture|components?|how it works/i],
  ["data", /\bdata|information|records?|retention/i],
  ["systems", /systems?|integrations?|interfaces?|\bapis?\b|depend/i],
  ["hosting", /host|platform|infrastructure|deploy|environment|region/i],
  ["security", /secur|access|identity|sign.?in|privacy|threat|risk/i],
  ["availability", /availab|resilien|recover|backup|support|monitor|performance/i],
  ["cost", /cost|budget|price|licen/i],
  ["exceptions", /exception|waiver|dispensation/i],
  ["decisions", /decision|option|alternative|trade/i],
  ["summary", /summary|overview|background|introduction|purpose|scope|context|problem|solution/i],
];

/** Puts each piece where its heading says. With no heading it knows, it goes with the summary. */
function sorted(given: Given) {
  const all = json(given, "pieces") as { piece: number; under: string | null }[];
  return {
    places: all.map(({ piece, under }) => {
      const admin = /contents|version history|change history|sign.?off|distribution/i.test(
        under ?? "",
      );
      const to = MEANS.find(([, words]) => words.test(under ?? ""))?.[0] ?? "summary";
      return {
        ...{ first: piece, last: piece },
        ...(admin ? { to: [], why: "front-matter" } : { to: [to], why: null }),
      };
    }),
    details: { businessOwner: null, technicalOwner: null, goLive: null },
  };
}

/** The person's own words under the template's heading. With no model, nothing is reworded. */
function rewritten(given: Given) {
  const all = json(given, "pieces") as { text: string }[];
  const before = given.part("sofar");
  return {
    text: [before === "Nothing yet." ? "" : before, ...all.map((each) => each.text)]
      .filter(Boolean)
      .join("\n\n"),
    left: [],
  };
}

/** The same few signs the practice review looks for, before the design is sent. */
function checked(given: Given) {
  const text = given.part("document");
  const rules = json(given, "standards") as { id: string; name: string }[];
  return {
    points: SIGNS.flatMap((sign) => {
      const rule = rules.find((each) => sign.rule.test(each.name));
      const quote = sentences(text).find((each) => sign.bad.test(each));
      if (!rule || !quote || sign.answered?.test(text)) return [];
      const { title, why, fix } = sign.finding;
      return [
        { rule: rule.id, title, quote, why: `Practice check, with no AI model. ${why}`, fix },
      ];
    }),
  };
}

/** Which look-up answers a question to Desk. */
function lookUp(question: string): ToolCall {
  const design = /\bD-\d+\b/i.exec(question)?.[0].toUpperCase();
  if (design) return { tool: "open_design", input: { design } };
  if (/\b(standard|rule|principle|pattern)s?\b/i.test(question))
    return { tool: "list_rules", input: {} };
  if (/\bexceptions?\b/i.test(question)) return { tool: "list_exceptions", input: {} };
  if (/\b(decisions?|signed)\b/i.test(question))
    return { tool: "find_decisions", input: { words: "" } };
  if (/\bdesigns?\b/i.test(question)) return { tool: "list_designs", input: {} };
  return { tool: "whats_waiting", input: {} };
}

type Row = Record<string, unknown>;
/** A line for one thing a look-up handed back. */
const lineOf = (row: Row) =>
  [row.name ?? row.title ?? row.design, row.now ?? row.status ?? row.result ?? row.says]
    .filter((each): each is string => typeof each === "string")
    .join(": ");

function deskSays(result: ToolResult): unknown {
  const output = result.output as Row & { source?: string; rows?: Row[]; rules?: Row[] };
  const none = { found: false, headline: "Nothing found", points: [], next: "", action: null };
  const { source } = output;
  if (!source) return none;
  const review = output.review as { findings?: { rows: Row[] } } | null | undefined;
  const waiting = Object.values(output).flatMap((each) =>
    each && typeof each === "object"
      ? Object.values(each as Row).flatMap((list) => (Array.isArray(list) ? (list as Row[]) : []))
      : [],
  );
  const rows = output.rows ?? output.rules ?? review?.findings?.rows ?? waiting;
  const lines = [...(typeof output.now === "string" ? [output] : []), ...rows]
    .map((row) => ({
      text: lineOf(row).slice(0, 500),
      source: typeof row.source === "string" ? row.source : source,
    }))
    .filter((each) => each.text);
  if (!lines.length) return none;
  return {
    ...{ found: true, next: "", action: null },
    headline: "Practice answer, with no AI model. Here's what I found.",
    points: lines.slice(0, 6),
  };
}

const submit = (answer: unknown): ToolCall[] => [{ tool: "submit", input: { answer } }];

const desk: Play = (given, results) => {
  const last = results.at(-1);
  if (!last) return [lookUp(given.part("question"))];
  return submit(deskSays(last));
};

const FREE = { input: 0, output: 0 };

export const practicePlanners = () => standInPlanners({}, { model: PRACTICE, tokens: FREE });

/** The stand-in for one agent's model. It uses no tokens, so it adds nothing to the cost. */
export function practiceModel(agent: Agent): LanguageModel {
  const answer = (from: (given: Given) => unknown) =>
    playing((given) => submit(from(given)), PRACTICE, FREE);
  switch (agent.name) {
    case "desk-assistant":
      return playing(desk, PRACTICE, FREE);
    case DESIGN_WRITER:
      return answer(written);
    case FINDING_FIXER:
      return answer(fixed);
    case DESIGN_SORTER:
      return answer(sorted);
    case DESIGN_REWRITER:
      return answer(rewritten);
    case DESIGN_CHECKER:
      return answer(checked);
    // It can't look at a picture, so it says so, and shows how a drawing is checked.
    case DIAGRAM_READER:
      return answer(() => ({
        is: "diagram",
        code: 'flowchart LR\n  a["Practice drawing"] -->|no AI model is on| b["Change this to match your picture"]',
        unsure: ["All of it. No AI model is switched on, so nothing has read your picture."],
      }));
    case "chief-architect":
      return answer(chief);
    default:
      return answer((given) => {
        if (modelsThreats(given)) return threats(given);
        if (given.part("ask")) {
          const { why, fix } = json(given, "finding") as { why: string; fix: string };
          return { answer: `Practice answer, with no AI model. ${why} ${fix}` };
        }
        return reviewed(agent.name, given);
      });
  }
}
