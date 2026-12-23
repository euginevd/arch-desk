import { PageHeader, useCurrentInView, useFocusHeading } from "@arch-desk/ui";
import { useRef } from "react";
import type { PageProps } from "../menu";
import { href } from "../route";
import { type Section, sectionsFor } from "./settings/sections";

function OpenSection({ section, ...props }: PageProps & { section: Section }) {
  const heading = useFocusHeading();
  return (
    <div className="prefs-body">
      <h2 className="prefs-title" ref={heading} tabIndex={-1}>
        {section.label}
      </h2>
      <p className="muted">{section.line}</p>
      <section.Section {...props} />
    </div>
  );
}

/** Settings: a menu down the left, and one section beside it. */
export function SettingsPage(props: PageProps) {
  const sections = sectionsFor(props.me);
  const wanted = props.path[0];
  // The bare address opens the first section. One this person can't open says so.
  const open = wanted ? sections.find((each) => each.id === wanted) : sections[0];
  const menu = useRef<HTMLElement>(null);
  useCurrentInView(menu, open?.id);
  return (
    <>
      <PageHeader title="Settings" line="Your workspace, teams, people and connections." />
      <div className="prefs">
        <nav className="prefs-nav" ref={menu} aria-label="Settings">
          {sections.map((each) => (
            <a
              key={each.id}
              href={href("settings", each.id)}
              aria-current={each === open ? "page" : undefined}
            >
              {each.label}
            </a>
          ))}
        </nav>
        {open ? (
          <OpenSection key={open.id} section={open} {...props} />
        ) : (
          <p>There's no section here, or your role can't open it.</p>
        )}
      </div>
    </>
  );
}
