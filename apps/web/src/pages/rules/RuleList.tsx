import { Badge, Input, Meter } from "@arch-desk/ui";
import { useState } from "react";
import type { Rule, RuleRow } from "../../api";
import { href } from "../../route";
import { count, times, TYPE } from "./words";

type Filter = Rule["type"] | "all";
const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: "all", label: "All rules" },
  { id: "principle", label: TYPE.principle.many },
  { id: "standard", label: TYPE.standard.many },
  { id: "pattern", label: TYPE.pattern.many },
];

function State({ rule, anyUsed }: { rule: RuleRow; anyUsed: boolean }) {
  if (rule.brokenThisMonth > 0) {
    return <Badge tone="warn">Broken {times(rule.brokenThisMonth)} this month</Badge>;
  }
  // Only worth saying once reviews have used other rules.
  return anyUsed && rule.reviews === 0 ? (
    <Badge title="No review has used it, so check it's still needed.">Check it</Badge>
  ) : null;
}

/** Every rule in use: find one by its type or its words, and open it. */
export function RuleList({ rules }: { rules: readonly RuleRow[] }) {
  const [type, setType] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const most = Math.max(0, ...rules.map((rule) => rule.reviews));
  const unused = rules.filter((rule) => rule.reviews === 0).length;
  const shown = rules
    .filter((rule) => type === "all" || rule.type === type)
    .filter(({ id, name, owner, text }) =>
      [id, name, owner, text].join("\n").toLowerCase().includes(words),
    )
    .sort((a, b) => b.reviews - a.reviews);

  return (
    <>
      <div className="rules-bar">
        <div className="rules-filters" role="group" aria-label="Which rules">
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={type === id}
              onClick={() => {
                setType(id);
              }}
            >
              {label} <span>{rules.filter((rule) => id === "all" || rule.type === id).length}</span>
            </button>
          ))}
        </div>
        <Input
          type="search"
          aria-label="Search the rules"
          placeholder="Search the rules"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      </div>
      <p className="visually-hidden" role="status">
        {count(shown.length, "rule")} shown
      </p>
      {shown.length ? (
        <ul className="rules-list" aria-label="Rules in use">
          {shown.map((rule) => (
            <li key={rule.id}>
              <a href={href("standards", rule.id)}>
                <span>
                  <b>{rule.name}</b>
                  <small>
                    {TYPE[rule.type].one} <span className="mono">{rule.id}</span>, owned by{" "}
                    {rule.owner}
                  </small>
                </span>
                <span className="rules-meter" aria-hidden="true">
                  <Meter label="Reviews that used it" value={rule.reviews} max={most} />
                </span>
                <span className="small">
                  {rule.reviews ? `Used in ${count(rule.reviews, "review")}` : "Never used"}
                </span>
                <span>
                  <State rule={rule} anyUsed={most > 0} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rules-none">No rule matches that.</p>
      )}
      {most > 0 && unused > 0 && (
        <p className="muted small">
          {count(unused, "rule has", "rules have")} never been used in a review.
        </p>
      )}
    </>
  );
}
