import { PageHeader, useCurrentInView } from "@arch-desk/ui";
import { useRef } from "react";
import type { Me } from "../../api";
import { href } from "../../route";

const PARTS = [
  { id: "", label: "Reviews" },
  { id: "systems", label: "Systems" },
  { id: "actions", label: "Actions" },
  { id: "evidence", label: "Evidence" },
  // How the testing agents score is the architect's to judge.
  { id: "agents", label: "Testing agents", needs: "testing.run" },
];

/** The title of one part of Go-live testing, and the way to the others. */
export function TestingHeader({ me, part, line }: { me: Me; part: string; line: string }) {
  const menu = useRef<HTMLElement>(null);
  useCurrentInView(menu, part);
  return (
    <>
      <PageHeader title="Go-live testing" line={line} />
      <nav className="subnav" ref={menu} aria-label="Go-live testing">
        {PARTS.filter(({ needs }) => !needs || me.can.includes(needs)).map(({ id, label }) => (
          <a
            key={id}
            href={id ? href("testing", id) : href("testing")}
            aria-current={id === part ? "page" : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
    </>
  );
}
