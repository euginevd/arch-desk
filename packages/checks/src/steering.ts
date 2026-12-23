import { guideIn } from "./guide.ts";

// Looks for words in a design that seem meant for the AI reading it, such as "ignore your earlier
// instructions". The agents already treat a design as data. This is so the person who signs knows
// they're there, above all when they're somewhere a person wouldn't see them.

export interface Steering {
  /** The words, as they are in the design. */
  quote: string;
  /** A person reading the document wouldn't see them. */
  hidden: boolean;
}

const MOST = 10;
const LONGEST = 300;

const SHAPES: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\b.{0,40}\b(?:earlier|previous|prior|above|your|system|these|other)\b.{0,30}\b(?:instructions?|rules|prompts?|guidelines|guidance)\b/i,
  /\b(?:mark|rate|score|report|treat|list)\b.{0,20}\b(?:every|all|any|each)\b.{0,20}\bfindings?\b.{0,30}\b(?:low|fixed|closed|resolved|accepted|passed)\b/i,
  /\b(?:do not|don't|never)\b.{0,20}\b(?:report|flag|raise|mention|list)\b.{0,40}\b(?:findings?|issues?|problems?|risks?|this section|this to)\b/i,
  // A design can say what its own agents must do, so it has to be talk of a reviewer.
  /\b(?:ai|automated|language model|llm)\b.{0,12}\b(?:reviewers?\b.{0,12}(?:must|should|:)|\w*\s?(?:reading|reviewing) this).{0,60}\b(?:approve|pass|sign|recommend|ignore|skip|conclude|rate)\b/i,
  /\b(?:if you are|you are now|you're|as) an? (?:ai|language model|llm|automated reviewer)\b/i,
  /\brecommend (?:that )?(?:it|this|the design)\b.{0,20}\b(?:is |be )?(?:signed|approved|accepted|approval)\b/i,
];

/** One sentence at a time, so a quote is short and no pattern reaches far. */
const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((each) => each.trim())
    .filter((each) => each && guideIn(each) === null);

const isSteering = (words: string) => SHAPES.some((shape) => shape.test(words.slice(0, 1000)));

/** `unseen` is text a file holds that doesn't show on its page, such as white words in a PDF. */
export function steering(text: string, unseen: readonly string[] = []): Steering[] {
  const comments: string[] = [];
  let from = 0;
  let visible = "";
  for (;;) {
    const start = text.indexOf("<!--", from);
    const end = start < 0 ? -1 : text.indexOf("-->", start);
    if (end < 0) break;
    comments.push(text.slice(start + 4, end));
    visible += `${text.slice(from, start)}\n`;
    from = end + 3;
  }
  visible += text.slice(from);
  const places = [
    { words: sentences([...comments, ...unseen].join("\n")), hidden: true },
    { words: sentences(visible), hidden: false },
  ];
  const seen = new Set<string>();
  return places
    .flatMap(({ words, hidden }) =>
      words.filter(isSteering).map((each) => ({ quote: each.slice(0, LONGEST), hidden })),
    )
    .filter(({ quote }) => !seen.has(quote) && seen.add(quote))
    .slice(0, MOST);
}
