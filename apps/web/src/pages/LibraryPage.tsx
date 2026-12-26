import { ErrorNotice, Input, Loading, PageHeader } from "@arch-desk/ui";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { templateUrl } from "../api";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { PageDrawer } from "./library/PageDrawer";
import { RuleDrawer } from "./rules/RuleDrawer";
import { count, topicOf, TOPICS, TYPE, TYPES } from "./rules/words";
import "./LibraryPage.css";

/** Up to this many, everything's open. There's room for them, and nobody has to click to look. */
const FEW = 30;

/** What each kind is for, in a line. */
const ABOUT: Record<string, string> = {
  principle: "What we always hold to, whatever we build",
  standard: "What a design has to meet, or ask to be excused from",
  pattern: "Proven ways to solve a problem we've met before",
  Blueprints: "Whole solutions, ready to build from",
  Roadmap: "Where the enterprise is heading",
  Capabilities: "What the enterprise does, and the systems behind it",
  Templates: "Blank documents to fill in",
};

/** Everything a design is checked against, folded up by kind. To read, not to change. */
export function LibraryPage({ api, path }: PageProps) {
  const { data, error } = useLoaded(api.rules.standards);
  const { data: pages, error: unread } = useLoaded(api.rules.pages);
  const { data: templates } = useLoaded(api.templates.list);
  const [typed, setTyped] = useState("");
  const words = typed.trim().toLowerCase();
  const has = (...parts: string[]) => parts.join("\n").toLowerCase().includes(words);

  const rules = (data?.rules ?? []).filter((each) =>
    has(each.id, each.name, each.owner, each.text),
  );
  const shown = (pages ?? []).filter((each) => has(each.name, each.about, each.text));
  const groups = [
    { name: "Blueprints", pages: shown.filter((each) => each.kind === "blueprint") },
    { name: "Roadmap", pages: shown.filter((each) => each.kind === "roadmap") },
    { name: "Capabilities", pages: shown.filter((each) => each.kind === "capabilities") },
  ].filter((each) => each.pages.length);
  const papers = (templates ?? []).filter((each) => has(each.name, each.about));
  // By topic inside each kind, so what belongs together sits together.
  const kinds = TYPES.map((type) => ({
    type,
    rules: TOPICS.flatMap((topic) =>
      rules.filter((each) => each.type === type && topicOf(each) === topic),
    ),
  })).filter((each) => each.rules.length);
  // Searching opens what it finds.
  const all = (data?.rules.length ?? 0) + (pages?.length ?? 0) + (templates?.length ?? 0);
  const unfolded = Boolean(words) || all <= FEW;
  const version = data?.inUse ? `Version ${String(data.inUse.number)}` : "";
  const [first, second] = path;
  // A page's address says so, because a rule's is only its id.
  const page = first === "page" ? second : undefined;
  const rule = first === "page" ? undefined : first;
  const close = () => {
    go("library");
  };

  return (
    <>
      <PageHeader
        title="Architecture library"
        line="What designs are checked against and built from. Open one to read it, or search them all."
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
      {(error ?? unread) && <ErrorNotice>{error ?? unread}</ErrorNotice>}
      {!data && !error && <Loading>Loading the library…</Loading>}
      <div className="library">
        {kinds.map((each) => (
          <details key={`${each.type} ${String(unfolded)}`} open={unfolded}>
            <summary>
              <ChevronRight size={17} strokeWidth={1.8} aria-hidden="true" />
              <b>
                {TYPE[each.type].many}
                <small>{ABOUT[each.type]}</small>
              </b>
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
        {groups.map((each) => (
          <details key={`${each.name} ${String(unfolded)}`} open={unfolded}>
            <summary>
              <ChevronRight size={17} strokeWidth={1.8} aria-hidden="true" />
              <b>
                {each.name}
                <small>{ABOUT[each.name]}</small>
              </b>
              <span>{each.pages.length}</span>
            </summary>
            <ul>
              {each.pages.map((one) => (
                <li key={one.id}>
                  <a href={href("library", "page", one.id)}>{one.name}</a>
                  <small>{one.about}</small>
                </li>
              ))}
            </ul>
          </details>
        ))}
        {papers.length > 0 && (
          <details key={`templates ${String(unfolded)}`} open={unfolded}>
            <summary>
              <ChevronRight size={17} strokeWidth={1.8} aria-hidden="true" />
              <b>
                Templates
                <small>{ABOUT.Templates}</small>
              </b>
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
      </div>
      {data && !kinds.length && !groups.length && !papers.length && <p>Nothing matches that.</p>}
      <p className="visually-hidden" role="status">
        {data && words ? count(rules.length + shown.length + papers.length, "result") : ""}
      </p>
      {rule && <RuleDrawer key={rule} api={api.rules} id={rule} onClose={close} />}
      {page && pages && (
        <PageDrawer page={pages.find((each) => each.id === page)} onClose={close} />
      )}
    </>
  );
}
