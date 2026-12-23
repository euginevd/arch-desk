import { ErrorNotice, Input, Loading, PageHeader } from "@arch-desk/ui";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { type RuleRow, templateUrl } from "../api";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { RuleDrawer } from "./rules/RuleDrawer";
import { count, TYPE } from "./rules/words";
import "./LibraryPage.css";

/** Each topic, and the words in a rule's name or text that put it there. The first that fits wins. */
const TOPICS: readonly [topic: string, words: RegExp][] = [
  ["AI", /\b(agents?|ai|models?)\b/i],
  ["Access", /sign.?in|login|identit|\baccess\b|long-lived/i],
  ["Data", /\b(data|encrypt\w*|keys?|label\w*|records?|class)\b/i],
  ["Network and hosting", /network|private|internet|cloud|region|production|\bprod\b/i],
  ["Building and change", /\b(change\w*|merge\w*|code|librar\w*|build)\b/i],
  [
    "Running and recovery",
    /\b(logs?|alerts?|incident|backups?|budget|speed|recover\w*|fail\w*)\b/i,
  ],
  ["Suppliers", /supplier|vendor|third.part/i],
];
export const topicOf = ({ name, text }: Pick<RuleRow, "name" | "text">): string =>
  TOPICS.find(([, words]) => words.test(name))?.[0] ??
  TOPICS.find(([, words]) => words.test(text))?.[0] ??
  "Everything else";

/** Everything a design is checked against, folded up by topic. To read, not to change. */
export function LibraryPage({ api, path }: PageProps) {
  const { data, error } = useLoaded(api.rules.standards);
  const { data: templates } = useLoaded(api.templates.list);
  const [typed, setTyped] = useState("");
  const words = typed.trim().toLowerCase();
  const has = (...parts: string[]) => parts.join("\n").toLowerCase().includes(words);

  const rules = (data?.rules ?? []).filter((each) =>
    has(each.id, each.name, each.owner, each.text),
  );
  const papers = (templates ?? []).filter((each) => has(each.name, each.about));
  const topics = [...TOPICS.map(([topic]) => topic), "Everything else"]
    .map((topic) => ({ topic, rules: rules.filter((each) => topicOf(each) === topic) }))
    .filter((each) => each.rules.length);
  const version = data?.inUse ? `Version ${String(data.inUse.number)}` : "";
  const rule = path[0];

  return (
    <>
      <PageHeader
        title="Architecture library"
        line="The standards, patterns and templates in use now. Open a topic, or search them all."
        actions={
          <Input
            type="search"
            aria-label="Search the library"
            placeholder="Search the library"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        }
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the library…</Loading>}
      <div className="library">
        {topics.map((each) => (
          // Searching opens what it finds.
          <details key={`${each.topic} ${String(Boolean(words))}`} open={Boolean(words)}>
            <summary>
              <ChevronRight size={17} strokeWidth={1.8} aria-hidden="true" />
              <b>{each.topic}</b>
              <span>{each.rules.length}</span>
            </summary>
            <ul>
              {each.rules.map(({ id, name, type, owner, strength }) => (
                <li key={id}>
                  <a href={href("library", id)}>{name}</a>
                  <small>
                    {TYPE[type].one}, {strength}. Owned by {owner}. {version}
                  </small>
                </li>
              ))}
            </ul>
          </details>
        ))}
        {papers.length > 0 && (
          <details key={`templates ${String(Boolean(words))}`} open={Boolean(words)}>
            <summary>
              <ChevronRight size={17} strokeWidth={1.8} aria-hidden="true" />
              <b>Templates</b>
              <span>{papers.length}</span>
            </summary>
            <ul>
              {papers.map(({ id, name, about, version: at }) => (
                <li key={id}>
                  <a href={templateUrl(id, "word")} download>
                    {name}
                  </a>
                  <small>
                    {about}. Version {at}, as Word
                  </small>
                </li>
              ))}
            </ul>
          </details>
        )}
        {data && !topics.length && !papers.length && <p>Nothing matches that.</p>}
      </div>
      <p className="visually-hidden" role="status">
        {data && words ? count(rules.length + papers.length, "result") : ""}
      </p>
      {rule && (
        <RuleDrawer
          key={rule}
          api={api.rules}
          id={rule}
          onClose={() => {
            go("library");
          }}
        />
      )}
    </>
  );
}
