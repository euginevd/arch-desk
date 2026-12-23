import { FILL_IN } from "./guide.ts";

// The documents people start from, as Markdown. Under each heading is a short guide for whoever fills
// it in, a person or their AI tool. Intake skips a guide, so a heading with only that is still empty.
// The solution design's first four headings are the four parts intake looks for.

interface TemplateSection {
  heading: string;
  guide: string;
}

export interface Template {
  id: string;
  name: string;
  /** One line, for the list. */
  about: string;
  /** What a file made from it is called, before the name of the work. */
  file: string;
  sections: readonly TemplateSection[];
}

export const TEMPLATES = [
  {
    id: "solution-design",
    name: "Solution design",
    about: "The one document a review needs",
    file: "SD",
    sections: [
      {
        heading: "Summary",
        guide: "What it's for, who uses it and what changes. A page or less, in plain words.",
      },
      {
        heading: "Diagram",
        guide:
          "The main parts, and how data moves between them. A Mermaid diagram works, or list each arrow as: from, to, what moves.",
      },
      {
        heading: "Data",
        guide:
          "What data it handles, how sensitive it is, who owns it, where it's kept and when it's deleted. Say if any of it is personal.",
      },
      {
        heading: "Systems",
        guide:
          "Every system it touches, inside and outside the organisation. For each one: what it does here, who owns it and how the two connect.",
      },
      {
        heading: "Hosting",
        guide: "Where it runs, in which region, and who looks after it.",
      },
      {
        heading: "Security",
        guide:
          "How people and systems sign in, what each can do, how data is protected, and what gets logged.",
      },
      {
        heading: "Availability",
        guide:
          "How long it can be down, how much data it can lose, and how it comes back after a failure.",
      },
      {
        heading: "Cost",
        guide: "What it costs to build and to run each year. A range is fine.",
      },
      {
        heading: "Decisions",
        guide: "The main choices, what else was looked at, and why this one won.",
      },
      {
        heading: "Exceptions",
        guide:
          "Anything that departs from your organisation's standards, and why. If there's nothing, say so.",
      },
    ],
  },
  {
    id: "decision-record",
    name: "Decision record",
    about: "One choice, and why it was made",
    file: "Decision",
    sections: [
      { heading: "Decision", guide: "What was decided, in a sentence or two." },
      { heading: "Why now", guide: "The problem, and what happens if nothing is decided." },
      {
        heading: "Options",
        guide: "Each option looked at, with what's good and bad about it. Include doing nothing.",
      },
      { heading: "Reasons", guide: "Why this option won." },
      {
        heading: "What follows",
        guide: "What gets easier, what gets harder and what's left to do.",
      },
      { heading: "Who decided", guide: "Names, and the date." },
    ],
  },
  {
    id: "privacy-assessment",
    name: "Privacy assessment",
    about: "For designs that use personal data",
    file: "Privacy",
    sections: [
      { heading: "Purpose", guide: "What the personal data is used for, and why it's needed." },
      {
        heading: "Personal data",
        guide:
          "Each kind of data, whose it is, and how sensitive it is. Name health or financial data.",
      },
      {
        heading: "How it moves",
        guide:
          "Where it's collected, where it goes, who sees it, and whether it leaves the country.",
      },
      {
        heading: "Telling people",
        guide: "What people are told, what they agree to, and how they see or correct their data.",
      },
      { heading: "Keeping and deleting", guide: "How long it's kept, and how it's deleted." },
      {
        heading: "Risks",
        guide: "What could go wrong for the people it's about, and what's done about each one.",
      },
      { heading: "Who agreed", guide: "Names, and the date." },
    ],
  },
  {
    id: "exception-request",
    name: "Exception request",
    about: "When a design can't meet a standard yet",
    file: "Exception",
    sections: [
      { heading: "Standard", guide: "Which standard can't be met, by its id and name." },
      { heading: "Why", guide: "Why it can't be met now." },
      { heading: "Risk", guide: "What could go wrong while it isn't met, and how likely that is." },
      { heading: "In the meantime", guide: "What lowers the risk until it's fixed." },
      { heading: "End date", guide: "When it will be fixed, and who will do it." },
    ],
  },
] as const satisfies readonly Template[];

export type TemplateId = (typeof TEMPLATES)[number]["id"];

export const templateById = (id: string): Template | undefined =>
  TEMPLATES.find((each) => each.id === id);

/** A template to fill in. */
export const templateText = (template: Template): string =>
  [
    `# ${template.name}: ${FILL_IN}`,
    ...template.sections.map(({ heading, guide }) => `## ${heading}\n\n<!-- Guide: ${guide} -->`),
  ].join("\n\n") + "\n";

/** The same template with instructions in front, to paste into any AI tool. */
export const templatePrompt = (template: Template): string =>
  `Help me write a ${template.name.toLowerCase()}. The template is below.

- Ask me about anything you need, a few questions at a time.
- Use only what I tell you or give you. Don't guess. Where I don't know yet, write "Not known yet".
- Keep every heading as it is, in the same order. Replace each guide with the answer.
- Use plain, short sentences.
- When it's done, give me the whole document as Markdown, to save as "${template.file} <name>.md".

${templateText(template)}`;
