import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Input,
  LinkButton,
  Loading,
  Select,
  Skeleton,
} from "@arch-desk/ui";
import { useCallback, useEffect, useState } from "react";
import type { DecisionRow, DecisionsApi, Named, RegisterFilter } from "../../api";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { RESULT, ResultBadge, STATUS } from "./words";

/** One for each record status, by what the status filter takes. */
const TABS = [
  { id: "", label: "All", counts: ["all"] },
  { id: "draft", label: STATUS.draft, counts: ["draft"] },
  { id: "signed,rejected", label: STATUS.signed, counts: ["signed", "rejected"] },
  { id: "superseded", label: STATUS.superseded, counts: ["superseded"] },
  { id: "sent-back", label: STATUS["sent-back"], counts: ["sent-back"] },
] as const;
const OUTCOMES = Object.entries(RESULT).map(([id, { label }]) => ({ id, name: label }));
/** How many show before someone asks for the rest. The whole page fits a large screen with these. */
const FIRST = 6;
/** Long enough to finish a word before the search runs. */
const TYPING_MS = 250;

/** One record. A draft opens its review page for whoever can sign it. The rest open their trail. */
function Row({ decision }: { decision: DecisionRow }) {
  const { record, team, sentBack, origin } = decision;
  const { signature, status } = record;
  const old = status === "superseded";
  const decided = signature ? { by: signature.by.name, at: signature.at } : sentBack;
  return (
    <tr className={old ? "old" : undefined}>
      <th scope="row">
        <a
          className="row-link"
          href={
            status === "draft" ? href("designs", record.designId) : href("decisions", record.id)
          }
        >
          {record.designName}
        </a>
        <small>
          {record.id} · {team} · Version {record.versions.design}
        </small>
        {origin && (
          <span className="dec-badges">
            <Badge tone="info">Coding agent</Badge>
            {origin.rulesNote && (
              <Badge tone="warn" title={origin.rulesNote}>
                Not the published rules
              </Badge>
            )}
          </span>
        )}
      </th>
      <td>
        {decided ? (
          <ResultBadge result={sentBack ? "send-back" : record.result} old={old} />
        ) : (
          <span className="muted">Not decided</span>
        )}
      </td>
      <td data-label="By" className={decided ? undefined : "not-yet"}>
        {decided?.by ?? <NotYet />}
      </td>
      <td data-label="On" className={decided ? undefined : "not-yet"}>
        {decided ? day(decided.at) : <NotYet />}
      </td>
      <td data-label="Record">{STATUS[status]}</td>
    </tr>
  );
}

/** Nothing to show until someone decides. The outcome beside it says so in words. */
const NotYet = () => (
  <span className="muted">
    <span aria-hidden="true">–</span>
    <span className="visually-hidden">Not yet</span>
  </span>
);

interface PickProps {
  /** Names the box for a screen reader. */
  label: string;
  any: string;
  options: readonly Named[];
  value: string | undefined;
  onChange: (id: string) => void;
}
const Pick = ({ label, any, options, value = "", onChange }: PickProps) => (
  <Select
    aria-label={label}
    value={value}
    onChange={(event) => {
      onChange(event.target.value);
    }}
  >
    <option value="">{any}</option>
    {options.map((each) => (
      <option key={each.id} value={each.id}>
        {each.name}
      </option>
    ))}
  </Select>
);

interface RegisterProps {
  api: Pick<DecisionsApi, "list" | "filters">;
  /** The page keeps it, because the export takes the same one. */
  filter: RegisterFilter;
  onFilter: (change: (now: RegisterFilter) => RegisterFilter) => void;
  /** A new number reads the records again. */
  version?: number;
}

/**
 * The one register of decisions. It only reads. A draft opens to be signed.
 */
export function Register({ api, filter, onFilter, version = 0 }: RegisterProps) {
  const [words, setWords] = useState(filter.q ?? "");
  const [narrowing, setNarrowing] = useState(false);
  const [all, setAll] = useState(false);
  const {
    data: rows,
    error,
    reload,
  } = useLoaded(useCallback(() => api.list(filter), [api, filter]));
  const { data: facts, reload: recount } = useLoaded(api.filters);

  useEffect(() => {
    if (!version) return;
    for (const again of [reload, recount]) again().catch(() => undefined);
    // Only a new number asks for this. A new filter loads by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    const q = words.trim().slice(0, 100);
    const timer = setTimeout(() => {
      onFilter((now) => ((now.q ?? "") === q ? now : { ...now, q }));
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [words, onFilter]);

  const pick = (change: RegisterFilter) => {
    onFilter((now) => ({ ...now, ...change }));
  };
  const more = [
    { key: "system", label: "Design", any: "Any design", options: facts?.systems },
    { key: "team", label: "Reviewed by", any: "Reviewed by anyone", options: facts?.teams },
    {
      key: "projectTeam",
      label: "Business domain",
      any: "Any business domain",
      options: facts?.projectTeams,
    },
    { key: "signedBy", label: "Signatory", any: "Any signatory", options: facts?.signers },
    { key: "agent", label: "Agent version", any: "Any agent version", options: facts?.agents },
  ] as const;
  const picked = more.filter(({ key }) => filter[key]).length;
  const narrowed = Object.values(filter).some(Boolean);
  /** Nothing has been drafted or signed yet, so there's nothing to filter. */
  const empty = facts?.counts.all === 0 && !narrowed;
  return (
    <section aria-labelledby="register">
      <h2 id="register" className="visually-hidden">
        Decision register
      </h2>
      {!empty && (
        <div className="register-filters">
          <div className="register-tabs" role="group" aria-label="Record status">
            {TABS.map(({ id, label, counts }) => (
              <button
                key={id}
                type="button"
                className="tab"
                aria-pressed={(filter.status ?? "") === id}
                onClick={() => {
                  pick({ status: id || undefined });
                }}
              >
                {label}
                {facts && (
                  <span className="register-count">
                    {counts.reduce((sum, each) => sum + facts.counts[each], 0)}
                  </span>
                )}
              </button>
            ))}
          </div>
          <Pick
            label="Outcome"
            any="Any outcome"
            options={OUTCOMES}
            value={filter.outcome}
            onChange={(outcome) => {
              pick({ outcome });
            }}
          />
          <Input
            type="search"
            aria-label="Search decisions"
            placeholder="Search decisions"
            maxLength={100}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
            }}
          />
          <Button
            variant="secondary"
            aria-expanded={narrowing}
            onClick={() => {
              setNarrowing(!narrowing);
            }}
          >
            {picked ? `Filters, ${String(picked)} on` : "Filters"}
          </Button>
          {narrowing && (
            <div className="register-picks">
              {more.map(({ key, label, any, options }) => (
                <Pick
                  key={key}
                  label={label}
                  any={any}
                  options={options ?? []}
                  value={filter[key]}
                  onChange={(id) => {
                    pick({ [key]: id });
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !rows ? (
        <>
          <Loading>Loading the register…</Loading>
          <Skeleton rows={5} />
        </>
      ) : rows.length ? (
        <div className="table-card">
          <table className="rows-table register" aria-labelledby="register">
            <thead>
              <tr>
                <th scope="col">Design</th>
                <th scope="col">Outcome</th>
                <th scope="col">Decided by</th>
                <th scope="col">Decided on</th>
                <th scope="col">Record status</th>
              </tr>
            </thead>
            <tbody>
              {(all ? rows : rows.slice(0, FIRST)).map((each) => (
                <Row key={each.record.id} decision={each} />
              ))}
            </tbody>
          </table>
          {!all && rows.length > FIRST && (
            <p className="register-rest">
              <LinkButton
                onClick={() => {
                  setAll(true);
                }}
              >
                Show all {rows.length} decisions
              </LinkButton>
            </p>
          )}
        </div>
      ) : narrowed ? (
        <EmptyState
          title="No decision matches that."
          action={
            <LinkButton
              onClick={() => {
                setWords("");
                onFilter(() => ({}));
              }}
            >
              Show them all
            </LinkButton>
          }
        />
      ) : (
        <EmptyState
          title="No decisions yet."
          action={
            <ButtonLink variant="secondary" href={href("designs")}>
              Open Reviews
            </ButtonLink>
          }
        >
          Each decision shows here once the AI review has drafted it.
        </EmptyState>
      )}
    </section>
  );
}
