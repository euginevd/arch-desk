import { ErrorNotice, Input, Loading, PageHeader } from "@arch-desk/ui";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { templateUrl } from "../api";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { RuleDrawer } from "./rules/RuleDrawer";
import { count, topicOf, TOPICS, TYPE, TYPES } from "./rules/words";
import "./LibraryPage.css";

/** Everything a design is checked against, folded up by kind. To read, not to change. */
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
  // By topic inside each kind, so what belongs together sits together.
  const kinds = TYPES.map((type) => ({
    type,
    rules: TOPICS.flatMap((topic) =>
      rules.filter((each) => each.type === type && topicOf(each) === topic),
    ),
  })).filter((each) => each.rules.length);
  const version = data?.inUse ? `Version ${String(data.inUse.number)}` : "";
  const rule = path[0];

  return (
    <>
      <PageHeader
        title="Architecture library"
        line="The principles, standards, patterns and templates in use now. Open a group, or search them all."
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
        {kinds.map((each) => (
          // Searching opens what it finds.
          <details key={`${each.type} ${String(Boolean(words))}`} open={Boolean(words)}>
            <summary>
              <ChevronRight size={17} strokeWidth={1.8} aria-hidden="true" />
              <b>{TYPE[each.type].many}</b>
              <span>{each.rules.length}</span>
            </summary>
            <ul>
              {each.rules.map((one) => (
                <li key={one.id}>
                  <a href={href("library", one.id)}>{one.name}</a>
                  <small>
                    {topicOf(one)}, {one.strength}. Owned by {one.owner}. {version}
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
                    {about}. Version {at}, as Word or{" "}
                    <a
                      href={templateUrl(id, "markdown")}
                      download
                      aria-label={`${name} as Markdown`}
                    >
                      Markdown
                    </a>
                  </small>
                </li>
              ))}
            </ul>
          </details>
        )}
        {data && !kinds.length && !papers.length && <p>Nothing matches that.</p>}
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
