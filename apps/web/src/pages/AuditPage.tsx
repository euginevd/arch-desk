import {
  Avatar,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Input,
  Loading,
  LinkButton,
  LogoTile,
  PageHeader,
  Select,
} from "@arch-desk/ui";
import { Download, LockKeyhole } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  auditExport,
  type AuditFilter,
  type AuditKind,
  type AuditPage as Page,
  type Me,
} from "../api";
import type { PageProps } from "../menu";
import { go } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { when } from "../when";
import { opens } from "./audit/record";
import "./audit/audit.css";

const KINDS: Record<AuditKind, string> = {
  work: "Reviews and decisions",
  rules: "Rules",
  settings: "Settings and people",
  "sign-ins": "Sign-ins",
};
const isKind = (id: string | undefined): id is AuditKind => id !== undefined && id in KINDS;

/** How long typing has to stop before it's looked for. */
const TYPED_MS = 250;

function Entries({ entries, me }: Pick<Page, "entries"> & { me: Me }) {
  return (
    <ul className="au-list" aria-label="Audit log">
      {entries.map((entry) => {
        const { id, at, by, what } = entry;
        const link = opens(entry, me);
        return (
          <li key={id}>
            <time dateTime={at}>{when(at)}</time>
            <span className="au-who">
              {by ? <Avatar name={by} /> : <LogoTile size={28} />}
              {by ?? "arch-desk"}
            </span>
            <span className="au-what">{what}</span>
            {link && (
              <a className="au-open" href={link.to}>
                Open {link.says}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Empty({ narrowed, onAll }: { narrowed: boolean; onAll: () => void }) {
  return narrowed ? (
    <EmptyState
      title="Nothing matches that."
      action={<LinkButton onClick={onAll}>Show everything</LinkButton>}
    />
  ) : (
    <EmptyState title="Nothing has happened yet.">
      Sign-ins, changes to settings, reviews and decisions are added here by themselves.
    </EmptyState>
  );
}

/** Who did what, newest first. #/audit/<kind> opens one kind. There's no way to change an entry. */
export function AuditPage({ api, me, path }: PageProps) {
  const kind = isKind(path[0]) ? path[0] : undefined;
  const [by, setBy] = useState("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(typed.trim());
    }, TYPED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [typed]);

  const filters = useLoaded(api.settings.auditFilters);
  const { audit } = api.settings;
  const {
    data: log,
    error: loadError,
    set,
  } = useLoaded(useCallback(() => audit(null, { kind, by, q }), [audit, kind, by, q]));
  const { busy, error, run } = useChange();
  const filter: AuditFilter = { kind, by, q };
  const older = (before: number) =>
    run(async () => {
      const page = await audit(before, filter);
      set((now) => ({ entries: [...(now?.entries ?? []), ...page.entries], next: page.next }));
    });

  const kinds = filters.data?.kinds ?? [];
  const total = kinds.reduce((sum, each) => sum + each.count, 0);
  const chips = [
    { id: "", label: "Everything", count: total },
    ...kinds.map(({ id, count }) => ({ id, label: KINDS[id], count })),
  ];
  return (
    <>
      <PageHeader
        title="Audit log"
        line="Who did what, and when."
        actions={
          <ButtonLink variant="secondary" href={auditExport(filter)} download="audit-log.csv">
            <Download size={16} strokeWidth={1.8} aria-hidden="true" />
            Export CSV
          </ButtonLink>
        }
      />
      <p className="au-lock">
        <LockKeyhole size={15} strokeWidth={1.8} aria-hidden="true" />
        {filters.data && `${total.toLocaleString("en-AU")} entries. `}The database refuses to change
        or remove one.
      </p>
      <div className="au-bar">
        <div className="au-kinds" role="group" aria-label="Which entries">
          {chips.map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              aria-pressed={(kind ?? "") === id}
              onClick={() => {
                go(...(id ? ["audit", id] : ["audit"]));
              }}
            >
              {label} <span>{count.toLocaleString("en-AU")}</span>
            </button>
          ))}
        </div>
        <Input
          type="search"
          aria-label="Search the audit log"
          placeholder="Search who or what"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
        />
        <Select
          aria-label="Who"
          value={by}
          onChange={(event) => {
            setBy(event.target.value);
          }}
        >
          <option value="">Everyone</option>
          {filters.data?.people.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      {loadError && <ErrorNotice>{loadError}</ErrorNotice>}
      {!log && !loadError && <Loading>Loading the audit log…</Loading>}
      {log &&
        (log.entries.length ? (
          <Entries entries={log.entries} me={me} />
        ) : (
          <Empty
            narrowed={Boolean(kind || by || q)}
            onAll={() => {
              setBy("");
              setTyped("");
              setQ("");
              go("audit");
            }}
          />
        ))}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {log && log.next !== null && (
        <Button
          variant="secondary"
          className="au-older"
          disabled={busy}
          onClick={() => void older(log.next as number)}
        >
          {busy ? "Loading…" : "Show older"}
        </Button>
      )}
    </>
  );
}
