import { href } from "../../route";

const RULE_ID = /^[A-Z]{2,5}-\d{3,4}$/;
/** A link, bold words or code, as a rule's file writes them. */
const MARKS = /\[([^\]\n]+)\]\([^)\n]*\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;

interface RuleWordsProps {
  children: string;
  /** Off for a version that isn't in use: the rule it names may not be here to open. */
  links?: boolean;
}

/**
 * A rule's own words, without the marks of its file. A link to another rule opens that rule here.
 * Any other link shows as its words alone: the text comes from a repo, so it never sets an address.
 */
export function RuleWords({ children: text, links = true }: RuleWordsProps) {
  const parts = [];
  let from = 0;
  for (const match of text.matchAll(MARKS)) {
    const [whole, link, bold, code] = match;
    parts.push(text.slice(from, match.index));
    from = match.index + whole.length;
    if (links && link && RULE_ID.test(link)) {
      parts.push(
        <a key={match.index} href={href("standards", link)}>
          {link}
        </a>,
      );
    } else if (code) parts.push(<code key={match.index}>{code}</code>);
    else parts.push(link ?? bold);
  }
  return [...parts, text.slice(from)];
}

/** The same, for words that follow a label in the file, such as "Why: the bank…". */
export const RuleLine = ({ children: text }: { children: string }) => (
  <RuleWords>{text.charAt(0).toUpperCase() + text.slice(1)}</RuleWords>
);
