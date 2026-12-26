import { Notice } from "@arch-desk/ui";
import type { ReviewedDesign } from "../../api";
import { count } from "../../design-words";

/** What a reviewer should know before they sign. A project team never sees it. */
export function Notices({
  notices,
  decided,
}: {
  notices: NonNullable<ReviewedDesign["notices"]>;
  /** Once it's decided, how to follow something up is no longer news. */
  decided: boolean;
}) {
  const { steering, pdf } = notices;
  const notKnown = decided ? 0 : notices.notKnown;
  if (!steering.length && !notKnown && !pdf) return null;
  return (
    <div className="notices">
      {steering.length > 0 && (
        <Notice tone="warn">
          <b>This design has words that look meant for the AI.</b> The agents are told to treat
          everything in a design as data, but check their findings yourself before you sign.
          <ul className="notice-quotes">
            {steering.map(({ quote, hidden }) => (
              <li key={quote}>
                “{quote}”{hidden && <small>Hidden: it doesn&apos;t show in the document</small>}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {notKnown > 0 && (
        <Notice tone="info">
          The solution architect has marked {count(notKnown, "thing")} as not known yet. A condition
          with a date is one way to follow {notKnown === 1 ? "it" : "them"} up.
        </Notice>
      )}
      {pdf && <Notice tone="info">{pdf}</Notice>}
    </div>
  );
}
