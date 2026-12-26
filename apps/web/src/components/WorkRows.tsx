import { Badge, type Tone } from "@arch-desk/ui";
import type { ReactNode } from "react";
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
  waiting?: number | undefined;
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
