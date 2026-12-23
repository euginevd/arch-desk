import { Badge, Drawer, ErrorNotice, Loading } from "@arch-desk/ui";
import { useCallback } from "react";
import type { OneRule, RulesApi } from "../../api";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { RuleLine, RuleWords } from "./RuleWords";
import { count, times, TYPE } from "./words";

function OpenReviews({ reviews }: { reviews: NonNullable<OneRule["openReviews"]> }) {
  if (!reviews.length) return "No open review";
  return (
    <ul className="rule-reviews">
      {reviews.map(({ id, design, broken }) => (
        <li key={id}>
          <a href={href("designs", design.id)}>{design.name}</a>
          {broken && <Badge tone="warn">Breaks it</Badge>}
        </li>
      ))}
    </ul>
  );
}

function Details({ rule }: { rule: OneRule }) {
  const facts = [
    { label: "Why", says: <RuleLine>{rule.why}</RuleLine> },
    { label: "Passes", says: <RuleLine>{rule.passes}</RuleLine> },
    { label: "Fails", says: <RuleLine>{rule.fails}</RuleLine> },
    ...(rule.forProject
      ? [{ label: "For a project", says: <RuleLine>{rule.forProject}</RuleLine> }]
      : []),
    { label: "ID", says: <span className="mono">{rule.id}</span> },
    { label: "Owner", says: rule.owner },
    { label: "Used in", says: rule.reviews ? count(rule.reviews, "review") : "No reviews yet" },
    {
      label: "This month",
      says: rule.brokenThisMonth ? `Broken ${times(rule.brokenThisMonth)}` : "Not broken",
    },
    {
      label: "File in Git",
      says: (
        <a className="mono" href={rule.link} target="_blank" rel="noreferrer">
          {rule.path}
        </a>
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
      <p className="muted small">To change this rule, its owner edits the file in Git.</p>
      <p className="small">
        <a href={href("library")}>See all standards</a>
      </p>
    </>
  );
}

interface RuleDrawerProps {
  api: RulesApi;
  id: string;
  onClose: () => void;
}

/** One rule in plain words. There's nothing here to edit: rules change in Git. */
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
