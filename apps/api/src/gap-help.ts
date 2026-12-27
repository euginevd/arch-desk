import { designSections, type SectionId } from "@arch-desk/checks";

// Help with a section that's still empty, with no model: a question, what the design already says
// about it, word for word, and choices to tap. A suggestion only ever quotes the person's own
// documents. They still have to say it's right.

/** What to ask about each section when nothing else is more useful. */
export const QUESTIONS: Record<SectionId, string> = {
  summary: "What are you building, who is it for, and what does it do?",
  diagram: "What are the main parts, and what talks to what?",
  data: "What data does it handle? Say if any of it is about customers or staff.",
  systems: "Which other systems does it read from or write to?",
  hosting: "Where will it run, and who looks after it?",
  security: "How do people sign in, and how is the data protected?",
  availability: "What happens if it goes down, and how fast does it need to be back?",
  cost: "What do you expect it to cost to build and run?",
  decisions: "Why did you design it this way?",
  exceptions: "Is there a standard it can't meet yet?",
};

/** A line under the question, where people may not have the answer themselves. */
export const HINTS: Partial<Record<SectionId, string>> = {
  cost: "A rough guess is fine. Your project manager may know.",
  decisions: "Think of the choice that would be hardest to undo. One line is enough.",
  exceptions: "Only the ones you know about. The review checks it against every standard.",
};

/** What the box says while it's empty, where the choices can't give the whole answer. */
export const EXAMPLES: Partial<Record<SectionId, string>> = {
  decisions: "Such as: the steps run in a fixed order, so an auditor can follow them.",
  exceptions: "If there is one: which standard, and why it can't be met yet.",
};

export interface Choice {
  ask: string;
  /** How it starts in the design. */
  label: string;
  /** More than one can be picked. */
  many: boolean;
  options: string[];
}
export interface Suggestion {
  text: string;
  /** The words it's made of, and the heading or the file they're in. */
  from: { quote: string; where: string }[];
}

const one = (ask: string, label: string, ...options: string[]): Choice => ({
  ...{ ask, label, many: false, options },
});
const many = (ask: string, label: string, ...options: string[]): Choice => ({
  ...{ ask, label, many: true, options },
});
/** The labels are the template's own rows, so an answer reads the same as a filled-in template. */
export const CHOICES: Partial<Record<SectionId, readonly Choice[]>> = {
  data: [
    many(
      "Does it hold any of these?",
      "Personal, health or financial details in it",
      ...["Customer details", "Staff details", "Health details", "Payment or account details"],
      "None of these",
    ),
    one(
      "Where is it kept?",
      "Anything stored or read overseas",
      "All in Australia",
      "Some overseas",
    ),
  ],
  hosting: [
    many(
      "Where will it run?",
      "Where it runs",
      ...["Our own cloud account", "Hosted by a supplier", "Our own data centre"],
    ),
    one(
      "Who looks after it?",
      "Who looks after it once it's live",
      ...["The project team", "A platform or operations team", "The supplier"],
    ),
  ],
  security: [
    many(
      "How do people sign in?",
      "How people sign in",
      ...["Company single sign-on", "A passkey or a second factor", "A username and password"],
      "Nobody signs in",
    ),
    many(
      "How is the data protected?",
      "How data is protected",
      ...["Encrypted where it's stored", "Encrypted when it's sent", "Access by role"],
      "Every use is logged",
    ),
  ],
  availability: [
    one(
      "How long can it be down?",
      "Longest it can be down",
      ...["Up to 1 hour", "Up to 4 hours", "Up to a day", "More than a day"],
    ),
    one(
      "What do people do while it's down?",
      "What people do while it's down",
      ...["Do the work by hand", "Wait until it's back", "Use another system"],
    ),
  ],
  cost: [
    one(
      "What will it cost to build?",
      "To build",
      ...["Under $50,000", "$50,000 to $250,000", "$250,000 to $1 million", "Over $1 million"],
    ),
    one(
      "And to run each year?",
      "To run, each year",
      ...["Under $20,000", "$20,000 to $100,000", "$100,000 to $500,000", "Over $500,000"],
    ),
    one(
      "Who's paying?",
      "Who's paying",
      ...["The project budget", "The team that will use it", "A shared technology budget"],
    ),
  ],
  decisions: [
    many(
      "What mattered most?",
      "Why this one",
      ...["Lower cost", "Faster to deliver", "Less risk", "Easier to look after"],
      "Fits what we already have",
    ),
    many(
      "What else did you look at?",
      "What else you looked at",
      ...["Buying a product", "Extending a system we have", "Building it ourselves"],
      "Doing nothing",
    ),
  ],
  exceptions: [
    one(
      QUESTIONS.exceptions,
      "Standards it can't meet",
      ...["None that we know of", "At least one, and we'll ask for an exception"],
    ),
  ],
};

/** Words that say a sentence is about a section. */
const ABOUT: Partial<Record<SectionId, RegExp>> = {
  data: /\b(personal|customer (?:details|data|names?)|account numbers?|date of birth|retention|kept for|deleted after|sensitive|confidential|restricted)\b/gi,
  systems:
    /\b((?:from|to|into|in|with|by|through) (?:the |our |a )?[\w-]+(?: [\w-]+)? systems?|apis?|integrat\w+|interfaces?|connects? to|sends? \w+ to|reads? from|writes? to)\b/gi,
  hosting:
    /\b(hosted|hosting|cloud accounts?|landing zone|data cent(?:re|er)s?|regions?|private network|availability zones?|on[- ]premises|sydney|rolled back)\b/gi,
  security:
    /\b(signs? in|sign[- ]?(?:in|on)|passkeys?|encrypt\w*|permissions?|least privilege|audit log|own identity|access to)\b/gi,
  availability:
    /\b(availab\w+|outages?|downtime|is down|goes down|recover\w*|back ?ups?|restored?|fail ?over|resilien\w+)\b/gi,
  // An amount by itself can be anything, such as an approval limit.
  cost: /\b(costs?|budgeted|pricing|licen[cs]e fees?)\b|\$\s?[\d,.]+\s?(?:k|m|thousand|million)?\s(?:(?:a|per|each)\s(?:year|month)|to (?:build|run))\b/gi,
  decisions:
    /\b(we chose|was chosen|decided|instead of|rather than|alternatives?|also looked at|considered|trade-?offs?)\b/gi,
  exceptions:
    /\b(exceptions?|waivers?|dispensations?|(?:can't|cannot|doesn't|does not) meet|not compliant)\b/gi,
};
/** The most sentences one suggestion quotes. */
const MOST = 3;

/** The sentences a person would read, with no code, tables or headings. */
function sentences(text: string): string[] {
  return (
    text
      .replace(/```[\s\S]*?(```|$)/g, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\||#|>|!\[)/.test(line))
      .flatMap((line) =>
        line
          .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
          .trim()
          .split(/(?<=[.!?])\s+(?=[A-Z])/),
      )
      // A line that ends in a colon is a label whose answer is somewhere else.
      .filter((each) => each.length <= 400 && each.split(/\s+/).length >= 5 && !each.endsWith(":"))
  );
}

/** What the documents already say about a section, or null when that's nothing. */
export function suggested(
  section: SectionId,
  design: string,
  supporting: readonly { name: string; text: string }[],
): Suggestion | null {
  const about = ABOUT[section];
  if (!about) return null;
  const places = [
    ...designSections(design, {}).map(({ heading, text }) => ({
      ...{ text, where: heading || "Your design" },
    })),
    ...supporting.map(({ name, text }) => ({ text, where: name })),
  ];
  const all = places.flatMap(({ text, where }) =>
    sentences(text).map((quote) => ({
      ...{ quote, where },
      score: new Set(quote.toLowerCase().match(about)).size,
    })),
  );
  const seen = new Set<string>();
  const best = all
    .map((each, at) => ({ ...each, at }))
    // A rule's own name says nothing about this design, except in the part that's about the rules.
    .filter(({ quote }) => section === "security" || !/\([A-Z]{2,}-\d+\)\W*$/.test(quote))
    .filter(({ quote, score }) => score > 0 && !seen.has(quote) && seen.add(quote))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, MOST)
    .sort((a, b) => a.at - b.at);
  if (!best.length) return null;
  return {
    text: best.map(({ quote }) => (best.length > 1 ? `- ${quote}` : quote)).join("\n"),
    from: best.map(({ quote, where }) => ({ quote, where })),
  };
}

/** The most systems a drawing has. Past this it can't be read. */
const DRAWN = 12;

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The systems a section names: a table's first column, a list, or names with commas between. */
function systemsIn(text: string): string[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const cells = lines
    .filter((line) => /^\s*\|/.test(line))
    .map((line) => line.split("|")[1]?.trim() ?? "");
  // The row of dashes ends each table's headings.
  const rows = cells.filter(
    (cell, i) => cell && !/^:?-+:?$/.test(cell) && !/^:?-+:?$/.test(cells[i + 1] ?? ""),
  );
  const listed = lines.flatMap((line) => /^\s*(?:[-*+]|\d+[.)])\s+(.+)/.exec(line)?.[1] ?? []);
  const plain = lines.filter((line) => !/^\s*(\||[-*+#]|\d+[.)])/.test(line));
  const names = rows.length
    ? rows
    : listed.length
      ? listed.map((each) => each.split(/[:,(]|\.\s|\s-\s/)[0] ?? "")
      : plain.length === 1 && plain[0]?.includes(",")
        ? plain[0].replace(/\.$/, "").split(/,\s*(?:and\s+)?|\s+and\s+/)
        : [];
  return [
    ...new Set(names.map((each) => sentence(each.replace(/[*_`"<>[\]{}]/g, "").trim()))),
  ].filter(
    (each) =>
      each &&
      each.length <= 60 &&
      each.split(/\s+/).length <= 7 &&
      // The start of a sentence about the solution, not the name of a system.
      !/^(this|these|it|they|we|there|the (system|solution|design|app))\b/i.test(each),
  );
}

/** A first drawing: the solution, and each system it names around it. Null when it names none. */
export function drawnFrom(name: string, systems: string): Suggestion | null {
  const all = systemsIn(systems).slice(0, DRAWN);
  if (!all.length) return null;
  const solution = name.replace(/["<>[\]{}]/g, "").trim() || "This solution";
  return {
    text: [
      "```mermaid",
      "flowchart LR",
      `  solution["${solution}"]`,
      ...all.flatMap((each, i) => [
        `  s${String(i + 1)}["${each}"]`,
        `  solution --- s${String(i + 1)}`,
      ]),
      "```",
    ].join("\n"),
    from: [{ quote: all.join(", "), where: "Systems" }],
  };
}
