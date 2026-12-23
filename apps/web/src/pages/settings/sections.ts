import type { ComponentType } from "react";
import type { Me } from "../../api";
import type { PageProps } from "../../menu";
import { DemoSection } from "./DemoSection";
import { ModelSection } from "./ModelSection";
import { PeopleSection } from "./PeopleSection";
import { TeamsSection } from "./TeamsSection";
import { WorkspaceSection } from "./WorkspaceSection";

export interface Section {
  /** Its address: #/settings/<id>. */
  id: string;
  label: string;
  /** What the section is for, under its title. */
  line: string;
  /** The action that shows it. An administrator has all four. */
  needs: string;
  Section: ComponentType<PageProps>;
  /** Only in a demo that can be reset. */
  demo?: true;
}

const SECTIONS: readonly Section[] = [
  {
    id: "teams",
    label: "Products",
    line: "What's switched on, and how ready each one is. The two are separate.",
    needs: "teams.manage",
    Section: TeamsSection,
  },
  {
    id: "people",
    label: "People and roles",
    line: "Who can use arch-desk, and what each person can do. Nobody can sign a design they submitted.",
    needs: "people.manage",
    Section: PeopleSection,
  },
  {
    id: "workspace",
    label: "Workspace",
    line: "Your company's name and logo, as people here see them. The arch-desk name and logo stay the same.",
    needs: "workspace.manage",
    Section: WorkspaceSection,
  },
  {
    id: "demo",
    label: "Demo",
    line: "Start again with a clean slate. Only a demo has this page.",
    needs: "workspace.manage",
    Section: DemoSection,
    demo: true,
  },
  {
    id: "model",
    label: "AI model",
    line: "The AI model the agents are set to use. Each review records what answered it.",
    needs: "models.manage",
    Section: ModelSection,
  },
];

/** The sections this person can open. */
export const sectionsFor = (me: Me): Section[] =>
  SECTIONS.filter((section) => me.can.includes(section.needs) && (!section.demo || me.resets));
