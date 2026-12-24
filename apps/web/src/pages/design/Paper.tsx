import { type Brand, Logo } from "@arch-desk/ui";
import type { DesignCondition, DesignResult, ReviewedDesign } from "../../api";
import { inWords } from "../../review-words";
import { day } from "../../when";
import { dateBox } from "./words";

interface PaperProps {
  page: ReviewedDesign;
  /** The record's id. */
  id: string;
  /** Whose decision it is. */
  brand: Brand;
  /** Who signs. */
  name: string;
  result: DesignResult;
  reasons: string;
  conditions: readonly DesignCondition[];
}

/** The record as it will read, filled in as the person decides. */
export function Paper({ page, id, brand, name, result, reasons, conditions }: PaperProps) {
  const back = result === "send-back";
  const accepted = page.review?.findings.filter((each) => each.status === "accepted") ?? [];
  const by = (iso: string) => (iso ? `, by ${day(iso)}` : "");
  return (
    <article className="paper" aria-label="The record as it will read">
      <header>
        <Logo line="Architecture decision" brand={brand} />
        <code>{id}</code>
      </header>
      <h2>{page.name}</h2>
      <p className="paper-result">
        {back
          ? "Changes requested, for a revised design"
          : result === "reject"
            ? "Rejected"
            : conditions.length
              ? `Approved with ${inWords(conditions.length, "condition")}`
              : "Approved"}
      </p>
      <dl>
        <dt>{back ? "What has to change" : "Why"}</dt>
        <dd>
          {reasons || <span className="muted">Your reasons show here as you write them.</span>}
        </dd>
        {conditions.length > 0 && (
          <>
            <dt>Conditions</dt>
            <dd>
              <ol>
                {conditions.map((each, i) => (
                  <li key={i}>
                    {each.text}
                    <small>
                      {each.owner}
                      {by(each.dueOn)}
                    </small>
                  </li>
                ))}
              </ol>
            </dd>
          </>
        )}
        {!back && result !== "reject" && accepted.length > 0 && (
          <>
            <dt>Risk accepted</dt>
            {accepted.map((each) => (
              <dd key={each.id}>
                {each.title}
                {each.exception && `, until ${day(each.exception.endsOn)}`}
              </dd>
            ))}
          </>
        )}
        <dt>Based on</dt>
        <dd>
          Version {page.shown}
          {page.review?.rules.version != null &&
            `, checked against version ${String(page.review.rules.version)} of the standards`}
        </dd>
      </dl>
      <footer>
        <b>{name}</b>
        <span>{day(dateBox())}</span>
      </footer>
    </article>
  );
}
