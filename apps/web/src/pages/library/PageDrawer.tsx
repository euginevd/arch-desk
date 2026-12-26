import { Drawer, ErrorNotice } from "@arch-desk/ui";
import type { LibraryPage } from "../../api";
import { Markdown } from "../design/Markdown";
import "./PageDrawer.css";

/**
 * The page as it reads here. Pictures aren't loaded, and a link to another file in the repo has
 * nowhere to go in the app, so its words are kept and its address isn't. The file has both.
 */
export const readable = (text: string) =>
  text
    .replace(/^\s*!\[[^\]\n]*\]\([^)\n]*\)\s*$/gm, "")
    .replace(/(^|[^!])\[([^\]\n]*)\]\((?!https?:)[^)\n]*\)/g, "$1$2")
    .replace(/<\/?sub>/g, "");

/** Split at its headings, which the Markdown here leaves to the page. */
export function partsOf(text: string): { heading: string | null; text: string }[] {
  const parts: { heading: string | null; text: string }[] = [{ heading: null, text: "" }];
  let fenced = false;
  for (const line of readable(text).split("\n")) {
    if (/^ {0,3}(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^#{2,6}\s+(.+?)\s*#*$/.exec(line)?.[1];
    if (heading) parts.push({ heading, text: "" });
    else {
      const last = parts.at(-1);
      if (last) last.text += `${line}\n`;
    }
  }
  return parts.filter((each) => each.heading ?? each.text.trim());
}

const TITLE: Record<LibraryPage["kind"], string> = {
  blueprint: "Blueprint",
  roadmap: "Roadmap",
  capabilities: "Capabilities",
};

/** A blueprint, the roadmap or the capability map. There's nothing to edit: it changes in its own file. */
export function PageDrawer({
  page,
  onClose,
}: {
  page: LibraryPage | undefined;
  onClose: () => void;
}) {
  return (
    <Drawer title={TITLE[page?.kind ?? "blueprint"]} onClose={onClose}>
      {!page && <ErrorNotice>That page isn&apos;t in the library now.</ErrorNotice>}
      {page && (
        <div className="library-page">
          <h2 className="rule-name">{page.name}</h2>
          {partsOf(page.text).map((part, at) => (
            <section key={at}>
              {part.heading && <h3>{part.heading}</h3>}
              <Markdown text={part.text} drawn />
            </section>
          ))}
          <p className="muted small">
            {page.link ? (
              <>
                Pictures and links are in the file:{" "}
                <a className="mono" href={page.link} target="_blank" rel="noreferrer">
                  {page.path}
                </a>
              </>
            ) : (
              <>
                From <span className="mono">{page.path}</span>. It changes when the file is uploaded
                again.
              </>
            )}
          </p>
        </div>
      )}
    </Drawer>
  );
}
