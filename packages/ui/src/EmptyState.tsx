import type { ReactNode } from "react";

interface EmptyStateProps {
  /** Names the box, and shows as its heading. */
  title: string;
  /** Why it's empty, or what will be here. */
  children?: ReactNode;
  action?: ReactNode;
}

/** Nothing to show, said plainly. */
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <section className="empty" aria-label={title}>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </section>
  );
}
