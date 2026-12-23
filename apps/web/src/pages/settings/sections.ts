import type { ComponentType } from "react";
import type { Me } from "../../api";
import type { PageProps } from "../../menu";
import { AuditSection } from "./AuditSection";
import { ModelSection } from "./ModelSection";
import { PeopleSection } from "./PeopleSection";
import { RulesSection } from "./RulesSection";
import { TeamsSection } from "./TeamsSection";
import { WorkspaceSection } from "./WorkspaceSection";

export interface Section {
  /** Its address: #/settings/<id>. */
  id: string;
  label: string;
  /** What the section is for, under its title. */
  line: string;
  /** The action that shows it. An administrator has all six. */
  needs: string;
  Section: ComponentType<PageProps>;
}

const SECTIONS: readonly Section[] = [
  {
    id: "workspace",
    label: "Workspace",
    line: "Your company's name and logo, as people here see them. The arch-desk name and logo stay the same.",
    needs: "workspace.manage",
    Section: WorkspaceSection,
  },
  {
    id: "teams",
    label: "Teams and agents",
    line: "Which teams are on, and the agents in each one.",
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
    id: "model",
    label: "AI model",
    line: "The AI model every agent runs on. Each review records the model it used.",
    needs: "models.manage",
    Section: ModelSection,
  },
  {
    id: "rules",
    label: "Rules connection",
    line: "Where the rules come from. arch-desk only reads this repo, and never changes it.",
    needs: "rules.versions",
    Section: RulesSection,
  },
  {
    id: "audit",
    label: "Audit log",
    line: "Who changed what, and when. Nothing here can be edited or deleted.",
    needs: "audit.read",
    Section: AuditSection,
  },
];

/** The sections this person can open. */
export const sectionsFor = (me: Me): Section[] =>
  SECTIONS.filter((section) => me.can.includes(section.needs));
