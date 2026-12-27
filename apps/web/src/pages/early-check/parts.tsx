import { Badge, Button } from "@arch-desk/ui";
import type { ReactNode } from "react";
import type {
  CheckPath,
  CheckReuse,
  CheckRule,
  PastRequest,
  RequestResult,
  WorkRequest,
} from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { KINDS, OUTCOMES, RESULTS, SIZES } from "./words";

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

/** The sponsor's answer, with their reason and what comes next. Its colour is the answer's own. */
export function Decided({
  result,
  reasons,
  by,
  next,
}: {
  result: RequestResult;
  reasons: string;
  by: string;
  next?: string | undefined;
}) {
  const { says, tone } = RESULTS[result];
  return (
    <div className={`request-signed is-${tone}`}>
      <p>
        <b>{says}.</b> {reasons}
      </p>
      {next && <p>{next}</p>}
      <small>{by}</small>
    </div>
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

/** A name and why it's here, which opens to the rest. */
const Row = ({
  name,
  why,
  children,
}: {
  name: string;
  why: string | null;
  children: ReactNode;
}) => (
  <li>
    <details>
      <summary>
        <b>{name}</b>
        {why && <span>{why}</span>}
      </summary>
      {children}
    </details>
  </li>
);

export function ReuseRow({ item, reads }: { item: CheckReuse; reads: boolean }) {
  const { kind, name, about, owner, lifecycle, source, because, why } = item;
  return (
    <Row name={name} why={why ?? about}>
      {why && about && <p>{about}</p>}
      <small>
        {[KIND[kind], lifecycle, owner ? `Owner: ${owner}` : null].filter(Boolean).join(" · ")}
      </small>
      <Source source={source} because={because} why={why} />
      {reads && kind === "design" && <a href={href("designs", source)}>Open the design</a>}
    </Row>
  );
}

export function RuleRow({ rule, reads }: { rule: CheckRule; reads: boolean }) {
  const { id, name, owner, text, blocks, source, because, why } = rule;
  return (
    <Row name={name} why={why ?? text}>
      {blocks && (
        <p className="request-block">
          <b>Could block it:</b> {blocks}
        </p>
      )}
      <small>
        {id} · Owner: {owner}
      </small>
      <Source source={source} because={because} why={why} />
      {reads && <a href={href("standards", id)}>Open the rule</a>}
    </Row>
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
                <b>{who}.</b> {does}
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
        {page.also.length} more used the same words, but{" "}
        {page.also.length === 1 ? "doesn't" : "don't"} seem to fit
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

/** The early architecture check, as its sponsor and whoever writes the business case read it. */
export const WholeCheck = ({ page }: { page: WorkRequest["page"] }) => (
  <>
    <Part title="Duplicates" line="Past requests like this one, and how they went.">
      {page.duplicates.map((each) => (
        <PastRow key={each.id} past={each} />
      ))}
      {!page.duplicates.length && (
        <li className="muted">Nobody has asked for anything like this.</li>
      )}
    </Part>
    <Part title="Reuse" line="What we already have that might do the job.">
      {page.reuse.map((each) => (
        <ReuseRow key={each.id} item={each} reads={false} />
      ))}
      {!page.reuse.length && <li className="muted">Nothing we have looks like this.</li>}
    </Part>
    <Part title="Rules" line="The ones likely to apply. Open one to see what could block it.">
      {page.rules.map((each) => (
        <RuleRow key={each.id} rule={each} reads={false} />
      ))}
      {!page.rules.length && <li className="muted">No rule stands out.</li>}
    </Part>
    <Also page={page} />
    <Path path={page.path} />
  </>
);

/** What they told the desk after their first message. */
export const Facts = ({ of }: { of: readonly string[] | undefined }) =>
  of?.length ? (
    <ul className="request-facts">
      {of.map((each) => (
        <li key={each}>{each}</li>
      ))}
    </ul>
  ) : null;
