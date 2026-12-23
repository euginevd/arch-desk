import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Input,
  LinkButton,
  Loading,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Toast,
} from "@arch-desk/ui";
import { useCallback, useEffect, useState } from "react";
import {
  type DecisionRow,
  type Exception,
  exportUrl,
  type Named,
  type RegisterFilter,
} from "../api";
import { LoadReview } from "../components/LoadReview";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { day } from "../when";
import { DecisionDrawer } from "./decisions/DecisionDrawer";
import { ExceptionDrawer } from "./decisions/ExceptionDrawer";
import { DaysLeft, ResultBadge, STATUS } from "./decisions/words";
import "./DecisionsPage.css";

const TABS = ["all", "draft", "sent-back", "signed", "superseded"] as const;
/** Long enough to finish a word before the search runs. */
const TYPING_MS = 250;

function Exceptions({ list, onOpen }: { list: Exception[]; onOpen: (one: Exception) => void }) {
  const [all, setAll] = useState(false);
  const live = list.filter((each) => each.state !== "closed");
  // The server puts the ones about to end first, then the ones that have.
  const soon = live.filter((each) => each.state !== "current");
  const later = live.length - soon.length;
  if (!live.length) return null;
  return (
    <section aria-labelledby="exceptions">
      <div className="dec-head">
        <h2 id="exceptions">Exceptions ending soon</h2>
        {soon.length > 0 && <span className="dec-count">{soon.length}</span>}
        {later > 0 && (
          <LinkButton
            className="small"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? "Hide the later ones" : `Show ${String(later)} ending later`}
          </LinkButton>
        )}
      </div>
      {soon.length || all ? (
        <Panel className="exceptions" label="Exceptions">
          <ul className="rows">
            {(all ? live : soon).map((each) => (
              <li key={each.id}>
                <span>
                  <b>{each.designName}</b>
                  <small>{each.title}</small>
                </span>
                <span className="row-end">
                  {each.fixAsked && <Badge tone="info">Fix asked for</Badge>}
                  <DaysLeft exception={each} />
                  <LinkButton
                    className="small"
                    aria-label={`Open the exception on ${each.designName}: ${each.title}`}
                    onClick={() => {
                      onOpen(each);
                    }}
                  >
                    Open
                  </LinkButton>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : (
        <p className="muted small">None end within a month.</p>
      )}
    </section>
  );
}

/** One decision. A draft opens its review page, where it's signed. The rest open their trail. */
function Row({ decision, signs }: { decision: DecisionRow; signs: boolean }) {
  const { record, team, sentBack, origin } = decision;
  const { signature, status } = record;
  const draft = status === "draft";
  const old = status === "superseded";
  return (
    <li>
      <a
        className={old ? "register-row old" : "register-row"}
        href={draft && signs ? href("designs", record.designId) : href("decisions", record.id)}
      >
        <span className="register-name">
          <b>{record.designName}</b>
          <small>
            Design decision {record.id}, version {record.versions.design}. {team}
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
        </span>
        <span>
          {signature?.by.name ?? sentBack?.by ?? "Not signed yet"}
          <small>
            {signature ? day(signature.at) : sentBack ? day(sentBack.at) : "Waiting to be signed"}
          </small>
        </span>
        <span className="small">{STATUS[status]}</span>
        <span>
          {draft ? (
            <Badge tone="warn">{signs ? "Sign" : "Draft"}</Badge>
          ) : (
            <ResultBadge result={sentBack ? "send-back" : record.result} old={old} />
          )}
        </span>
      </a>
    </li>
  );
}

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

/** The register of decisions. #/decisions/<id> opens one record's trail over it. */
export function DecisionsPage({ api: { decisions: api }, me, path }: PageProps) {
  const can = (action: string) => me.can.includes(action);
  const [filter, setFilter] = useState<RegisterFilter>({});
  const [words, setWords] = useState("");
  const [open, setOpen] = useState<Exception | null>(null);
  const [loading, setLoading] = useState(false);
  const [says, setSays] = useState<string | null>(null);

  const register = useLoaded(useCallback(() => api.list(filter), [api, filter]));
  const facts = useLoaded(api.filters);
  const exceptions = useLoaded(api.exceptions);

  useEffect(() => {
    const q = words.trim().slice(0, 100);
    const timer = setTimeout(() => {
      setFilter((now) => ((now.q ?? "") === q ? now : { ...now, q }));
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [words]);

  const pick = (change: RegisterFilter) => {
    setFilter((now) => ({ ...now, ...change }));
  };
  const refresh = () => {
    for (const each of [register, facts, exceptions]) each.reload().catch(() => undefined);
  };
  const clear = () => {
    setWords("");
    setFilter({});
  };

  const counts = facts.data?.counts;
  const rows = register.data;
  const narrowed = Object.values(filter).some(Boolean);
  const reader = !can("decisions.decide");
  // Drafts aren't for everyone, so nobody sees a tab that's always empty for them.
  const tabs = reader ? TABS.filter((tab) => tab !== "draft" && tab !== "sent-back") : TABS;
  const id = path[0];

  return (
    <>
      <PageHeader
        title="Decisions"
        line="What was decided, who signed it and why."
        actions={
          can("reviews.load") && (
            <Button
              variant="secondary"
              onClick={() => {
                setLoading(true);
              }}
            >
              Load a review
            </Button>
          )
        }
      />
      {exceptions.error && <ErrorNotice>Exceptions: {exceptions.error}</ErrorNotice>}
      {exceptions.data && <Exceptions list={exceptions.data} onOpen={setOpen} />}

      <section aria-labelledby="register">
        <div className="dec-head">
          <h2 id="register">Register</h2>
          <ButtonLink
            className="dec-end"
            variant="secondary"
            href={exportUrl(filter)}
            download
            title="The signed decisions shown here, as a CSV file. Drafts are left out."
          >
            Export
          </ButtonLink>
        </div>
        <div className="register-filters">
          <div className="register-tabs" role="group" aria-label="Status">
            {tabs.map((tab) => {
              const on = (filter.status ?? "all") === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  className="tab"
                  aria-pressed={on}
                  onClick={() => {
                    pick({ status: tab === "all" ? undefined : tab });
                  }}
                >
                  {tab === "all" ? "All" : STATUS[tab]}
                  {counts && <span className="register-count">{counts[tab]}</span>}
                </button>
              );
            })}
          </div>
          <Input
            type="search"
            aria-label="Search decisions"
            placeholder="Search by system or id"
            maxLength={100}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
            }}
          />
          <Pick
            label="System"
            any="Any system"
            options={facts.data?.systems ?? []}
            value={filter.system}
            onChange={(system) => {
              pick({ system });
            }}
          />
          <Pick
            label="Team"
            any="Any team"
            options={facts.data?.teams ?? []}
            value={filter.team}
            onChange={(team) => {
              pick({ team });
            }}
          />
          <Pick
            label="Project team"
            any="Any project team"
            options={facts.data?.projectTeams ?? []}
            value={filter.projectTeam}
            onChange={(projectTeam) => {
              pick({ projectTeam });
            }}
          />
          <Pick
            label="Signed by"
            any="Signed by anyone"
            options={facts.data?.signers ?? []}
            value={filter.signedBy}
            onChange={(signedBy) => {
              pick({ signedBy });
            }}
          />
          <Pick
            label="Agent version"
            any="Any agent version"
            options={facts.data?.agents ?? []}
            value={filter.agent}
            onChange={(agent) => {
              pick({ agent });
            }}
          />
        </div>
        {register.error ? (
          <ErrorNotice>{register.error}</ErrorNotice>
        ) : !rows ? (
          <>
            <Loading>Loading the register…</Loading>
            <Skeleton rows={5} />
          </>
        ) : rows.length ? (
          <ul className="register">
            {rows.map((each) => (
              <Row key={each.record.id} decision={each} signs={!reader} />
            ))}
          </ul>
        ) : narrowed ? (
          <EmptyState
            title="No decision matches that."
            action={<LinkButton onClick={clear}>Show them all</LinkButton>}
          />
        ) : (
          <EmptyState title="No decisions yet.">
            {reader
              ? "Each decision shows here once a named architect has signed it."
              : "Each decision shows here once the agents have drafted it."}
          </EmptyState>
        )}
      </section>

      {id !== undefined && (
        <DecisionDrawer
          key={id}
          api={api}
          id={id}
          opensDesigns={can("designs.read")}
          onClose={() => {
            go("decisions");
          }}
        />
      )}
      {open && id === undefined && (
        <ExceptionDrawer
          api={api}
          exception={open}
          can={{ ask: can("exceptions.ask-fix"), extend: can("findings.accept") }}
          onClose={() => {
            setOpen(null);
          }}
          onChanged={(what) => {
            setOpen(null);
            setSays(what);
            refresh();
          }}
        />
      )}
      {loading && (
        <LoadReview
          api={api}
          me={me}
          onLoaded={refresh}
          onClose={() => {
            setLoading(false);
          }}
        />
      )}
      <Toast
        message={says}
        onClose={() => {
          setSays(null);
        }}
      />
    </>
  );
}
