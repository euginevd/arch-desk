import { Badge, ErrorNotice, Loading, PageHeader, Panel } from "@arch-desk/ui";
import { ArrowRight, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { reach } from "../admin";
import type { Me, Security } from "../api";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { count } from "./rules/words";
import { InputGate } from "./security/InputGate";
import { RedTeamPanel } from "./security/RedTeamPanel";
import { controlsOf, GROUPS } from "./security/controls";
import { usd } from "./settings/money";
import "./security/security.css";

function Figures({ facts, me }: { facts: Security; me: Me }) {
  const { planted, tools, failed, budget } = facts;
  const items = [
    {
      label: "Planted instructions followed",
      n: planted ? String(planted.followed) : "Not yet",
      says: planted
        ? `of ${String(planted.met)} met in the evaluations`
        : "no evaluation has run on this model",
      to: href("agents", "scores"),
      link: "The evaluations",
    },
    {
      label: "Tools the AI reviewers have",
      n: String(tools.architects),
      says: "they only read what they're handed",
      to: href("agents"),
      link: "The agents",
    },
    {
      label: "Failed sign-ins",
      n: String(failed.week),
      says: `in 7 days, ${String(failed.day)} in the last one`,
      to: href("audit", "sign-ins"),
      link: "Who and when",
    },
    {
      label: "Spend this month",
      n: usd(budget.spentUsd),
      says: budget.monthlyUsd === null ? "with no limit set" : `of ${usd(budget.monthlyUsd)}`,
      to: href("agents", "cost"),
      link: "What it went on",
    },
  ];
  return (
    <ul className="sec-figures" aria-label="At a glance">
      {items.map(({ label, n, says, to, link }) => (
        <li key={label}>
          <span>{label}</span>
          <b>{n}</b>
          <small>{says}</small>
          {reach(me, to) && (
            <a className="small" href={to}>
              {link}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Posture({ facts, me, gate }: { facts: Security; me: Me; gate: ReactNode }) {
  const controls = controlsOf(facts);
  const look = controls.filter((each) => each.look);
  const on = controls.length - look.length;
  const Icon = look.length ? ShieldAlert : ShieldCheck;
  return (
    <>
      <section
        className={look.length ? "ink-panel sec-top" : "ink-panel sec-top fine"}
        aria-label="How safe it is"
      >
        <Icon size={30} strokeWidth={1.5} aria-hidden="true" />
        <div>
          <h2>
            {on} of {controls.length} protections are on
          </h2>
          <p>
            {look.length ? `${count(look.length, "thing")} to look at.` : "Nothing needs a look."}
          </p>
        </div>
        {look.length > 0 && (
          <ul className="sec-look" aria-label="To look at">
            {look.map(({ name, says, proof, state, fix }) => (
              <li key={name}>
                <p>
                  <b>{name}</b>
                  <Badge tone="warn">{state ?? "Off"}</Badge>
                </p>
                <span>{says}</span>
                <small>{proof}</small>
                {/* Only a page this person can open. */}
                {fix && reach(me, fix.to) && (
                  <a href={fix.to}>
                    {fix.says}
                    <ArrowRight size={14} strokeWidth={1.9} aria-hidden="true" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {gate}
      <Figures facts={facts} me={me} />
      <div className="sec-groups">
        {GROUPS.filter(({ id }) => controls.some((each) => each.group === id && !each.look)).map(
          ({ id, title, Icon: Mark }) => (
            <Panel
              key={id}
              className="sec-group"
              title={
                <>
                  <Mark size={18} strokeWidth={1.7} aria-hidden="true" />
                  {title}
                </>
              }
            >
              <ul>
                {controls
                  .filter((each) => each.group === id && !each.look)
                  .map(({ name, says, proof, state }) => (
                    <li key={name}>
                      <details>
                        <summary>
                          <b>{name}</b>
                          <Badge tone="good">{state ?? "On"}</Badge>
                        </summary>
                        <span>{says}</span>
                        <small>{proof}</small>
                      </details>
                    </li>
                  ))}
              </ul>
            </Panel>
          ),
        )}
      </div>
    </>
  );
}

/** What protects the designs and the decisions, and what shows that it does. */
export function SecurityPage({ api, me }: PageProps) {
  const { data, error } = useLoaded(api.settings.security);
  return (
    <>
      <PageHeader title="Security" line="What an agent can reach, and what stops it." />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Checking what&apos;s on…</Loading>}
      {data && (
        <Posture
          facts={data}
          me={me}
          gate={
            <>
              <InputGate api={api.gate} />
              <RedTeamPanel api={api.redTeam} />
            </>
          }
        />
      )}
    </>
  );
}
