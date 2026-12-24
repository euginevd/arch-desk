import { type ComponentType, type ReactNode, useRef } from "react";
import { classes } from "./classes";
import { Footer } from "./Footer";
import { type Brand, BrandMark, Logo } from "./Logo";
import { useCurrentInView } from "./useCurrentInView";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  /** A Lucide icon, or anything that takes the same props. */
  icon?: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: "true" }>;
  /** A small number beside the label. Pointing at it, or a screen reader, says what it counts: "3 need you". */
  count?: number;
  counts?: string;
}

/** The pages of the open section, in a bar under the menu. */
export interface PageBar {
  /** The section's name, which names the bar for screen readers. */
  label: string;
  items: readonly NavItem[];
  current?: string | undefined;
}

interface AppShellProps {
  /** Where the logo goes. */
  home: string;
  /** The company this is for. Without one, it's arch-desk's own name and logo. */
  brand?: Brand | undefined;
  /** The menu's name for screen readers. */
  navLabel?: string;
  nav?: readonly NavItem[];
  /** The id of the open page. */
  current?: string;
  /** The open section's own pages. It only shows when there's more than one. */
  pages?: PageBar | undefined;
  /** Under the name: which part of the app is open. */
  portal?: ReactNode;
  /** One thin border on every card, for pages with many of them. */
  flat?: boolean;
  /** Finds anything by its name. */
  search?: ReactNode;
  /** Beside the logo: which workspace is open. The menu then takes its own row. */
  workspace?: ReactNode;
  /** The button that opens the assistant. */
  assistant?: ReactNode;
  /** The signed-in person, at the far right. */
  user?: ReactNode;
  children: ReactNode;
}

/** Every page's frame: the menu bar across the top, the page, and the footer under the first screen. */
export function AppShell({
  home,
  brand,
  navLabel = "Main",
  nav = [],
  current,
  pages,
  portal,
  flat,
  search,
  workspace,
  assistant,
  user,
  children,
}: AppShellProps) {
  const name = brand?.name ?? "arch-desk";
  const menu = useRef<HTMLElement>(null);
  useCurrentInView(menu, current);
  const bar = useRef<HTMLElement>(null);
  useCurrentInView(bar, pages?.current);
  const barred = pages && pages.items.length > 1;
  return (
    <div className={classes("shell", barred && "with-page-bar", flat && "flat-cards")}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className={classes("topbar-in", workspace && nav.length > 0 && "two-rows")}>
          {portal ? (
            <div className="brand logo">
              <a href={home} aria-label={`${name} home`}>
                <BrandMark brand={brand} />
              </a>
              <span className="logo-words">
                <span className="logo-name">{name}</span>
                <span className="portal-line">
                  {portal}
                  {/* The company's name is above, so this says which of its tools it is. */}
                  {brand && <small className="app-name">arch-desk</small>}
                </span>
              </span>
            </div>
          ) : (
            <a className="brand" href={home} aria-label={`${name} home`}>
              <Logo brand={brand} />
            </a>
          )}
          {workspace}
          {nav.length > 0 && (
            <nav className="topnav" ref={menu} aria-label={navLabel}>
              <ul>
                {nav.map(({ id, label, href, icon: Icon, count, counts }) => (
                  <li key={id}>
                    <a href={href} aria-current={id === current ? "page" : undefined}>
                      {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden="true" />}
                      {label}
                      {count !== undefined && (
                        <>
                          <span className="visually-hidden">
                            , {count} {counts}
                          </span>
                          <span
                            className="nav-count"
                            title={`${String(count)} ${counts ?? ""}`}
                            aria-hidden="true"
                          >
                            {count}
                          </span>
                        </>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {search}
          {(assistant || user) && (
            <div className="topbar-right">
              {assistant}
              {user}
            </div>
          )}
        </div>
        {barred && (
          <nav className="page-bar" ref={bar} aria-label={`${pages.label} pages`}>
            <ul>
              {pages.items.map(({ id, label, href }) => (
                <li key={id}>
                  <a href={href} aria-current={id === pages.current ? "page" : undefined}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <main className="workspace" id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </div>
  );
}
