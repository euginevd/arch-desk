import { Badge, Input, Select } from "@arch-desk/ui";
import { useState } from "react";
import type { Rule, RuleRow } from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { assessed, count, OUTCOMES, outcomes, RECURS, topicOf, TOPICS, TYPE } from "./words";
import "../../review-words.css";

type Filter = Rule["type"] | "all";
const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: "all", label: "All rules" },
  { id: "principle", label: TYPE.principle.many },
  { id: "standard", label: TYPE.standard.many },
  { id: "pattern", label: TYPE.pattern.many },
];

/** How many a row names before it counts the rest. The rule's own page has them all. */
const NAMED = 2;

function Excepted({ exceptions }: { exceptions: NonNullable<RuleRow["exceptions"]> }) {
  if (!exceptions.length) return <span className="muted">None</span>;
  const more = exceptions.length - NAMED;
  return (
    <>
      {exceptions.slice(0, NAMED).map(({ id, designName, endsOn, daysLeft }) => (
        <span key={id} className="rule-except">
          <a href={href("decisions", id)}>{designName}</a>
          <small>
            {daysLeft < 0 ? "Expired" : "Until"} {day(endsOn)}
          </small>
        </span>
      ))}
      {more > 0 && <small>and {more} more</small>}
    </>
  );
}

function Row({ rule, excepts }: { rule: RuleRow; excepts: boolean }) {
  const { coverage } = rule;
  const { supplied, findings, findingsThisMonth, designs } = coverage;
  return (
    <tr>
      <th scope="row">
        <a className="row-link" href={href("standards", rule.id)}>
          {rule.name}
        </a>
        <small>
          <span className="mono">{rule.id}</span> · {TYPE[rule.type].one}, {rule.strength} ·{" "}
          {topicOf(rule)}
        </small>
      </th>
      <td>{rule.owner}</td>
      <td>
        {supplied ? (
          <>
            Assessed in {assessed(coverage)} of {count(supplied, "review")}
            <small>{outcomes(coverage)}</small>
          </>
        ) : (
          <span className="muted">Not reviewed yet</span>
        )}
      </td>
      <td>
        {findings ? (
          <>
            {count(findingsThisMonth, "non-conformance finding")} this month
            <small>
              {findings} in all, in {count(designs, "design")}
            </small>
            {designs >= RECURS && <Badge tone="warn">Recurring</Badge>}
          </>
        ) : (
          <span className="muted">0</span>
        )}
      </td>
      {excepts && (
        <td>
          <Excepted exceptions={rule.exceptions ?? []} />
        </td>
      )}
    </tr>
  );
}

interface PickProps {
  label: string;
  any: string;
  options: readonly { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
}
const Pick = ({ label, any, options, value, onChange }: PickProps) => (
  <Select
    aria-label={label}
    value={value}
    onChange={(event) => {
      onChange(event.target.value);
    }}
  >
    <option value="">{any}</option>
    {options.map(({ id, name }) => (
      <option key={id} value={id}>
        {name}
      </option>
    ))}
  </Select>
);

const same = (names: readonly string[]) => names.map((name) => ({ id: name, name }));

/** Every rule in use, and how designs measure up to it. The ones with the most findings lead. */
export function RuleList({ rules }: { rules: readonly RuleRow[] }) {
  const [type, setType] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("");
  const [owner, setOwner] = useState("");
  const [outcome, setOutcome] = useState("");
  const words = search.trim().toLowerCase();
  // With none at all, a column of "None" would only take up room.
  const excepts = rules.some((rule) => rule.exceptions?.length);
  const domains = TOPICS.filter((topic) => rules.some((rule) => topicOf(rule) === topic));
  const owners = [...new Set(rules.map((rule) => rule.owner))].sort((a, b) => a.localeCompare(b));
  const has = OUTCOMES.find((each) => each.id === outcome)?.has;
  const shown = rules
    .filter((rule) => type === "all" || rule.type === type)
    .filter((rule) => !domain || topicOf(rule) === domain)
    .filter((rule) => !owner || rule.owner === owner)
    .filter((rule) => !has || has(rule.coverage))
    .filter(({ id, name, owner: by, text }) =>
      [id, name, by, text].join("\n").toLowerCase().includes(words),
    )
    .sort(
      ({ coverage: a }, { coverage: b }) =>
        b.findingsThisMonth - a.findingsThisMonth ||
        b.findings - a.findings ||
        b.supplied - a.supplied,
    );

  return (
    <>
      <div className="rules-bar">
        <div className="rules-filters" role="group" aria-label="Rule type">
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
        <div className="rules-picks">
          <Pick
            {...{ label: "Domain", any: "Any domain", value: domain, onChange: setDomain }}
            options={same(domains)}
          />
          <Pick
            {...{ label: "Owner", any: "Any owner", value: owner, onChange: setOwner }}
            options={same(owners)}
          />
          <Pick
            {...{ label: "Assessment outcome", any: "Any outcome", value: outcome }}
            options={OUTCOMES}
            onChange={setOutcome}
          />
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
      </div>
      <p className="visually-hidden" role="status">
        {count(shown.length, "rule")} shown
      </p>
      {shown.length ? (
        <div className="rules-table">
          <table className="rows-table" aria-label="Rules in use">
            <thead>
              <tr>
                <th scope="col">Rule</th>
                <th scope="col">Owner</th>
                <th scope="col">Review coverage</th>
                <th scope="col">Findings</th>
                {excepts && <th scope="col">Exceptions</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((rule) => (
                <Row key={rule.id} rule={rule} excepts={excepts} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rules-none">No rule matches that.</p>
      )}
    </>
  );
}
