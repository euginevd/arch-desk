import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
  TabPanel,
  Tabs,
} from "@arch-desk/ui";
import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { AI_SYSTEMS_URL, type Capability, type LiveSystem, type LiveSystems } from "../api";
import { count } from "../design-words";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { day } from "../when";
import "./DecisionsPage.css";
import "./portfolio/portfolio.css";
import { RESULT } from "./portfolio/words";
import "./systems.css";
import { type Coming, comingIn, statusOf } from "./systems-words";

const TABS = [
  { id: "systems", label: "Systems" },
  { id: "capabilities", label: "Capabilities" },
  { id: "roadmap", label: "Roadmap" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** Every system, what it's for and what's coming. #/systems/capabilities is the map. */
export function SystemsPage({ api, me, path }: PageProps) {
  const { data, error } = useLoaded(api.systems.list);
  const tab: Tab = TABS.find((each) => each.id === path[0])?.id ?? "systems";
  const change = useChange();
  /** A system near its end leads to a request, which goes the same way as any other. */
  const retire = (system: LiveSystem) =>
    void change.run(async () => {
      const ends = system.dates.endOfLife;
      const why = ends ? ` Its support ends on ${day(ends)}.` : "";
      const words = `${system.call === "replace" ? "Replace" : "Retire"} ${system.name} (${system.code}).${why}`;
      go("early-checks", await api.requests.start(words));
    });
  return (
    <>
      <PageHeader
        title="Systems"
        line="Every system in one list: what it's for, when it ends and what's still open on it."
        actions={data && <AiInventory data={data} />}
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {!data && !error && (
        <>
          <Loading>Loading the systems…</Loading>
          <Skeleton rows={6} />
        </>
      )}
      {data && (
        <>
          {data.problems.length > 0 && (
            <Notice tone="warn">
              {count(data.problems.length, "file")} in the list couldn&apos;t be read:{" "}
              {data.problems.join(" ")}
            </Notice>
          )}
          <Tabs
            label="Systems"
            tabs={TABS}
            current={tab}
            onChange={(id) => {
              go("systems", ...(id === "systems" ? [] : [id]));
            }}
          />
          <TabPanel id={tab}>
            {tab === "systems" && (
              <List
                systems={data.systems}
                onRetire={me.can.includes("requests.check") ? retire : undefined}
                busy={change.busy}
              />
            )}
            {tab === "capabilities" && <Capabilities data={data} />}
            {tab === "roadmap" && <Roadmap data={data} />}
          </TabPanel>
        </>
      )}
    </>
  );
}

/** What's known about the systems with AI in them, for the list the organisation keeps elsewhere. */
function AiInventory({ data: { systems, aiInventory } }: { data: LiveSystems }) {
  if (!systems.some((each) => each.ai)) return null;
  return (
    <>
      {aiInventory && (
        <ButtonLink variant="secondary" href={aiInventory} target="_blank" rel="noreferrer">
          Open the AI inventory
        </ButtonLink>
      )}
      <ButtonLink
        variant="secondary"
        href={AI_SYSTEMS_URL}
        download
        title="Each system with AI in it: its owner, conditions, accepted risks and review date, as a CSV file."
      >
        <Download size={16} strokeWidth={1.75} aria-hidden="true" />
        Export AI systems
      </ButtonLink>
    </>
  );
}

const Blank = () => <span className="muted">Not given</span>;
const Call = ({ system: { call, callFrom } }: { system: LiveSystem }) =>
  call ? (
    <span
      className={`plan-result plan-${call}`}
      title={callFrom === "plan" ? "From the signed plan" : "From the list of systems"}
    >
      {RESULT[call]}
    </span>
  ) : (
    <Blank />
  );

interface ListProps {
  systems: readonly LiveSystem[];
  busy: boolean;
  onRetire?: (system: LiveSystem) => void;
}

function List({ systems, busy, onRetire }: ListProps) {
  if (!systems.length) {
    return (
      <EmptyState title="No systems yet.">
        They come in with your rules from GitHub, and from each design that&apos;s signed here.
      </EmptyState>
    );
  }
  return (
    <div className="table-card">
      <table className="rows-table systems-table" aria-label="Systems">
        <thead>
          <tr>
            <th scope="col">System</th>
            <th scope="col">Owner</th>
            <th scope="col">Dates</th>
            <th scope="col">Call</th>
            <th scope="col">Still open</th>
            <th scope="col">Next</th>
          </tr>
        </thead>
        <tbody>
          {systems.map((each) => (
            <tr key={each.code}>
              <th scope="row">
                {each.design ? (
                  <a className="row-link" href={href("designs", each.design)}>
                    {each.name}
                  </a>
                ) : (
                  each.name
                )}{" "}
                {each.ai && <span className="tag">AI</span>}
                <small>
                  {each.code} · {each.lifecycle ?? "lifecycle not given"}
                </small>
              </th>
              <td data-label="Owner">{each.owner ?? <Blank />}</td>
              <td data-label="Dates">
                <Dates system={each} />
              </td>
              <td data-label="Call">
                <Call system={each} />
              </td>
              <td data-label="Still open">
                <Open system={each} />
              </td>
              <td>
                <span className="condition-end">
                  <Next system={each} />
                  {each.nearEnd && onRetire && (
                    <Button
                      variant="secondary"
                      small
                      disabled={busy}
                      aria-label={`Raise a request to ${each.call === "replace" ? "replace" : "retire"} ${each.name}`}
                      onClick={() => {
                        onRetire(each);
                      }}
                    >
                      {each.call === "replace" ? "Ask to replace" : "Ask to retire"}
                    </Button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Dates({ system: { dates } }: { system: LiveSystem }) {
  const all = [
    ["Planned", dates.live ? null : dates.planned],
    ["Live", dates.live],
    ["Phased out from", dates.phaseOut],
    ["Ends", dates.endOfLife],
  ].filter((each): each is [string, string] => Boolean(each[1]));
  if (!all.length) return <Blank />;
  return (
    <ul className="systems-dates">
      {all.map(([says, on]) => (
        <li key={says}>
          <span className="muted">{says}</span> {day(on)}
        </li>
      ))}
    </ul>
  );
}

function Open({ system: { open } }: { system: LiveSystem }) {
  const all = [
    open.threats && count(open.threats, "threat"),
    open.exceptions && count(open.exceptions, "exception"),
    open.conditions && count(open.conditions, "condition"),
  ].filter(Boolean);
  return all.length ? all.join(", ") : <span className="muted">Nothing</span>;
}

/** The nudge: what somebody has to do about it, or when they will. */
function Next({ system }: { system: LiveSystem }) {
  const { tone, says } = statusOf(system);
  return tone ? <Badge tone={tone}>{says}</Badge> : <span className="muted">{says}</span>;
}

function Capabilities({ data: { capabilities, systems } }: { data: LiveSystems }) {
  if (!capabilities.length) {
    return (
      <EmptyState title="No capability map yet.">
        Add a table with a Capability and a Systems column to docs/business.md in your rules
        repository, and it shows here.
      </EmptyState>
    );
  }
  const groups = [...new Set(capabilities.map((each) => each.company))];
  return (
    <div className="capabilities">
      {groups.map((company) => (
        <section key={company ?? ""} aria-label={company ?? "Capabilities"}>
          {company && <h2>{company}</h2>}
          <ul>
            {capabilities
              .filter((each) => each.company === company)
              .map((each) => (
                <CapabilityCard key={each.name} capability={each} systems={systems} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CapabilityCard({
  capability: { name, current, target, systems: pinned },
  systems,
}: {
  capability: Capability;
  systems: readonly LiveSystem[];
}) {
  return (
    <li>
      <h3>{name}</h3>
      {current && target && (
        <p>
          {current === target
            ? `${current}, and staying there`
            : `${current}, heading for ${target}`}
        </p>
      )}
      {pinned.length ? (
        <ul>
          {pinned.map((each) => {
            const system = systems.find((one) => one.code === each.code);
            return (
              <li key={each.name}>
                {each.name} {system?.call && <Call system={system} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>No system yet</p>
      )}
      {pinned.length > 1 && <Badge tone="info">{`${String(pinned.length)} systems do this`}</Badge>}
    </li>
  );
}

const KIND: Record<Coming["kind"], string> = {
  building: "Being built",
  live: "Goes live",
  "phase-out": "Starts to be phased out",
  ends: "Support ends",
};

function Roadmap({ data }: { data: LiveSystems }) {
  const columns = comingIn(data.systems, new Date());
  const words: ReactNode = data.roadmap && (
    <p className="muted small">
      The plan in words is in the library: <a href={href("library", "page", "roadmap")}>Roadmap</a>.
    </p>
  );
  if (!columns.some((each) => each.items.length)) {
    return (
      <EmptyState title="Nothing has a date in the next two years.">
        {words || "Give a system its dates in the list, and it shows here."}
      </EmptyState>
    );
  }
  return (
    <>
      <div className="coming">
        {columns.map(({ title, items }) => (
          <section key={title} aria-label={title}>
            <h2>{title}</h2>
            {items.length ? (
              <ul>
                {items.map(({ system, kind, on }) => (
                  <li key={`${system.code} ${kind}`} className={`coming-${kind}`}>
                    <b>{system.name}</b>
                    <small>
                      {KIND[kind]}
                      {on && ` ${day(on)}`}
                    </small>
                    {kind !== "live" && kind !== "building" && system.call && (
                      <Call system={system} />
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">Nothing dated</p>
            )}
          </section>
        ))}
      </div>
      {words}
    </>
  );
}
