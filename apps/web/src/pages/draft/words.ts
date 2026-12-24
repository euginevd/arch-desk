import type { Draft, DraftSection, DraftsApi } from "../../api";

/** Saves the person's word on a section. Answers whether it worked. */
export type Say = (section: string, what: Parameters<DraftsApi["write"]>[2]) => Promise<boolean>;

/** They've said nobody knows it yet. It can go in, and the architect sees it. */
export const isUnknown = (section: DraftSection) =>
  section.text?.startsWith("Not known yet.") ?? false;

/** Its own words say something in it isn't settled, though the section has been accepted. */
export const leavesOpen = (section: DraftSection) =>
  /\b(to be (confirmed|decided|agreed)|tb[cd]|not (yet )?(known|confirmed|decided|agreed|written down))\b/i.test(
    section.text ?? "",
  );

export const list = (names: readonly string[]) => new Intl.ListFormat("en-AU").format(names);

/** Whether a review needs it, or it can wait. The next version only owes what a review needs. */
export const isOwed = (draft: Draft, section: DraftSection) => section.needed || !draft.design;

/**
 * What Desk asks about, in order: what a review needs, then what can wait. The diagram comes after
 * the systems, because it can be drawn from them.
 */
export function gapsOf(draft: Draft): DraftSection[] {
  const rank = (each: DraftSection) => (each.needed ? (each.id === "diagram" ? 1 : 0) : 2);
  return draft.sections
    .filter((each) => each.state === "empty" && isOwed(draft, each))
    .sort((a, b) => rank(a) - rank(b));
}

/** What has to happen before it can be submitted, in the person's words. Empty when it's ready. */
export function stillNeeded(draft: Draft): string[] {
  const { sections, resolve, returned, found, name } = draft;
  const n = (many: number, what: string) => (many > 0 ? [`${String(many)} ${what}`] : []);
  const gaps = gapsOf(draft);
  return [
    ...n(found.length, found.length === 1 ? "thing to sort out" : "things to sort out"),
    ...n(
      returned?.changes.filter((each) => each.clash && !each.use).length ?? 0,
      "to pick between",
    ),
    ...n(
      resolve.filter((each) => ["open", "suggested", "asked"].includes(each.is)).length,
      "to resolve",
    ),
    ...(name ? [] : ["a name"]),
    ...gaps.filter((each) => each.needed).map((each) => each.heading.toLowerCase()),
    ...n(sections.filter((each) => each.state === "to-check").length, "to check"),
    ...n(gaps.filter((each) => !each.needed).length, "to answer"),
  ];
}
