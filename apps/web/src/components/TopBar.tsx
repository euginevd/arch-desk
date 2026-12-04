import { Logo } from "@arcvault/web-core/Logo";
import type { ReactNode } from "react";

/** The one bar across the top of every page: the logo, and whatever the page puts on the right. */
export function TopBar({ home, children }: { home: string; children?: ReactNode }) {
  return (
    <header className="topbar">
      <a className="topbar-brand" href={home} aria-label="ArcVault desk, start">
        <Logo />
      </a>
      {children}
    </header>
  );
}
