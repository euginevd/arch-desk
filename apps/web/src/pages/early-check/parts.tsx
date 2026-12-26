import { Badge, Button } from "@arch-desk/ui";
import type { ReactNode } from "react";
import type { CheckPath, CheckReuse, CheckRule, PastRequest, WorkRequest } from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { KINDS, OUTCOMES, SIZES } from "./words";

// The parts of the page the requester and the sponsor both read.

export function Part({
  title,
  line,
  children,
}: {
  title: string;
  line: string;
  children: ReactNode;
}) {
  return (
    <section className="request-part">
      <h3>{title}</h3>
      <p className="muted small">{line}</p>
      <ul>{children}</ul>
    </section>
  );
}

const KIND = { system: "System", design: "Signed design", blueprint: "Blueprint" } as const;

/** Who asked, when and how it went. What they wrote stays theirs. */
export function PastRow({
  past,
  onJoin,
  busy = false,
}: {
  past: PastRequest;
  /** They can go in with this one. */
  onJoin?: (() => void) | undefined;
  busy?: boolean;
}) {
  const { says, tone } = OUTCOMES[past.outcome];
  return (
    <li>
      <div>
        <b>
          {past.by}, {day(past.at)}
        </b>{" "}
        <Badge tone={tone}>{says}</Badge>
        <small>
          {past.id} · {KINDS[past.kind].says}
        </small>
        <small className="request-source">Matched on: {past.because.join(", ")}.</small>
        {onJoin && (past.outcome === "waiting" || past.outcome === "go-ahead") && (
          <>
            <Button variant="secondary" disabled={busy} onClick={onJoin}>
              Join this one
            </Button>
            <small>You&apos;ll be able to read it and follow it. Yours closes.</small>
          </>
        )}
      </div>
    </li>
  );
}

export function ReuseRow({ item, reads }: { item: CheckReuse; reads: boolean }) {
  const { kind, name, about, owner, lifecycle, source, because, why } = item;
  return (
    <li>
      <div>
        <b>{reads && kind === "design" ? <a href={href("designs", source)}>{name}</a> : name}</b>
        <small>
          {[KIND[kind], lifecycle, owner ? `Owner: ${owner}` : null].filter(Boolean).join(" · ")}
        </small>
        {about && <p>{about}</p>}
        {why && <p>{why}</p>}
        <Source source={source} because={because} why={why} />
      </div>
    </li>
  );
}

export function RuleRow({ rule, reads }: { rule: CheckRule; reads: boolean }) {
  const { id, name, owner, text, blocks, source, because, why } = rule;
  return (
    <li>
      <div>
        <b>{reads ? <a href={href("standards", id)}>{`${id} ${name}`}</a> : `${id} ${name}`}</b>
        <small>Owner: {owner}</small>
        <p>{why ?? text}</p>
        {blocks && (
          <p className="request-block">
            <b>Could block it:</b> {blocks}
          </p>
        )}
        <Source source={source} because={because} why={why} />
      </div>
    </li>
  );
}

/** Where it came from, and why it's here. */
export const Source = ({
  source,
  because,
  why,
}: {
  source: string;
  because: readonly string[];
  why: string | null;
}) => (
  <small className="request-source">
    From {source}.{!why && because.length > 0 && ` Matched on: ${because.join(", ")}.`}
  </small>
);

export function Path({ path }: { path: CheckPath | null }) {
  return (
    <section className="request-part">
      <h3>Path</h3>
      {path ? (
        <>
          <p>
            <b>{SIZES[path.size]}.</b> {path.sizeWhy}
          </p>
          <p>
            <b>A {path.review} design review.</b> {path.why.join(" ")}
          </p>
          <ol>
            {path.steps.map(({ who, does }) => (
              <li key={`${who} ${does}`}>
                <b>{who}</b> {does}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="muted small">This fills in once the questions are answered.</p>
      )}
    </section>
  );
}

/** What shares words with it and was left out. It's here so nothing is dropped without a trace. */
export function Also({ page }: { page: WorkRequest["page"] }) {
  if (!page.also.length) return null;
  return (
    <details className="request-also">
      <summary>
        {page.also.length} more shared words with it, and the desk left{" "}
        {page.also.length === 1 ? "it" : "them"} out
      </summary>
      <ul>
        {page.also.map(({ id, name, source }) => (
          <li key={id}>
            {name} <small>{source}</small>
          </li>
        ))}
      </ul>
    </details>
  );
}
