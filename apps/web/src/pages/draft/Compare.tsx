import { ErrorNotice, Loading } from "@arch-desk/ui";
import { useCallback, useState } from "react";
import type { Original } from "../../api";
import { useLoaded } from "../../use-loaded";
import { Markdown } from "../design/Markdown";

/** What they wrote beside what Desk made of it. */
export function Compare({ load, text }: { load: () => Promise<Original>; text: string }) {
  const [once] = useState(() => load);
  const { data, error } = useLoaded(useCallback(() => once(), [once]));
  return (
    <div className="draft-compare">
      <section aria-label="Your words">
        <h3>Your words</h3>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {!data && !error && <Loading>Finding them…</Loading>}
        {data?.map((each, i) => (
          <div key={i}>
            {each.under && each.under !== data[i - 1]?.under && <h4>{each.under}</h4>}
            <Markdown text={each.text} drawn />
          </div>
        ))}
      </section>
      <section aria-label="In the template">
        <h3>In the template</h3>
        <Markdown text={text} drawn />
      </section>
    </div>
  );
}
