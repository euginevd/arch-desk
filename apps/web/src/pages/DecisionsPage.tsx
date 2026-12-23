import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Input,
  LinkButton,
  Loading,
  PageHeader,
  Select,
  Skeleton,
  Toast,
} from "@arch-desk/ui";
import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  type DecisionRow,
  type Exception,
  exportUrl,
  type Named,
  type RegisterFilter,
} from "../api";
import { PersonIcon } from "../components/PersonIcon";
import { type Work, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { day } from "../when";
import { Conditions } from "./decisions/Conditions";
import { DecisionDrawer } from "./decisions/DecisionDrawer";
import { ExceptionDrawer } from "./decisions/ExceptionDrawer";
import { daysLeft, ResultBadge, STATUS } from "./decisions/words";
import "./DecisionsPage.css";

const TABS = ["all", "draft", "sent-back", "signed", "superseded"] as const;
/** Long enough to finish a word before the search runs. */
const TYPING_MS = 250;

const exceptionRow = (each: Exception): Work => ({
  key: each.id,
  href: href("decisions", each.id),
  id: each.id,
  title: each.title,
  sub: each.designName,
  why: each.fixAsked ? "Fix asked for" : `Accepted by ${each.acceptedBy.name}`,
  by: `Until ${day(each.endsOn)}`,
  badge: daysLeft(each),
});

function Exceptions({ list }: { list: Exception[] }) {
  const [all, setAll] = useState(false);
  const live = list.filter((each) => each.state !== "closed");
  // The server puts the ones about to end first, then the ones that have.
  const soon = live.filter((each) => each.state !== "current");
  const later = live.length - soon.length;
  const shown = all ? live : soon;
  if (!live.length) return null;
  return (
    <section aria-labelledby="exceptions">
      <div className="dec-head">
        <h2 id="exceptions">Exceptions ending soon</h2>
        {soon.length > 0 && <span className="list-count">{soon.length}</span>}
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
      {shown.length ? (
        <WorkRows label="Exceptions" rows={shown.map(exceptionRow)} />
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
  const who = signature?.by.name ?? sentBack?.by;
  return (
    <li>
      <a
        className={old ? "work-row dec-row old" : "work-row dec-row"}
        href={draft && signs ? href("designs", record.designId) : href("decisions", record.id)}
      >
        <span className="work-id">{record.id}</span>
        <span className="work-what">
          <b>{record.designName}</b>
          <small>
            {team}, version {record.versions.design}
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
        <span className="dec-who">
          {who ? <Avatar name={who} /> : <PersonIcon signs />}
          <span>
            {who ?? "Not signed yet"}
            {(signature ?? sentBack) && <small>{day((signature ?? sentBack)?.at ?? "")}</small>}
          </span>
        </span>
        <span className="dec-result">
          {draft ? (
            <Badge tone="warn">{signs ? "Sign" : "Draft"}</Badge>
          ) : (
            <ResultBadge result={sentBack ? "send-back" : record.result} old={old} />
          )}
          {old && <small>Replaced</small>}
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
  const [narrowing, setNarrowing] = useState(false);
  const [says, setSays] = useState<string | null>(null);

  const register = useLoaded(useCallback(() => api.list(filter), [api, filter]));
  const facts = useLoaded(api.filters);
  const exceptions = useLoaded(api.exceptions);
  const conditions = useLoaded(api.conditions);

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
    for (const each of [register, facts, exceptions, conditions])
      each.reload().catch(() => undefined);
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
  // #/decisions/conditions is this page, at the dates to follow up.
  const id = path[0] === "conditions" ? undefined : path[0];
  const open = exceptions.data?.find((each) => each.id === id);
  // An exception opens at its own address here too, once the list says it's one.
  const recordId =
    open || (id?.startsWith("E-") && !exceptions.data && !exceptions.error) ? undefined : id;
  const picks = [filter.system, filter.team, filter.projectTeam, filter.signedBy, filter.agent];
  const picked = picks.filter(Boolean).length;

  return (
    <>
      <PageHeader
        title="Decisions"
        line="What was decided, who signed it, and what still has to happen."
        actions={
          <ButtonLink
            variant="secondary"
            href={exportUrl(filter)}
            download
            title="The signed decisions shown here, as a CSV file. Drafts are left out."
          >
            <Download size={16} strokeWidth={1.75} aria-hidden="true" />
            Export
          </ButtonLink>
        }
      />
      {conditions.error && <ErrorNotice>Conditions: {conditions.error}</ErrorNotice>}
      {conditions.data && (
        <Conditions
          api={api}
          list={conditions.data}
          closes={can("conditions.close")}
          onDone={(words) => {
            setSays(words);
            refresh();
          }}
        />
      )}
      {exceptions.error && <ErrorNotice>Exceptions: {exceptions.error}</ErrorNotice>}
      {exceptions.data && <Exceptions list={exceptions.data} />}

      <section aria-labelledby="register">
        <h2 id="register" className="visually-hidden">
          Register
        </h2>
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
          )}
        </div>
        {register.error ? (
          <ErrorNotice>{register.error}</ErrorNotice>
        ) : !rows ? (
          <>
            <Loading>Loading the register…</Loading>
            <Skeleton rows={5} />
          </>
        ) : rows.length ? (
          <ul className="work-rows" aria-label="Register">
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

      {recordId !== undefined && (
        <DecisionDrawer
          key={recordId}
          api={api}
          id={recordId}
          opensDesigns={can("designs.read")}
          onClose={() => {
            go("decisions");
          }}
        />
      )}
      {open && (
        <ExceptionDrawer
          api={api}
          exception={open}
          can={{ ask: can("exceptions.ask-fix"), extend: can("findings.accept") }}
          onClose={() => {
            go("decisions");
          }}
          onChanged={(what) => {
            go("decisions");
            setSays(what);
            refresh();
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
