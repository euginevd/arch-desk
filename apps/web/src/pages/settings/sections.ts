import type { ComponentType } from "react";
import type { Me } from "../../api";
import type { PageProps } from "../../menu";
import { FeaturesSection } from "./FeaturesSection";
import { ModelSection } from "./ModelSection";
import { PeopleSection } from "./PeopleSection";
import { WorkspaceSection } from "./WorkspaceSection";

export interface Section {
  /** Its address: #/settings/<id>. */
  id: string;
  label: string;
  /** What the section is for, under its title. */
  line: string;
  /** The action that shows it.  */
  needs: string;
  Section: ComponentType<PageProps>;
  /** Only where features can be switched in the app. */
  switches?: true;
}

const SECTIONS: readonly Section[] = [
  {
    id: "features",
    label: "Features",
    line: "What's on for everyone here. Turn one off and nobody can see or use it. What it saved is kept.",
    needs: "teams.manage",
    Section: FeaturesSection,
    switches: true,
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
    line: "Your company, how long designs are kept, and the emails people were sent.",
    needs: "workspace.manage",
    Section: WorkspaceSection,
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
  SECTIONS.filter(
    (section) => me.can.includes(section.needs) && (!section.switches || me.featuresPage),
  );
