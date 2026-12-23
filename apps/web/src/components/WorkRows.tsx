import { Badge, type Tone } from "@arch-desk/ui";
import type { ReactNode } from "react";
import type { DesignSummary } from "../api";
import { type Standing, standing } from "../design-words";
import { href } from "../route";
import { AgentIcon } from "./AgentIcon";
import "./WorkRows.css";

export interface Work {
  key: string;
  /** Where the row leads. One with onOpen opens something here instead. */
  href?: string;
  onOpen?: () => void;
  id: string;
  title: string;
  sub: string;
  why: string;
  by: string;
  /** The agent that said so, such as "chief-architect". */
  agent?: string | undefined;
  badge: { tone: Tone; says: string };
  stage?: ReactNode;
}

function Row({ href: to, onOpen, children }: RowProps) {
  return onOpen ? (
    <button type="button" className="work-row" onClick={onOpen}>
      {children}
    </button>
  ) : (
    <a className="work-row" href={to}>
      {children}
    </a>
  );
}
interface RowProps {
  href: string | undefined;
  onOpen: (() => void) | undefined;
  children: ReactNode;
}

/** A heading over some rows, with how many are waiting or a few words. */
export function ListHead({
  title,
  waiting,
  note,
}: {
  title: string;
  waiting?: number;
  note?: string;
}) {
  return (
    <div className="list-head">
      <h2>{title}</h2>
      {waiting ? <span className="list-count">{waiting}</span> : null}
      {note && <span className="muted small">{note}</span>}
    </div>
  );
}

/** One row for each thing. The whole row is the link, or the button. `firstUp` marks the first as the next to do. */
export function WorkRows({
  label,
  rows,
  firstUp,
}: {
  label: string;
  rows: readonly Work[];
  firstUp?: boolean;
}) {
  return (
    <ul className={firstUp ? "work-rows first-up" : "work-rows"} aria-label={label}>
      {rows.map((row) => (
        <li key={row.key}>
          <Row href={row.href} onOpen={row.onOpen}>
            <span className="work-id">{row.id}</span>
            <span className="work-what">
              <b>{row.title}</b>
              <small>{row.sub}</small>
            </span>
            <span className="work-why">
              <b>{row.why}</b>
              <small>
                {row.agent && <AgentIcon agent={row.agent} />}
                {row.by}
              </small>
            </span>
            <span className="work-stage">{row.stage}</span>
            <span className="work-due">
              <Badge tone={row.badge.tone}>{row.badge.says}</Badge>
            </span>
          </Row>
        </li>
      ))}
    </ul>
  );
}

/** How far a design has come: intake, the architects, then signed. */
export function Strip({
  at,
  says = true,
}: {
  at: Standing;
  /** Not used: go-live testing isn't built. The requester's page still passes it. */
  aiSystem?: boolean;
  /** Off where the words around it already say the stage. */
  says?: boolean;
}) {
  return (
    <>
      <span className="strip" aria-hidden="true">
        {Array.from({ length: 3 }, (_, step) => (
          <i
            key={step}
            className={
              step < at.stage
                ? "strip-done"
                : step > at.stage
                  ? undefined
                  : at.stopped
                    ? "strip-stopped"
                    : "strip-now"
            }
          />
        ))}
      </span>
      {says && <small className="strip-says">{at.stageSays}</small>}
    </>
  );
}

/** A design as a row, for the person looking. A requester's opens in their own portal. */
export function designRow(design: DesignSummary, signs: boolean, page = "designs"): Work {
  const at = standing(design, signs);
  return {
    key: design.id,
    href: href(page, design.id),
    id: design.id,
    title: design.name,
    sub: `${design.team.name}${design.aiSystem ? ", AI system" : ""}`,
    why: at.why,
    by: at.by,
    agent: at.by.startsWith("Chief") ? "chief-architect" : undefined,
    badge: at.badge,
    stage: <Strip at={at} />,
  };
}
