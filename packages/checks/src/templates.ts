import { asComment, FILL_IN } from "./guide.ts";

// The documents people start from, as Markdown. Under each heading is a guide for whoever fills it in,
// a person or their AI tool, a short example and often a table to fill. The example is always the same
// made-up project: agents that gather evidence for a bank's anti-money laundering alerts.
//
// None of a template's own words count as an answer: reading a file back takes them out (unfilled.ts).
//
// To change a template once people have it, copy it as it is into EARLIER, then change it here and
// raise its version. Designs written in the old one are still checked against the old one.
//
// The solution design's first four headings are the four parts intake looks for. A smaller heading
// can't have a name intake or the outline looks for, or it could stand in for an empty section.

interface TemplateSection {
  heading: string;
  /** What to write there, in a line or two. */
  guide: string;
  example?: string;
  /**
   * The rest of the section, as Markdown: tables to fill, smaller headings and their guides. A
   * section without one is answered in sentences.
   */
  body?: string;
}

export interface Template {
  id: string;
  name: string;
  /** One line, for the list. */
  about: string;
  /** What a file made from it is called, before the name of the work. */
  file: string;
  /** Goes up when the words or headings change. It's in the file, so a design says which it's in. */
  version: string;
  /** What the table under the title asks for, after the document's own version. */
  details: readonly string[];
  sections: readonly TemplateSection[];
}

const guide = (words: string) => asComment({ kind: "Guide", words });
const example = (words: string) => asComment({ kind: "Example", words });
/** A space for a picture. Word shows it as a box. */
const place = (words: string) => asComment({ kind: "Place", words });
const row = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

/** Which template a document follows. It stays in the document, and Word shows it in the footer. */
export const templateMark = ({ name, version }: Template) =>
  asComment({ kind: "Template", words: `${name} template v${version}` });

/** Where an answer in sentences goes. In Word, typing takes its place. */
const WRITE = asComment({ kind: "Write", words: "Write it here." });

/** Questions down the side, with room for an answer beside each. */
const facts = (...questions: string[]) => factsWith(questions.map((each) => [each, ""]));
const factsWith = (rows: readonly (readonly string[])[]) =>
  ["|  |  |", "| --- | --- |", ...rows.map(row)].join("\n");
/** A table to add rows to. `rows` names the first cell of each, when they're known. */
const grid = (columns: readonly string[], rows: readonly string[] = ["", "", ""]) =>
  [
    row(columns),
    row(columns.map(() => "---")),
    ...rows.map((first) => row([first, ...columns.slice(1).map(() => "")])),
  ].join("\n");
const parts = (...each: string[]) => each.join("\n\n");

const HOW_TO_USE =
  'Fill this in yourself, or give it to your approved AI tool with your notes and have it ask you for the rest. Keep the headings. If you don\'t know something yet, write "Not known yet". You can leave these notes in, because arch-desk skips them.';

export const TEMPLATES = [
  {
    id: "solution-design",
    name: "Solution design",
    about: "Prepare a design for architecture review",
    file: "SD",
    version: "1.0",
    details: [
      "Date",
      "Author",
      "Business owner",
      "Technical owner",
      "Planned go-live",
      "Related documents",
    ],
    sections: [
      {
        heading: "Summary",
        guide:
          "The problem, what you're building, who uses it and what changes for them. Half a page, in words someone outside the project can follow.",
        example:
          "Monitoring raises thousands of money laundering alerts a day, and most are false. Agents will gather the evidence for each alert and draft a report. An analyst still makes every decision and lodges every report by hand.",
        body: parts(
          WRITE,
          facts(
            "Who uses it, and how many",
            "What's included",
            "What's not included",
            "How you'll know it worked",
          ),
          "### What it has to do",
          guide(
            "The needs that shaped the design, with a number wherever there is one. The review checks the design against these.",
          ),
          example(
            "Evidence is ready for the analyst within 15 minutes of an alert. The three evidence steps run side by side to meet it.",
          ),
          grid(["Need", "Target", "How the design meets it"]),
        ),
      },
      {
        heading: "Diagram",
        guide:
          "The main parts and how they connect. Show where people come in, and mark what's inside your organisation and what's outside.",
        body: parts(
          place("Put the diagram here, as a picture or as Mermaid."),
          "### What moves where",
          guide(
            "One row for each arrow in the diagram. Fill this in even when the picture is clear, because a picture in a Word file can't be read by the check.",
          ),
          example(
            "From the case system to the triage agent. The alert and its customer number. Encrypted, with a token that lasts 15 minutes.",
          ),
          grid(["From", "To", "What moves", "How it's protected"], ["", "", "", ""]),
        ),
      },
      {
        heading: "Data",
        guide:
          "Every kind of data it reads, makes or keeps, with logs, backups and anything sent to an AI model. Use your organisation's own levels for how sensitive it is.",
        example:
          "Draft reports. Restricted. The head of financial crime. The case system, in Sydney. Seven years after the case closes.",
        body: parts(
          grid([
            "What it is",
            "How sensitive",
            "Who owns it",
            "Where it's kept",
            "When it's deleted",
          ]),
          facts(
            "Personal, health or financial details in it",
            "Anything stored or read overseas",
            "Which system holds the main copy",
            "What dev and test use instead of real data",
          ),
        ),
      },
      {
        heading: "Systems",
        guide:
          "Every system it touches, inside and outside your organisation, with suppliers and AI models. Say which ones are new.",
        example:
          "Case system. Sends the alert and stores the draft. Financial crime technology. Existing. An event starts the work, and an API saves the draft.",
        body: parts(
          grid(["Name", "What it does here", "Who owns it", "New or existing", "How it connects"]),
          facts(
            "What you looked at reusing before building",
            "What you'd do if a supplier stopped or failed",
          ),
        ),
      },
      {
        heading: "Hosting",
        guide:
          "Where it runs, how it's kept apart from everything else, and how changes get there.",
        example:
          "Runs in the bank's own cloud account in Sydney, on a private network with no way in from the internet. Every release goes through the pipeline and can be rolled back in 10 minutes.",
        body: facts(
          "Where it runs, and in which region",
          "How dev, test and production are kept apart",
          "What can be reached from the internet",
          "How a change is checked and released",
          "How a bad release is undone",
          "Who looks after it once it's live",
        ),
      },
      {
        heading: "Security",
        guide:
          "Who and what can get in, what each can do, and how you'd notice something wrong. Name the control, not just the aim.",
        example:
          "Analysts use the bank's single sign-on with a passkey. Each agent has its own identity, and can only read records for the alert it's working on.",
        body: parts(
          facts(
            "How people sign in",
            "How systems sign in to each other",
            "Who can do what, and who approves it",
            "How data is encrypted, and who holds the keys",
            "Where passwords and keys are kept",
            "What's logged, and for how long",
            "Who gets the alert when something looks wrong",
          ),
          "### What could go wrong",
          guide(
            "The three to five things that worry you most, such as a stolen login, a leak or a dishonest insider. Be honest about what's left.",
          ),
          example(
            "A payment reference holds hidden instructions for the agent. It's handled as data, and no agent has a tool to close an alert. A misleading draft could still reach an analyst.",
          ),
          grid(["What could happen", "What stops it", "What risk is left"]),
          "### Use of AI",
          guide(
            'Only if it uses AI. If it doesn\'t, write "No AI" in the first row and skip the rest.',
          ),
          facts(
            "What the AI does, and what it never does",
            "Where a person decides",
            "Which model, and where it runs",
            "What the AI can read and which tools it can use",
            "How it's tested before release and watched after",
            "Who owns it, and how it's switched off",
          ),
        ),
      },
      {
        heading: "Availability",
        guide:
          "How much it matters when it's down, and how it comes back. Give numbers, agreed with the business owner.",
        example:
          "It can be down for four hours, because analysts can gather evidence by hand. No finished draft can be lost. Recovery was last tested in October 2026 and took 50 minutes.",
        body: facts(
          "Who's affected when it's down",
          "Hours it has to be up",
          "Longest it can be down",
          "Most data it can lose, in minutes or hours",
          "Busiest load it has to handle",
          "How it's backed up",
          "What people do while it's down",
          "How and when recovery is tested",
        ),
      },
      {
        heading: "Cost",
        guide: "What it costs to build, and to run each year. A range is fine. Say what's a guess.",
        example:
          "AI models: $20,000 to build, $90,000 to $120,000 a year to run, based on 3,000 alerts a day.",
        body: parts(
          grid(
            ["Item", "To build", "To run, each year", "What it's based on"],
            ["People", "Cloud hosting", "Licences and suppliers", "AI models", "Total"],
          ),
          facts("Who's paying", "What would push it up"),
        ),
      },
      {
        heading: "Decisions",
        guide:
          "The choices that would be hard to undo. Name what else you looked at, and why this one won. Use a decision record for any that need more room.",
        example:
          "Run the steps in a fixed order. We also looked at letting one agent plan its own steps. A fixed order can be explained to an auditor and tested the same way every time.",
        body: parts(
          grid(["What you chose", "What else you looked at", "Why this one"]),
          "### What you're assuming",
          guide("Anything the design depends on that isn't certain yet."),
          grid([
            "What you're assuming",
            "What happens if it's wrong",
            "Who's checking, and by when",
          ]),
        ),
      },
      {
        heading: "Exceptions",
        guide:
          'Any standard the design can\'t meet yet. Each one needs an exception request. If it meets them all, write "None" in the first row.',
        example:
          "Logs kept for a year. The design keeps them for 90 days, because the log store isn't ready. Until 30 June 2027, when they move.",
        body: grid(
          ["Which standard", "What the design does instead", "Why", "Until when"],
          ["", ""],
        ),
      },
    ],
  },
  {
    id: "decision-record",
    name: "Architecture decision record",
    about: "One choice, and why it was made",
    file: "Decision",
    version: "1.1",
    details: ["Status", "Date", "Who decided", "Who was asked", "Solution design it belongs to"],
    sections: [
      {
        heading: "Decision",
        guide:
          "What was decided, in a sentence or two. Someone should be able to stop reading here.",
        example:
          "Agents run in a fixed order set by a workflow. No agent plans its own steps or calls another agent.",
      },
      {
        heading: "Why now",
        guide: "The problem, what limits the choice, and what happens if nobody decides.",
        example:
          "The build starts in February and every later part depends on this. The audit team has to be able to explain any report we lodge.",
        body: parts(
          WRITE,
          facts("What it has to achieve", "What can't change", "What happens if nobody decides"),
        ),
      },
      {
        heading: "Options",
        guide:
          "Two to four real options, with the good and the bad of each. Be fair to the ones that lost. The last row is there so doing nothing gets looked at too.",
        example:
          "One agent plans its own steps. Handles unusual cases better. Takes a different path each time, so it's hard to test. About $150,000 a year.",
        body: grid(
          ["Option", "What's good", "What's bad", "Cost and effort"],
          ["", "", "", "Do nothing"],
        ),
      },
      {
        heading: "Reasons",
        guide:
          "Why this option won, tied to what it has to achieve. Say what you gave up by choosing it.",
        example:
          "A fixed order gives the same path every time, so it can be tested and explained. We gave up some flexibility on unusual alerts, which go to an analyst anyway.",
      },
      {
        heading: "What follows",
        guide: "What gets easier, what gets harder and what has to happen next.",
        body: parts(
          facts("What gets easier", "What gets harder", "What would make us look at this again"),
          grid(["What has to happen", "Who", "By when"]),
        ),
      },
    ],
  },
  {
    id: "privacy-assessment",
    name: "Privacy assessment",
    about: "For designs that use personal data",
    file: "Privacy",
    version: "1.0",
    details: [
      "Date",
      "Author",
      "Business owner",
      "Privacy contact",
      "Solution design it belongs to",
    ],
    sections: [
      {
        heading: "Purpose",
        guide:
          "What the personal data is used for, and why the work can't be done with less of it, or none.",
        example:
          "To check whether a customer's payments look like money laundering, which the law requires. It uses only the accounts named in the alert.",
        body: facts(
          "What it's used for",
          "What changes for the people it's about",
          "Law or agreement that allows it",
          "Anything it will be used for later",
        ),
      },
      {
        heading: "Personal data",
        guide:
          "One row for each kind. Call out anything sensitive, such as health, biometrics, ethnic background or criminal history, and anything about children.",
        example:
          "Name and date of birth. Customers named in an alert. Not sensitive. Needed to match them against sanctions lists.",
        body: parts(
          grid(["What it is", "Who it's about", "Is it sensitive", "Why it's needed"]),
          facts("How many people it covers", "What was left out because it isn't needed"),
        ),
      },
      {
        heading: "How it moves",
        guide:
          "Follow the data from where it's collected to where it ends up. Include suppliers, AI models and anyone overseas.",
        example:
          "Collection: from the customer, when they open an account. Use: an agent reads it for one alert. Sharing: the regulator, when a report is lodged.",
        body: parts(
          grid(
            ["Step", "Where it comes from or goes", "Who can see it", "Which country"],
            ["Collected", "Stored", "Used", "Shared"],
          ),
          facts(
            "How it's protected on the way and at rest",
            "What suppliers are allowed to do with it",
          ),
        ),
      },
      {
        heading: "Telling people",
        guide:
          "What people are told and when, and what they can do about it. If you can't tell them, say why.",
        example:
          "The privacy policy says payments are checked for money laundering. A customer is never told about an alert, because that could harm an investigation.",
        body: facts(
          "What they're told, and when",
          "What they agree to, and how they change their mind",
          "How they see or correct their data",
          "How they complain",
        ),
      },
      {
        heading: "Decisions made by computer",
        guide:
          "Whether a computer makes a decision about a person, or does most of the work behind one. This counts even without AI.",
        example:
          "Agents draft a report and suggest an outcome. An analyst reads the evidence and makes every decision.",
        body: facts(
          "What the computer decides or suggests",
          "How it could affect someone",
          "Who checks it, and can they overrule it",
          "How someone asks for a person to look again",
          "How it's checked for unfair results",
        ),
      },
      {
        heading: "Keeping and deleting",
        guide:
          "How long each kind is kept, why that long, and how it's deleted. Cover backups, logs and copies held by suppliers.",
        example:
          "Draft reports. Seven years after the case closes, as the law asks. Deleted by the case system each month, and gone from backups 35 days later.",
        body: grid(["What it is", "How long", "Why that long", "How it's deleted"]),
      },
      {
        heading: "Risks",
        guide:
          "What could go wrong for the people it's about, not for the organisation. Say how likely it is, and what's left after you've dealt with it.",
        example:
          "An innocent customer is reported because the draft was wrong. Unlikely, but serious. Every sentence links to its source, and an analyst checks each one. A small risk is left.",
        body: parts(
          grid([
            "What could happen to someone",
            "How likely, and how bad",
            "What's done about it",
            "What's left",
          ]),
          facts("What happens if the data gets out, and who's told"),
        ),
      },
      {
        heading: "Who agreed",
        guide: "Who read this and agreed the risk that's left is acceptable. Names, not teams.",
        body: grid(
          ["Role", "Name", "Date", "Conditions"],
          ["Business owner", "Privacy contact", "Security"],
        ),
      },
    ],
  },
  {
    id: "exception-request",
    name: "Architecture exception request",
    about: "When a design can't meet a standard yet",
    file: "Exception",
    version: "1.1",
    details: ["Date", "Who's asking", "Business owner", "Solution design it belongs to"],
    sections: [
      {
        heading: "Standard",
        guide:
          "Which standard can't be met. Use its number and name, and copy the words that matter.",
        example:
          "Logs are kept for a year. Security logs can't be changed or deleted for 12 months.",
        body: facts(
          "Number and name",
          "What it asks for",
          "What the design does instead",
          "Which systems and data it covers",
        ),
      },
      {
        heading: "Why",
        guide:
          "Why it can't be met now, and what you tried first. Cost or time is a fine reason if you show it.",
        example:
          "The shared log store takes new systems from April. A store of our own would cost $60,000 and be thrown away three months later.",
        body: facts(
          "What's in the way",
          "What you tried or looked at",
          "What happens if this isn't agreed",
        ),
      },
      {
        heading: "Risk",
        guide:
          "What could go wrong while the standard isn't met, how likely it is and who'd be hurt.",
        example:
          "Someone looks into an old case and the logs are gone. Unlikely, because most cases are looked at within 60 days. It would slow down an investigation.",
        body: grid(
          ["What could happen", "How likely", "How bad", "Who or what is affected"],
          ["", ""],
        ),
      },
      {
        heading: "In the meantime",
        guide:
          "What lowers the risk until it's fixed. It has to be something that's really in place.",
        example:
          "Logs are copied to locked storage every night. The platform team checks the copy each Monday.",
        body: grid(["What's in place", "Who looks after it", "How you know it works"], ["", ""]),
      },
      {
        heading: "End date",
        guide:
          "When it will be fixed, how, and who will do it. An exception always ends. If it needs longer, ask again.",
        example: "30 June 2027. The platform lead moves the logs to the shared store in May.",
        body: facts(
          "Date it ends",
          "How it will be fixed",
          "Who will fix it",
          "Is the money and time agreed",
        ),
      },
      {
        heading: "Who agreed",
        guide: "Who accepts the risk until the end date. This has to be a person, not a team.",
        body: grid(
          ["Role", "Name", "Date", "Conditions"],
          ["Business owner", "Owner of the standard"],
        ),
      },
    ],
  },
] as const satisfies readonly Template[];

export type TemplateId = (typeof TEMPLATES)[number]["id"];

/** Versions that newer ones have replaced, kept as they were for the designs written in them. */
const before = (id: TemplateId, was: Partial<Template>): Template[] =>
  TEMPLATES.filter((each) => each.id === id).map((each) => ({ ...each, ...was }));
const EARLIER: readonly Template[] = [
  // Only the name changed.
  ...before("decision-record", { name: "Decision record", version: "1.0" }),
  ...before("exception-request", { name: "Exception request", version: "1.0" }),
];
export const EVERY_VERSION: readonly Template[] = [...TEMPLATES, ...EARLIER];

/** The newest version of a template, or the one asked for. */
export const templateById = (id: string, version?: string): Template | undefined =>
  EVERY_VERSION.find((each) => each.id === id && (!version || each.version === version));

const MARK = /^<!--\s*Template:\s*(.+?) template v(\S+)\s*-->\s*$/m;
/** The version a document says it was written in, or null when it doesn't say or there's no such one. */
export function templateOf(text: string): Template | null {
  const [, name, version] = MARK.exec(text) ?? [];
  return EVERY_VERSION.find((each) => each.name === name && each.version === version) ?? null;
}

/** A template to fill in. */
export const templateText = (template: Template): string =>
  [
    `# ${template.name}: ${FILL_IN}`,
    templateMark(template),
    guide(HOW_TO_USE),
    // Word's header shows the version, so it always has one.
    factsWith([["Version", "0.1"], ...template.details.map((each) => [each, ""])]),
    ...template.sections.map((section) =>
      parts(
        `## ${section.heading}`,
        guide(section.guide),
        ...(section.example ? [example(section.example)] : []),
        section.body ?? WRITE,
      ),
    ),
  ].join("\n\n") + "\n";

/** The table under a title, with each value on one line. */
export const designFacts = (details: readonly (readonly [string, string])[]): string =>
  factsWith(details.map(([label, value]) => [label, value.replace(/\s*\|\s*|\s*\n\s*/g, " ")]));

/**
 * A finished document in this template: its title, which template it follows, the table under the
 * title and its sections. Word shows the first three at the top and foot of every page.
 */
export const documentIn = (
  template: Template,
  name: string,
  details: readonly (readonly [string, string])[],
  body: string,
): string =>
  [`# ${template.name}: ${name}`, templateMark(template), designFacts(details), body.trim()].join(
    "\n\n",
  ) + "\n";

/** The same template with instructions in front, to paste into any AI tool. */
export const templatePrompt = (template: Template): string =>
  `Help me write ${/^[aeiou]/i.test(template.name) ? "an" : "a"} ${template.name.toLowerCase()}. The template is below.

- Ask me about anything you need, a few questions at a time.
- Use only what I tell you or give you. Don't guess. Where I don't know yet, write "Not known yet".
- Keep every heading and table as it is, in the same order. Add rows where you need them.
- The notes in <!-- --> say what each part needs. Take them out when you've answered it.
- Use plain, short sentences.
- When it's done, give me the whole document as Markdown, to save as "${template.file} <name>.md".

${templateText(template)}`;
