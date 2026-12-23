import type { ComponentType } from "react";
import type { Me } from "../../api";
import type { PageProps } from "../../menu";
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
}

const SECTIONS: readonly Section[] = [
  {
    id: "teams",
    label: "Products",
    line: "Turn each one on or off. One that's off leaves the menus and keeps its records.",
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
    id: "model",
    label: "AI model",
    line: "The AI model every agent runs on. Each review records the model it used.",
    needs: "models.manage",
    Section: ModelSection,
  },
];

/** The sections this person can open. */
export const sectionsFor = (me: Me): Section[] =>
  SECTIONS.filter((section) => me.can.includes(section.needs));
