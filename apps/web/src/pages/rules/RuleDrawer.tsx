import { Badge, Drawer, ErrorNotice, Loading } from "@arch-desk/ui";
import { useCallback } from "react";
import type { OneRule, RulesApi } from "../../api";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { RuleLine, RuleWords } from "./RuleWords";
import { DaysLeft, STATUS } from "../decisions/words";
import { assessed, count, outcomes, TYPE } from "./words";

function OpenReviews({ reviews }: { reviews: NonNullable<OneRule["openReviews"]> }) {
  if (!reviews.length) return "No open review";
  return (
    <ul className="rule-reviews">
      {reviews.map(({ id, design, broken }) => (
        <li key={id}>
          <a href={href("designs", design.id)}>{design.name}</a>
          {broken && <Badge tone="warn">Non-compliant</Badge>}
        </li>
      ))}
    </ul>
  );
}

/** Every finding against the rule, with the record it's on, so a pattern can be followed up. */
function Findings({ rule: { coverage, findings } }: { rule: OneRule }) {
  const { findings: all, findingsThisMonth, designs } = coverage;
  if (!all) return "0";
  // One finding can be on the records of two versions of a design.
  const seen = new Set(findings?.map((each) => `${each.design.name} ${each.finding}`)).size;
  return (
    <>
      {count(all, "non-conformance finding")} in {count(designs, "design")},{" "}
      {String(findingsThisMonth)} this month
      {findings && (
        <ul className="rule-findings">
          {findings.map((each) => (
            <li key={`${each.decision.id} ${each.finding}`}>
              <a href={href("decisions", each.decision.id)}>{each.design.name}</a>
              <small>
                {each.finding}, {each.level}, {each.status}. {each.decision.id},{" "}
                {STATUS[each.decision.status].toLowerCase()} {day(each.decision.at)}. Design version{" "}
                {each.design.version}, standards version {each.standards}.
              </small>
            </li>
          ))}
        </ul>
      )}
      {findings && seen < all && (
        <small className="muted">
          {count(all - seen, "finding")} on records that aren&apos;t listed here, such as ones not
          signed yet.
        </small>
      )}
    </>
  );
}

/** Who doesn't have to meet it for now, and until when. */
function Exceptions({ list }: { list: NonNullable<OneRule["exceptions"]> }) {
  if (!list.length) return "None";
  return (
    <ul className="rule-findings">
      {list.map((each) => (
        <li key={each.id}>
          <a href={href("decisions", each.id)}>{each.designName}</a> <DaysLeft exception={each} />
          <small>
            {each.id}, {each.team.name}. {each.daysLeft < 0 ? "Expired" : "Until"}{" "}
            {day(each.endsOn)}.{" "}
            {each.riskOwner ? `Risk owner: ${each.riskOwner.name}` : "No risk owner named"}.
          </small>
        </li>
      ))}
    </ul>
  );
}

function Details({ rule }: { rule: OneRule }) {
  const { supplied } = rule.coverage;
  const facts = [
    { label: "Why", says: <RuleLine>{rule.why}</RuleLine> },
    { label: "Passes", says: <RuleLine>{rule.passes}</RuleLine> },
    { label: "Fails", says: <RuleLine>{rule.fails}</RuleLine> },
    ...(rule.forProject
      ? [{ label: "For a project", says: <RuleLine>{rule.forProject}</RuleLine> }]
      : []),
    { label: "ID", says: <span className="mono">{rule.id}</span> },
    { label: "Owner", says: rule.owner },
    { label: "Supplied to", says: supplied ? count(supplied, "review") : "No reviews yet" },
    ...(supplied
      ? [
          {
            label: "Assessed in",
            says: `${String(assessed(rule.coverage))} of ${String(supplied)}: ${outcomes(rule.coverage)}`,
          },
        ]
      : []),
    ...(rule.exceptions
      ? [{ label: "Exceptions", says: <Exceptions list={rule.exceptions} /> }]
      : []),
    { label: "Findings", says: <Findings rule={rule} /> },
    {
      label: "File",
      says: rule.link ? (
        <a className="mono" href={rule.link} target="_blank" rel="noreferrer">
          {rule.path}
        </a>
      ) : (
        <span className="mono">{rule.path}</span>
      ),
    },
    // Null for someone who can't open designs.
    ...(rule.openReviews
      ? [{ label: "Open now in", says: <OpenReviews reviews={rule.openReviews} /> }]
      : []),
  ];
  return (
    <>
      <Badge tone={rule.strength === "must" ? "warn" : "neutral"}>
        {rule.strength === "must" ? "Must" : "Should"}
      </Badge>
      <h2 className="rule-name">{rule.name}</h2>
      <p className="rule-text">
        <RuleWords>{rule.text}</RuleWords>
      </p>
      <dl className="facts">
        {facts.map(({ label, says }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small">
        To change this rule, its owner edits the file, and it&apos;s loaded again. Decisions already
        signed keep the version they were reviewed with.
      </p>
      <p className="small">
        <a href={href("library")}>Open the Architecture library</a>
      </p>
    </>
  );
}

interface RuleDrawerProps {
  api: RulesApi;
  id: string;
  onClose: () => void;
}

/** One rule in plain words. There's nothing here to edit: rules change in their own files. */
export function RuleDrawer({ api, id, onClose }: RuleDrawerProps) {
  const { data: rule, error } = useLoaded(useCallback(() => api.rule(id), [api, id]));
  return (
    <Drawer title={rule ? TYPE[rule.type].one : "Rule"} onClose={onClose}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!rule && !error && <Loading>Loading the rule…</Loading>}
      {rule && <Details rule={rule} />}
    </Drawer>
  );
}
