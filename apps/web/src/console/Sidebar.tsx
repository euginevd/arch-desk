import { LogoMark } from "@arcvault/web-core/Logo";
import { useEscape } from "@arcvault/web-core/useEscape";
import {
  Check,
  ChartColumn,
  ChevronsUpDown,
  FileCheck,
  Globe,
  House,
  Layers,
  ListChecks,
  LogOut,
  Plug,
  ShieldCheck,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import type { Me, Org } from "../api";
import { ROLE_LABELS } from "../sides";
import { GROUPS, href, type PageDef, type PageId } from "./routes";

const ICONS: Record<PageId, LucideIcon> = {
  home: House,
  reviews: ShieldCheck,
  actions: ListChecks,
  evidence: FileCheck,
  "essential-eight": Layers,
  reports: ChartColumn,
  risk: TriangleAlert,
  trust: Globe,
  integrations: Plug,
  people: Users,
};

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

interface SidebarProps {
  me: Me;
  org: Org | null;
  orgId: string;
  pages: readonly PageDef[];
  current: string;
  leaving: boolean;
  onSignOut: () => void;
}

/** The organisations you belong to. Opening one moves the whole console to it. */
function OrgSwitcher({ me, orgId }: { me: Me; orgId: string }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = me.memberships.find((each) => each.org.id === orgId);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);
  useEscape(panel, close);

  if (me.memberships.length < 2) {
    return (
      <div className="org-switch single">
        <span className="org-badge" aria-hidden="true">
          {initials(current?.org.name ?? "")}
        </span>
        <span className="org-name">{current?.org.name}</span>
      </div>
    );
  }

  return (
    <div className="org-switch-wrap" ref={panel}>
      <button
        ref={button}
        type="button"
        className="org-switch"
        aria-expanded={open}
        aria-controls={`${id}-orgs`}
        aria-label={`Organisation: ${current?.org.name ?? ""}`}
        onClick={() => {
          setOpen((now) => !now);
        }}
      >
        <span className="org-badge" aria-hidden="true">
          {initials(current?.org.name ?? "")}
        </span>
        <span className="org-name">{current?.org.name}</span>
        <ChevronsUpDown size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && (
        <ul id={`${id}-orgs`} className="org-menu">
          {me.memberships.map(({ org, role }) => (
            <li key={org.id}>
              <a
                href={href(org.id)}
                aria-current={org.id === orgId ? "true" : undefined}
                onClick={() => {
                  setOpen(false);
                }}
              >
                <span className="org-badge" aria-hidden="true">
                  {initials(org.name)}
                </span>
                <span className="org-menu-text">
                  <span>{org.name}</span>
                  <span className="org-menu-role">{ROLE_LABELS[role]}</span>
                </span>
                {org.id === orgId && (
                  <Check size={15} strokeWidth={2} aria-hidden="true" className="org-tick" />
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Sidebar({ me, org, orgId, pages, current, leaving, onSignOut }: SidebarProps) {
  return (
    <aside className="sidebar">
      <a className="sidebar-brand" href={href(orgId)} aria-label="ArcVault desk, home">
        <LogoMark size={26} />
        <span className="logo-word">
          <b>ArcVault</b> <span>desk</span>
        </span>
      </a>
      <OrgSwitcher me={me} orgId={orgId} />
      <nav className="sidebar-nav" aria-label="Console">
        {GROUPS.map((group) => {
          const inGroup = pages.filter((page) => page.group === group);
          if (inGroup.length === 0) return null;
          return (
            <div key={group} className="nav-group">
              <p className="nav-group-title">{group}</p>
              <ul>
                {inGroup.map((page) => {
                  const Icon = ICONS[page.id];
                  return (
                    <li key={page.id}>
                      <a
                        href={href(orgId, page.id)}
                        aria-current={page.id === current ? "page" : undefined}
                      >
                        <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                        {page.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-user">
        <span className="avatar" aria-hidden="true">
          {initials(me.name)}
        </span>
        <span className="who">
          <span className="who-name">{me.name}</span>
          <span className="who-role">{org ? ROLE_LABELS[org.role] : ""}</span>
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Sign out"
          title="Sign out"
          disabled={leaving}
          onClick={onSignOut}
        >
          <LogOut size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
