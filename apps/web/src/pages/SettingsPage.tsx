import { PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { sectionsFor } from "./settings/sections";

/** What an admin and an operator set, each at #/settings/<id>. The Admin portal's menu lists them. */
export function SettingsPage(props: PageProps) {
  const sections = sectionsFor(props.me);
  const wanted = props.path[0];
  // The bare address opens the first one. One this person can't open says so.
  const open = wanted ? sections.find((each) => each.id === wanted) : sections[0];
  if (!open) {
    return (
      <PageHeader title="There's no page here" line="Or your role can't open it." key="missing" />
    );
  }
  return (
    <div className="prefs-body" key={open.id}>
      <PageHeader title={open.label} line={open.line} />
      <open.Section {...props} />
    </div>
  );
}
