import { LogoMark } from "@arcvault/web-core/Logo";
import { LogOut, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// The left sidebar both sides share: the logo, whatever sits under it (the customer's org
// switcher), the grouped pages, and the signed-in person with sign out.
export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  title: string;
  items: readonly NavItem[];
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

interface SidebarProps {
  home: string;
  label: string;
  top?: ReactNode;
  groups: readonly NavGroup[];
  current: string;
  user: { name: string; role: string };
  leaving: boolean;
  onSignOut: () => void;
}

export function Sidebar({
  home,
  label,
  top,
  groups,
  current,
  user,
  leaving,
  onSignOut,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <a className="sidebar-brand" href={home} aria-label="ArcVault desk, home">
        <LogoMark size={26} />
        <span className="logo-word">
          <b>ArcVault</b> <span>desk</span>
        </span>
      </a>
      {top}
      <nav className="sidebar-nav" aria-label={label}>
        {groups
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <div key={group.title} className="nav-group">
              <p className="nav-group-title">{group.title}</p>
              <ul>
                {group.items.map(({ id, label: text, href, icon: Icon }) => (
                  <li key={id}>
                    <a href={href} aria-current={id === current ? "page" : undefined}>
                      <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                      {text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </nav>
      <div className="sidebar-user">
        <span className="avatar" aria-hidden="true">
          {initials(user.name)}
        </span>
        <span className="who">
          <span className="who-name">{user.name}</span>
          <span className="who-role">{user.role}</span>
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
