import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import type { Tone } from "./Badge";
import { classes } from "./classes";

interface NoticeProps {
  tone?: Tone;
  /** "alert" for something that just went wrong, "status" for something that just worked. */
  role?: "alert" | "status";
  icon?: ReactNode;
  /** For a field that points at it with aria-describedby. */
  id?: string;
  children: ReactNode;
}

/** A message in the page that stays until it's no longer true. */
export function Notice({ tone = "neutral", role, icon, id, children }: NoticeProps) {
  return (
    <div id={id} className={classes("notice", tone !== "neutral" && `notice-${tone}`)} role={role}>
      {icon}
      <div className="notice-body">{children}</div>
    </div>
  );
}

/** Something went wrong. It's read out at once. */
export function ErrorNotice({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <Notice id={id} tone="bad" role="alert">
      {children}
    </Notice>
  );
}

/** One line across the whole window, above the menu bar: this is a demo. */
export function Banner({ children }: { children: ReactNode }) {
  return (
    <aside className="banner" aria-label="Notice">
      {children}
    </aside>
  );
}

/** Waiting on the server, in words. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="loading">
      <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
      {children}
    </p>
  );
}
